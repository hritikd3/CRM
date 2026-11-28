import { sql, ensureSchema } from "@/lib/db";
import { requireUser, handler } from "@/lib/auth";
import { STATUS_KEYS } from "@/lib/constants";
import { TZ } from "@/lib/tz";
import { scopeFor } from "@/lib/scope";

const CLOSED = ["converted", "not_interested", "junk"];
const PAGE_SIZE = 50;

function and(conds) {
  return conds.reduce((acc, c) => sql`${acc} and ${c}`, sql`true`);
}

export const GET = handler(async (req) => {
  const user = await requireUser();
  await ensureSchema();
  const p = new URL(req.url).searchParams;
  const q = (p.get("q") || "").trim();
  const status = p.get("status") || "";
  const assignee = p.get("assignee") || "";
  const view = p.get("view") || "";
  const campaign = p.get("campaign") || "";
  const sheet = p.get("sheet") || "";
  const page = Math.max(1, parseInt(p.get("page") || "1", 10));

  const base = [];
  const scope = await scopeFor(user);
  if (!scope.all) {
    const one = /^\d+$/.test(assignee) && scope.ids.includes(Number(assignee)) ? Number(assignee) : null;
    base.push(one ? sql`l.assigned_to = ${one}` : sql`l.assigned_to in ${sql(scope.ids)}`);
  } else if (assignee === "unassigned") base.push(sql`l.assigned_to is null`);
  else if (assignee && /^\d+$/.test(assignee)) base.push(sql`l.assigned_to = ${Number(assignee)}`);

  if (q) {
    const like = `%${q}%`;
    const digits = q.replace(/\D/g, "");
    base.push(sql`(l.full_name ilike ${like} or l.email ilike ${like} or l.campaign_name ilike ${like}
      or l.adset_name ilike ${like} ${digits.length >= 4 ? sql`or regexp_replace(l.phone, '\\D', '', 'g') like ${"%" + digits + "%"}` : sql``})`);
  }
  if (campaign) base.push(sql`l.campaign_name = ${campaign}`);
  if (sheet === "none") base.push(sql`l.sheet_id is null`);
  else if (/^\d+$/.test(sheet)) base.push(sql`l.sheet_id = ${Number(sheet)}`);
  if (view === "today") base.push(sql`(l.follow_up_at at time zone ${TZ})::date = (now() at time zone ${TZ})::date`);
  if (view === "overdue") base.push(sql`l.follow_up_at < now() and l.status not in ${sql(CLOSED)}`);
  if (view === "untouched") base.push(sql`l.status = 'new' and l.last_activity_at is null`);
  if (view === "new_today") base.push(sql`(l.lead_created_at at time zone ${TZ})::date = (now() at time zone ${TZ})::date`);

  const where = and(base);
  const whereWithStatus = status && STATUS_KEYS.includes(status) ? and([where, sql`l.status = ${status}`]) : where;

  const [leads, countRows, statusCounts] = await Promise.all([
    sql`
      select l.id, l.full_name, l.phone, l.email, l.platform, l.campaign_name, l.adset_name, l.form_name,
             l.lead_created_at, l.status, l.assigned_to, u.name as assigned_name, l.follow_up_at,
             l.call_count, l.last_activity_at, l.sheet_id, s.name as sheet_name,
             (select a.note from activities a where a.lead_id = l.id and a.note is not null and a.note <> ''
               order by a.created_at desc limit 1) as last_note
      from leads l left join users u on u.id = l.assigned_to left join sheets s on s.id = l.sheet_id
      where ${whereWithStatus}
      order by ${view === "today" || view === "overdue" ? sql`l.follow_up_at asc` : sql`l.lead_created_at desc nulls last, l.id desc`}
      limit ${PAGE_SIZE} offset ${(page - 1) * PAGE_SIZE}`,
    sql`select count(*)::int as n from leads l where ${whereWithStatus}`,
    sql`select l.status, count(*)::int as n from leads l where ${where} group by l.status`,
  ]);

  const counts = Object.fromEntries(statusCounts.map((r) => [r.status, r.n]));
  counts.all = statusCounts.reduce((s, r) => s + r.n, 0);
  return Response.json({ leads, total: countRows[0].n, page, pageSize: PAGE_SIZE, counts });
});
