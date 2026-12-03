import { sql, ensureSchema } from "@/lib/db";
import { requireUser, handler, HttpError } from "@/lib/auth";
import { assignLeads, activeSalesIds } from "@/lib/assign";
import { scopeFor, canAssign } from "@/lib/scope";
import { notifyAssigned } from "@/lib/push";

/**
 * Admin only.
 * { leadIds: [..], userId }            -> give these leads to one person
 * { leadIds: [..], userIds: [..] }     -> spread these leads evenly
 * { allUnassigned: true, userIds? }    -> spread every unassigned lead (default: all active sales)
 */
export const POST = handler(async (req) => {
  const admin = await requireUser();
  if (!canAssign(admin)) throw new HttpError(403, "Only admins and managers can assign leads");
  await ensureSchema();
  const scope = await scopeFor(admin);
  const body = await req.json().catch(() => ({}));
  if (!scope.all && body.allUnassigned) throw new HttpError(403, "Only admins can distribute unassigned leads");
  let leadIds = Array.isArray(body.leadIds) ? body.leadIds.map(Number).filter(Number.isInteger) : [];
  if (body.allUnassigned) {
    leadIds = (await sql`select id from leads where assigned_to is null order by lead_created_at asc nulls last, id`).map((r) => r.id);
  }
  let userIds = body.userId ? [Number(body.userId)] : Array.isArray(body.userIds) ? body.userIds.map(Number) : [];
  if (!userIds.length && body.allUnassigned) userIds = await activeSalesIds();
  if (!userIds.length) throw new HttpError(400, "Choose who to assign to");
  const valid = (await sql`select id from users where id in ${sql(userIds)} and status = 'active'`).map((r) => r.id);
  userIds = userIds.filter((u) => valid.includes(u));
  if (!userIds.length) throw new HttpError(400, "Those team members are not active");
  if (!scope.all) {
    if (userIds.some((u) => !scope.ids.includes(u))) throw new HttpError(403, "You can only assign leads to yourself or your team");
    if (leadIds.length) {
      const [{ n }] = await sql`select count(*)::int as n from leads where id in ${sql(leadIds)} and assigned_to in ${sql(scope.ids)}`;
      if (n !== new Set(leadIds).size) throw new HttpError(403, "Some of these leads aren't in your team");
    }
  }
  if (!leadIds.length) return Response.json({ assigned: 0 });

  const alerts = [];
  const assigned = await assignLeads({ leadIds, userIds, actorId: admin.id, roundRobin: userIds.length > 1, collect: alerts });
  await notifyAssigned(alerts, { actorId: admin.id });
  return Response.json({ assigned, total: leadIds.length });
});
