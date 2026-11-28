import { sql, ensureSchema } from "@/lib/db";
import { requireUser, handler, HttpError } from "@/lib/auth";

/** Admin: { status?, role?: admin|manager|sales, manager_id?: id|null (who they report to), unassignLeads? } */
export const PATCH = handler(async (req, ctx) => {
  const admin = await requireUser({ admin: true });
  await ensureSchema();
  const { id } = await ctx.params;
  const userId = Number(id);
  const body = await req.json().catch(() => ({}));
  if (userId === admin.id && (body.status && body.status !== "active" || body.role && body.role !== "admin"))
    throw new HttpError(400, "You can't disable or demote yourself");
  if (body.status && !["active", "disabled", "pending"].includes(body.status)) throw new HttpError(400, "Bad status");
  if (body.role && !["admin", "manager", "sales"].includes(body.role)) throw new HttpError(400, "Bad role");
  if (body.manager_id !== undefined && body.manager_id !== null) {
    const mid = Number(body.manager_id);
    if (mid === userId) throw new HttpError(400, "Someone can't report to themselves");
    const m = await sql`select role from users where id = ${mid}`;
    if (m[0]?.role !== "manager") throw new HttpError(400, "They can only report to someone with the Manager role");
  }
  const rows = await sql`update users set
      status = coalesce(${body.status || null}, status),
      role = coalesce(${body.role || null}, role)
    where id = ${userId} returning id`;
  if (!rows.length) throw new HttpError(404, "User not found");
  if (body.manager_id !== undefined) {
    await sql`update users set manager_id = ${body.manager_id === null ? null : Number(body.manager_id)} where id = ${userId}`;
  }
  if (body.role && body.role !== "manager") {
    await sql`update users set manager_id = null where manager_id = ${userId}`; // no longer a manager: their team reports to nobody
  }
  if (body.role && body.role !== "sales") {
    await sql`update users set manager_id = null where id = ${userId}`; // admins/managers don't report to a manager
  }
  if (body.unassignLeads) {
    await sql`update leads set assigned_to = null, assigned_at = null where assigned_to = ${userId}
      and status not in ('converted','not_interested','junk')`;
  }
  return Response.json({ ok: true });
});
