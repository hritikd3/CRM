import * as webpush from "web-push";
import { sql } from "./db";

/**
 * Browser push notifications ("your phone buzzes when a lead is assigned to you").
 * Keys: uses VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY if set, otherwise creates a pair once
 * and keeps it in the settings table, so nothing extra has to be configured.
 */
let cached = null;

export async function getVapidKeys() {
  if (cached) return cached;
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    cached = { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY };
    return cached;
  }
  const fresh = webpush.generateVAPIDKeys();
  // "do nothing" on conflict so two servers starting at once can't end up with different keys
  await sql`insert into settings (key, value) values ('vapid_keys', ${sql.json(fresh)}) on conflict (key) do nothing`;
  const [row] = await sql`select value from settings where key = 'vapid_keys'`;
  cached = row.value;
  return cached;
}

async function vapidDetails() {
  const keys = await getVapidKeys();
  let subject = process.env.VAPID_SUBJECT;
  if (!subject) {
    const [admin] = await sql`select email from users where role = 'admin' order by id limit 1`;
    subject = `mailto:${admin?.email || "admin@example.com"}`;
  }
  return { subject, publicKey: keys.publicKey, privateKey: keys.privateKey };
}

/** Send one payload to every device of these users. Dead subscriptions are removed. */
export async function sendToUsers(userIds, payload) {
  if (!userIds.length) return { sent: 0, failed: 0 };
  const subs = await sql`
    select s.* from push_subscriptions s join users u on u.id = s.user_id
    where s.user_id in ${sql(userIds)} and u.status = 'active'`;
  return sendToSubs(subs, () => payload);
}

async function sendToSubs(subs, payloadFor) {
  if (!subs.length) return { sent: 0, failed: 0 };
  const details = await vapidDetails();
  let sent = 0, failed = 0;
  const dead = [], ok = [];
  await Promise.allSettled(subs.map(async (s) => {
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify(payloadFor(s)),
        { vapidDetails: details, TTL: 60 * 60 * 6, urgency: "high", timeout: 8000 },
      );
      sent++; ok.push(s.id);
    } catch (e) {
      failed++;
      if (e.statusCode === 404 || e.statusCode === 410) dead.push(s.id); // phone unsubscribed / app removed
      else console.error("push failed", e.statusCode || "", e.body || e.message);
    }
  }));
  if (dead.length) await sql`delete from push_subscriptions where id in ${sql(dead)}`;
  if (ok.length) await sql`update push_subscriptions set last_ok_at = now() where id in ${sql(ok)}`;
  return { sent, failed };
}

function fmtPhone(p) {
  const d = String(p || "").replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("91")) return `+91 ${d.slice(2, 7)} ${d.slice(7)}`;
  return p || "";
}

/**
 * Tell each person about leads just assigned to them.
 * rows: [{ lead_id, to_user }]. Leads someone assigned to themselves are skipped.
 * One lead → "🔥 New lead: Ronak Patel"; several → "🔥 5 new leads for you".
 * Never throws: an alert problem must not break assigning.
 */
export async function notifyAssigned(rows, { actorId = null } = {}) {
  try {
    const list = (rows || []).filter((r) => r.to_user && r.to_user !== actorId);
    if (!list.length) return;
    const leadIds = [...new Set(list.map((r) => r.lead_id))];
    const leads = await sql`
      select l.id, l.full_name, l.phone, l.campaign_name, s.name as sheet_name
      from leads l left join sheets s on s.id = l.sheet_id where l.id in ${sql(leadIds)}`;
    const byId = new Map(leads.map((l) => [l.id, l]));

    const perUser = new Map();
    for (const r of list) {
      if (!perUser.has(r.to_user)) perUser.set(r.to_user, []);
      const l = byId.get(r.lead_id);
      if (l) perUser.get(r.to_user).push(l);
    }

    const payloads = new Map();
    for (const [userId, ls] of perUser) {
      if (!ls.length) continue;
      if (ls.length === 1) {
        const l = ls[0];
        const where = l.sheet_name || l.campaign_name;
        payloads.set(userId, {
          title: `🔥 New lead: ${l.full_name || "Unnamed lead"}`,
          body: [where, fmtPhone(l.phone)].filter(Boolean).join(" · ") + "\nTap to call",
          url: `/leads?lead=${l.id}`,
          tag: `lead-${l.id}`,
        });
      } else {
        const names = ls.slice(0, 3).map((l) => l.full_name || "Unnamed").join(", ");
        payloads.set(userId, {
          title: `🔥 ${ls.length} new leads for you`,
          body: `${names}${ls.length > 3 ? ` + ${ls.length - 3} more` : ""}\nTap to start calling`,
          url: "/leads?view=untouched",
          tag: "lead-batch",
        });
      }
    }
    if (!payloads.size) return;
    const subs = await sql`
      select s.* from push_subscriptions s join users u on u.id = s.user_id
      where s.user_id in ${sql([...payloads.keys()])} and u.status = 'active'`;
    await sendToSubs(subs, (s) => payloads.get(s.user_id));
  } catch (e) {
    console.error("notifyAssigned failed", e);
  }
}
