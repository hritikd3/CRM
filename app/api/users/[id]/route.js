import { sql, ensureSchema } from "@/lib/db";
import { requireUser, handler, HttpError } from "@/lib/auth";

/** Admin: { status?: active|disabled|pending, role?: admin|sales, unassignLeads?: true } */
export const PATCH = handler(async (req, ctx) => {
  const admin = await requireUser({ admin: true });
  await ensureSchema();
  const { id } = await ctx.params;
  const userId = Number(id);
  const body = await req.json().catch(() => ({}));
  if (userId === admin.id && (body.status && body.status !== "active" || body.role && body.role !== "admin"))
    throw new HttpError(400, "You can't disable or demote yourself");
  if (body.status && !["active", "disabled", "pending"].includes(body.status)) throw new HttpError(400, "Bad status");
  if (body.role && !["admin", "sales"].includes(body.role)) throw new HttpError(400, "Bad role");
  const rows = await sql`update users set
      status = coalesce(${body.status || null}, status),
      role = coalesce(${body.role || null}, role)
    where id = ${userId} returning id`;
  if (!rows.length) throw new HttpError(404, "User not found");
  if (body.unassignLeads) {
    await sql`update leads set assigned_to = null, assigned_at = null where assigned_to = ${userId}
      and status not in ('converted','not_interested','junk')`;
  }
  return Response.json({ ok: true });
});
