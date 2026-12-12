/** Server side of expert-call booking. */
import { sql, ensureSchema, getSetting } from "./db";
import { HttpError } from "./auth";
import { TZ } from "./tz";
import { scopeFor, inScope } from "./scope";
import { loadLeadFor } from "./leadAccess";
import { createMeeting, cancelEvent, busyTimes, isConnected } from "./google";
import { normalizeConfig, bookableDays, daySlots, dayKey, fmtDay, fmtTime } from "./meetingShared";
import { waNumber } from "./whatsapp";

export async function loadConfig() {
  return normalizeConfig(await getSetting("meeting_config"));
}

const cols = () => sql`m.id, m.starts_at, m.ends_at, m.status, m.booked_by, u.name as booked_by_name, m.lead_id,
  m.client_name, m.client_phone, m.note, m.meet_url, m.meet_open, m.meet_error, m.created_at`;

/** Hide client details from reps who didn't book it (they only see "Booked by X"). */
function view(m, scope, me) {
  const mine = m.booked_by === me.id;
  const full = mine || inScope(scope, m.booked_by);
  const base = { id: m.id, starts_at: m.starts_at, ends_at: m.ends_at, booked_by: m.booked_by, booked_by_name: m.booked_by_name || "Someone", mine };
  if (!full) return base;
  return { ...base, full: true, lead_id: m.lead_id, client_name: m.client_name, client_phone: m.client_phone, note: m.note,
    meet_url: m.meet_url, meet_open: m.meet_open, meet_error: m.meet_error, can_cancel: true };
}

/** Slots for one day + the user's upcoming calls. */
export async function dayView(user, day) {
  await ensureSchema();
  const cfg = await loadConfig();
  const days = bookableDays(cfg, TZ);
  if (!day || !days.includes(day)) day = days[0] || dayKey(new Date(), TZ);
  const slots = daySlots(cfg, day, TZ);
  const scope = await scopeFor(user);
  const now = Date.now();

  const dayFrom = slots[0]?.start, dayTo = slots[slots.length - 1]?.end;
  const [booked, busy, upcoming, connected] = await Promise.all([
    dayFrom ? sql`select ${cols()} from meetings m left join users u on u.id = m.booked_by
      where m.status = 'booked' and m.starts_at < ${dayTo} and m.ends_at > ${dayFrom}` : [],
    dayFrom && dayTo > new Date(now) ? busyTimes(dayFrom, dayTo) : [],
    sql`select ${cols()} from meetings m left join users u on u.id = m.booked_by
      where m.status = 'booked' and m.ends_at > now() - interval '30 minutes'
        ${scope.all ? sql`` : sql`and m.booked_by in ${sql(scope.ids)}`}
      order by m.starts_at limit 50`,
    isConnected(),
  ]);

  const overlaps = (a, s) => a.start < s.end && a.end > s.start;
  return {
    tz: TZ,
    day,
    days,
    expert: cfg.expert_name,
    slot_minutes: cfg.slot_minutes,
    template: cfg.template,
    google: connected,
    fixed_link: cfg.fixed_link || "",
    slots: slots.map((s) => {
      const m = booked.find((b) => overlaps({ start: new Date(b.starts_at), end: new Date(b.ends_at) }, s));
      const state = m ? "booked" : s.start.getTime() <= now ? "past" : busy.some((b) => overlaps(b, s)) ? "busy" : "free";
      return { start: s.start, end: s.end, state, meeting: m ? view(m, scope, user) : null };
    }),
    upcoming: upcoming.map((m) => view(m, scope, user)),
  };
}

async function loadMeeting(id) {
  const [m] = await sql`select ${cols()}, m.calendar_event_id from meetings m left join users u on u.id = m.booked_by where m.id = ${Number(id) || 0}`;
  if (!m) throw new HttpError(404, "Booking not found");
  return m;
}

