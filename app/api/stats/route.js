import { sql, ensureSchema } from "@/lib/db";
import { requireUser, handler, HttpError } from "@/lib/auth";
import { scopeFor, canAssign } from "@/lib/scope";
import { TZ } from "@/lib/tz";

function rangeStart(range) {
  if (range === "today") return sql`date_trunc('day', now() at time zone ${TZ}) at time zone ${TZ}`;
  if (range === "7d") return sql`now() - interval '7 days'`;
  if (range === "30d") return sql`now() - interval '30 days'`;
  return sql`'epoch'::timestamptz`;
}

export const GET = handler(async (req) => {
  const user = await requireUser();
  if (!canAssign(user)) throw new HttpError(403, "Admins and managers only");
  const scope = await scopeFor(user);
  const mine = scope.all ? sql`true` : sql`l.assigned_to in ${sql(scope.ids)}`;
  await ensureSchema();
  const range = new URL(req.url).searchParams.get("range") || "today";
  const since = rangeStart(range);

  const [[overview], reps, campaigns, feed, sheets] = await Promise.all([
  sql`
    select count(*)::int as total,
      count(*) filter (where lead_created_at >= ${since})::int as new_in_range,
      count(*) filter (where assigned_to is null)::int as unassigned,
      count(*) filter (where status = 'new' and last_activity_at is null)::int as untouched,
      count(*) filter (where status = 'converted')::int as converted,
      count(*) filter (where follow_up_at < now() and status not in ('converted','not_interested','junk'))::int as overdue
    from leads l where ${mine}`,

  sql`
    select u.id, u.name, u.email, u.role, u.status,
      count(l.id)::int as allocated,
      count(l.id) filter (where l.assigned_at >= ${since})::int as allocated_in_range,
      count(l.id) filter (where l.status = 'new' and l.last_activity_at is null)::int as untouched,
      count(l.id) filter (where l.status = 'contacted')::int as contacted,
      count(l.id) filter (where l.status = 'not_reachable')::int as not_reachable,
      count(l.id) filter (where l.status = 'follow_up')::int as follow_up,
      count(l.id) filter (where l.status = 'interested')::int as interested,
      count(l.id) filter (where l.status = 'converted')::int as converted,
      count(l.id) filter (where l.status = 'not_interested')::int as not_interested,
      count(l.id) filter (where l.status = 'junk')::int as junk,
      count(l.id) filter (where l.follow_up_at < now() and l.status not in ('converted','not_interested','junk'))::int as overdue,
      coalesce(a.calls, 0)::int as calls, coalesce(a.updates, 0)::int as updates,
      coalesce(a.remarks, 0)::int as remarks, a.last_at,
      coalesce(t.minutes, 0)::int as minutes
    from users u
    left join leads l on l.assigned_to = u.id
    left join lateral (
      select count(*) filter (where type = 'call' and created_at >= ${since}) as calls,
             count(*) filter (where type = 'update' and created_at >= ${since}) as updates,
             count(*) filter (where type = 'update' and note is not null and created_at >= ${since}) as remarks,
             max(created_at) filter (where type in ('call','update')) as last_at
      from activities where user_id = u.id
    ) a on true
    left join lateral (
      select sum(active_minutes + call_minutes) as minutes from user_days
      where user_id = u.id and day >= (${since} at time zone ${TZ})::date
    ) t on true
    where u.status = 'active' and ${scope.all
      ? sql`(u.role = 'sales' or exists (select 1 from leads x where x.assigned_to = u.id))`
      : sql`u.id in ${sql(scope.ids)}`}
    group by u.id, a.calls, a.updates, a.remarks, a.last_at, t.minutes
    order by allocated desc, u.name`,

  sql`
    select coalesce(campaign_name, '(none)') as campaign, count(*)::int as total,
      count(*) filter (where lead_created_at >= ${since})::int as in_range,
      count(*) filter (where status = 'converted')::int as converted,
      count(*) filter (where status in ('interested','follow_up'))::int as warm
    from leads l where ${mine} group by 1 order by total desc limit 12`,

  sql`
    select a.id, a.type, a.note, a.data, a.created_at, u.name as user_name, l.id as lead_id, l.full_name as lead_name
    from activities a join leads l on l.id = a.lead_id left join users u on u.id = a.user_id
    where a.type in ('update','call') and ${mine} order by a.created_at desc limit 40`,

  !scope.all ? Promise.resolve([]) : sql`
    select s.id, s.name, s.active, s.assign_mode, s.last_sync,
      count(l.id)::int as total,
      count(l.id) filter (where l.lead_created_at >= ${since})::int as in_range,
      count(l.id) filter (where l.assigned_to is null)::int as unassigned,
      count(l.id) filter (where l.status = 'new' and l.last_activity_at is null)::int as untouched,
      count(l.id) filter (where l.status in ('interested','follow_up'))::int as warm,
      count(l.id) filter (where l.status = 'converted')::int as converted
    from sheets s left join leads l on l.sheet_id = s.id
    group by s.id order by s.id`,
  ]);

  return Response.json({ range, overview, reps, campaigns, feed, sheets });
});
