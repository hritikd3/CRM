import { ensureSchema, setSetting } from "@/lib/db";
import { requireUser, handler, HttpError } from "@/lib/auth";
import { loadConfig } from "@/lib/meetings";
import { connectionInfo } from "@/lib/google";
import { hmToMin, cleanMeetLink, DEFAULT_MEETING_TEMPLATE } from "@/lib/meetingShared";
import { sql } from "@/lib/db";

/** Admin: booking hours, message and the Google connection status. */
export const GET = handler(async () => {
  await requireUser({ admin: true });
  await ensureSchema();
  const [config, google] = await Promise.all([loadConfig(), connectionInfo()]);
  return Response.json({ config, google, default_template: DEFAULT_MEETING_TEMPLATE });
});

export const PUT = handler(async (req) => {
  await requireUser({ admin: true });
  await ensureSchema();
  const b = await req.json().catch(() => ({}));
  const cur = await loadConfig();
  const days = Array.isArray(b.days) ? [...new Set(b.days.map(Number).filter((d) => d >= 0 && d <= 6))].sort() : cur.days;
  const start = b.start ?? cur.start, end = b.end ?? cur.end;
  const slot = Number(b.slot_minutes ?? cur.slot_minutes), gap = Number(b.gap_minutes ?? cur.gap_minutes);
  if (!days.length) throw new HttpError(400, "Pick at least one working day");
  if (hmToMin(start) == null || hmToMin(end) == null) throw new HttpError(400, "Enter the hours like 11:00 and 19:00");
  if (hmToMin(end) - hmToMin(start) < slot) throw new HttpError(400, "The end time must be after the start time");
  if (![15, 20, 30, 45, 60].includes(slot)) throw new HttpError(400, "Pick a call length");
  if (![0, 5, 10, 15, 30].includes(gap)) throw new HttpError(400, "Pick a break length");
  const template = String(b.template ?? cur.template).trim().slice(0, 1500);
  if (!template) throw new HttpError(400, "The message can't be empty");
  const fixed_link = cleanMeetLink(b.fixed_link ?? cur.fixed_link);
  if (fixed_link === null) throw new HttpError(400, "That meeting link doesn't look right. Paste the full link, e.g. https://meet.google.com/abc-defg-hij");
  const config = {
    fixed_link,
    expert_name: String(b.expert_name ?? cur.expert_name).trim().slice(0, 60) || "our SEO expert",
    days, start, end, slot_minutes: slot, gap_minutes: gap,
    horizon_days: Math.min(30, Math.max(3, Number(b.horizon_days ?? cur.horizon_days) || 14)),
    template,
  };
  await setSetting("meeting_config", config);
  // upcoming bookings that have no link yet get the shared link now
  if (fixed_link) {
    await sql`update meetings set meet_url = ${fixed_link}, meet_open = false, meet_error = null
      where status = 'booked' and meet_url is null and ends_at > now()`;
  }
  return Response.json({ config });
});