/** Book a slot. The DB's unique index on (starts_at) for booked rows is the final guard against two reps grabbing it together. */
export async function book(user, body) {
  await ensureSchema();
  const cfg = await loadConfig();
  const start = new Date(body.start);
  if (isNaN(start)) throw new HttpError(400, "Pick a time slot");
  const day = dayKey(start, TZ);
  if (!bookableDays(cfg, TZ).includes(day)) throw new HttpError(400, "That day isn't open for bookings");
  const slot = daySlots(cfg, day, TZ).find((s) => s.start.getTime() === start.getTime());
  if (!slot) throw new HttpError(400, "That time isn't one of the expert's slots");
  if (slot.start.getTime() <= Date.now()) throw new HttpError(400, "That time has already passed");

  const client_name = String(body.client_name || "").trim().slice(0, 80);
  const client_phone = String(body.client_phone || "").trim().slice(0, 30);
  if (!client_name) throw new HttpError(400, "Enter the client's name");
  if (waNumber(client_phone).length < 10) throw new HttpError(400, "Enter the client's WhatsApp number");
  const note = String(body.note || "").trim().slice(0, 300) || null;

  let leadId = null;
  if (body.lead_id) leadId = (await loadLeadFor(user, body.lead_id)).id; // 403/404 if not theirs

  const busy = await busyTimes(slot.start, slot.end);
  if (busy.length) throw new HttpError(409, `${cfg.expert_name} is busy at that time. Pick another slot.`);

  let m;
  try {
    [m] = await sql.begin(async (tx) => {
      const clash = await tx`select 1 from meetings where status = 'booked' and starts_at < ${slot.end} and ends_at > ${slot.start} limit 1`;
      if (clash.length) throw new HttpError(409, "Someone just booked this slot. Pick another one.");
      const rows = await tx`insert into meetings (starts_at, ends_at, booked_by, lead_id, client_name, client_phone, note)
        values (${slot.start}, ${slot.end}, ${user.id}, ${leadId}, ${client_name}, ${client_phone}, ${note}) returning id`;
      if (leadId) {
        await tx`insert into activities (lead_id, user_id, type, data)
          values (${leadId}, ${user.id}, 'meeting', ${tx.json({ action: "booked", at: slot.start.toISOString(), expert: cfg.expert_name })})`;
        await tx`update leads set last_activity_at = now(), updated_at = now() where id = ${leadId}`;
      }
      return rows;
    });
  } catch (e) {
    if (e.code === "23505") throw new HttpError(409, "Someone just booked this slot. Pick another one.");
    throw e;
  }

  await attachLink(m.id, user);
  return loadMeeting(m.id).then(async (row) => view(row, await scopeFor(user), user));
}

/** Create the Meet link (and expert calendar event) for a booking. Safe to retry. */
export async function attachLink(id, user) {
  const m = await loadMeeting(id);
  if (m.meet_url) return m;
  const cfg = await loadConfig();
  if (cfg.fixed_link) {
    await sql`update meetings set meet_url = ${cfg.fixed_link}, meet_open = false, meet_error = null where id = ${m.id}`;
    return;
  }
  if (!(await isConnected())) {
    await sql`update meetings set meet_error = ${"The expert's Google account isn't connected yet (admin: Settings → Expert calls)."} where id = ${m.id}`;
    return;
  }
  const [booker] = await sql`select name, email from users where id = ${m.booked_by}`;
  try {
    const r = await createMeeting({
      start: new Date(m.starts_at),
      end: new Date(m.ends_at),
      summary: `${m.client_name} · call booked by ${booker?.name || "sales"}`,
      description: [`Client: ${m.client_name}`, `WhatsApp: ${m.client_phone}`, `Booked by: ${booker?.name || "-"}`, m.note ? `Note: ${m.note}` : ""].filter(Boolean).join("\n"),
      guestEmails: [booker?.email],
    });
    await sql`update meetings set meet_url = ${r.url}, meet_open = ${r.open}, meet_error = ${r.warning}, calendar_event_id = ${r.eventId} where id = ${m.id}`;
  } catch (e) {
    await sql`update meetings set meet_error = ${`Couldn't create the Meet link: ${e.message}`} where id = ${m.id}`;
  }
}

async function assertCanManage(user, m) {
  if (m.booked_by === user.id) return;
  const scope = await scopeFor(user);
  if (!inScope(scope, m.booked_by)) throw new HttpError(403, "Only the rep who booked it, their manager or an admin can change this");
}

export async function retryLink(user, id) {
  await ensureSchema();
  const m = await loadMeeting(id);
  await assertCanManage(user, m);
  if (m.status !== "booked") throw new HttpError(400, "This booking was cancelled");
  await attachLink(m.id, user);
  return view(await loadMeeting(m.id), await scopeFor(user), user);
}

export async function cancel(user, id) {
  await ensureSchema();
  const m = await loadMeeting(id);
  await assertCanManage(user, m);
  if (m.status !== "booked") return { ok: true };
  await sql`update meetings set status = 'cancelled', cancelled_at = now(), cancelled_by = ${user.id} where id = ${m.id}`;
  if (m.lead_id) {
    await sql`insert into activities (lead_id, user_id, type, data)
      values (${m.lead_id}, ${user.id}, 'meeting', ${sql.json({ action: "cancelled", at: new Date(m.starts_at).toISOString() })})`;
  }
  await cancelEvent(m.calendar_event_id);
  return { ok: true, label: `${fmtDay(m.starts_at, TZ)}, ${fmtTime(m.starts_at, TZ)}` };
}
