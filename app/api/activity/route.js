import { sql, ensureSchema } from "@/lib/db";
import { requireUser, handler, HttpError } from "@/lib/auth";
import { scopeFor, canAssign } from "@/lib/scope";
import { TZ } from "@/lib/tz";

/**
 * Time report for admins (everyone) and managers (themselves + their team).
 * ?days=7 → per person: each day's active + call minutes, today's first/last activity and hour-by-hour minutes,
 * plus today's calls / updates for context.
 */
export const GET = handler(async (req) => {
  const user = await requireUser();
  if (!canAssign(user)) throw new HttpError(403, "Admins and managers only");
  await ensureSchema();
  const scope = await scopeFor(user);
  const days = Math.min(31, Math.max(1, parseInt(new URL(req.url).searchParams.get("days") || "7", 10)));

  const [{ today }] = await sql`select (now() at time zone ${TZ})::date::text as today`;
  const dates = (await sql`
    select to_char(d, 'YYYY-MM-DD') as d from generate_series(${today}::date - ${days - 1}::int, ${today}::date, interval '1 day') d`
  ).map((r) => r.d);

  const people = await sql`
    select id, name, role from users
    where status = 'active' and ${scope.all ? sql`(role in ('sales','manager') or exists (select 1 from user_days x where x.user_id = users.id))` : sql`id in ${sql(scope.ids)}`}
    order by name`;
  if (!people.length) return Response.json({ dates, today, people: [] });
  const ids = people.map((p) => p.id);

  const [rows, counts] = await Promise.all([
    sql`select user_id, to_char(day, 'YYYY-MM-DD') as day, active_minutes, call_minutes, first_at, last_at, by_hour
        from user_days where user_id in ${sql(ids)} and day >= ${dates[0]}::date`,
    sql`select user_id,
          count(*) filter (where type = 'call')::int as calls,
          count(*) filter (where type = 'update')::int as updates
        from activities
        where user_id in ${sql(ids)} and created_at >= (${today}::date::timestamp at time zone ${TZ})
        group by user_id`,
  ]);

  const out = people.map((p) => {
    const mine = rows.filter((r) => r.user_id === p.id);
    const byDay = Object.fromEntries(mine.map((r) => [r.day, { active: r.active_minutes, call: r.call_minutes }]));
    const t = mine.find((r) => r.day === today);
    const c = counts.find((x) => x.user_id === p.id);
    const total = mine.reduce((s, r) => s + r.active_minutes + r.call_minutes, 0);
    const workedDays = mine.filter((r) => r.active_minutes + r.call_minutes > 0).length;
    return {
      id: p.id, name: p.name, role: p.role,
      days: byDay,
      total,
      avg: workedDays ? Math.round(total / workedDays) : 0,
      today: t ? { active: t.active_minutes, call: t.call_minutes, first_at: t.first_at, last_at: t.last_at, by_hour: t.by_hour } : null,
      calls_today: c?.calls || 0,
      updates_today: c?.updates || 0,
    };
  });
  out.sort((a, b) => ((b.today?.active || 0) + (b.today?.call || 0)) - ((a.today?.active || 0) + (a.today?.call || 0)));
  return Response.json({ dates, today, people: out });
});
