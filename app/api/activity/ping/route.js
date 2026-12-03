import { sql, ensureSchema } from "@/lib/db";
import { requireUser, handler } from "@/lib/auth";
import { TZ } from "@/lib/tz";

/**
 * Heartbeat from an open CRM tab, sent about once a minute while the person is actually using it.
 * Body: { active: true }        → counts this minute as active time (once, even with several tabs open)
 *       { callMinutes: n }      → time spent away on a call/WhatsApp after tapping it (capped at 8)
 * Returns today's totals so the "today" timer can update.
 */
export const POST = handler(async (req) => {
  const user = await requireUser();
  await ensureSchema();
  const body = await req.json().catch(() => ({}));
  const active = body.active === true;
  const callMinutes = Math.max(0, Math.min(8, Math.round(Number(body.callMinutes) || 0)));

  const [{ day, hour }] = await sql`
    select (now() at time zone ${TZ})::date::text as day, extract(hour from now() at time zone ${TZ})::int::text as hour`;

  const rows = await sql`
    insert into user_days (user_id, day, active_minutes, call_minutes, first_at, last_at, last_minute, by_hour)
    values (${user.id}, ${day}, ${active ? 1 : 0}, ${callMinutes}, now(), now(),
            ${active ? sql`date_trunc('minute', now())` : null},
            ${active ? sql`jsonb_build_object(${hour}::text, 1)` : sql`'{}'::jsonb`})
    on conflict (user_id, day) do update set
      active_minutes = user_days.active_minutes + case
        when ${active} and (user_days.last_minute is null or user_days.last_minute < date_trunc('minute', now())) then 1 else 0 end,
      by_hour = case
        when ${active} and (user_days.last_minute is null or user_days.last_minute < date_trunc('minute', now()))
        then jsonb_set(user_days.by_hour, array[${hour}::text], to_jsonb(coalesce((user_days.by_hour->>${hour})::int, 0) + 1))
        else user_days.by_hour end,
      call_minutes = least(user_days.call_minutes + ${callMinutes}, 24 * 60),
      last_at = now(),
      last_minute = case when ${active} then date_trunc('minute', now()) else user_days.last_minute end
    returning active_minutes, call_minutes, first_at`;
  return Response.json(rows[0]);
});

/** Today's totals for the logged-in person (for the timer when the app opens). */
export const GET = handler(async () => {
  const user = await requireUser();
  await ensureSchema();
  const rows = await sql`
    select active_minutes, call_minutes, first_at from user_days
    where user_id = ${user.id} and day = (now() at time zone ${TZ})::date`;
  return Response.json(rows[0] || { active_minutes: 0, call_minutes: 0, first_at: null });
});
