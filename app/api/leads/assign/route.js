import { sql, ensureSchema } from "@/lib/db";
import { requireUser, handler, HttpError } from "@/lib/auth";
import { assignLeads, activeSalesIds } from "@/lib/assign";

/**
 * Admin only.
 * { leadIds: [..], userId }            -> give these leads to one person
 * { leadIds: [..], userIds: [..] }     -> spread these leads evenly
 * { allUnassigned: true, userIds? }    -> spread every unassigned lead (default: all active sales)
 */
export const POST = handler(async (req) => {
  const admin = await requireUser({ admin: true });
  await ensureSchema();
  const body = await req.json().catch(() => ({}));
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
  if (!leadIds.length) return Response.json({ assigned: 0 });

  const assigned = await assignLeads({ leadIds, userIds, actorId: admin.id, roundRobin: userIds.length > 1 });
  return Response.json({ assigned, total: leadIds.length });
});
