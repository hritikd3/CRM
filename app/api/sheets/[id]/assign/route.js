import { sql, ensureSchema } from "@/lib/db";
import { requireUser, handler, HttpError } from "@/lib/auth";
import { assignLeads, sheetTargetIds, activeSalesIds } from "@/lib/assign";
import { notifyAssigned } from "@/lib/push";

/** Admin: give this sheet's waiting (unassigned) leads to its people, or to the whole team if it has none. */
export const POST = handler(async (_req, ctx) => {
  const admin = await requireUser({ admin: true });
  await ensureSchema();
  const { id } = await ctx.params;
  const [sheet] = await sql`select * from sheets where id = ${Number(id)}`;
  if (!sheet) throw new HttpError(404, "Sheet not found");
  const userIds = sheet.assign_mode === "manual" ? await activeSalesIds() : await sheetTargetIds(sheet);
  if (!userIds.length) throw new HttpError(400, "No active people to assign to. Approve team members first.");
  const leadIds = (await sql`select id from leads where sheet_id = ${sheet.id} and assigned_to is null
    order by lead_created_at asc nulls last, id`).map((r) => r.id);
  if (!leadIds.length) return Response.json({ assigned: 0 });
  const alerts = [];
  const assigned = await assignLeads({ leadIds, userIds, actorId: admin.id, roundRobin: true, rrKey: `rr_sheet_${sheet.id}`, collect: alerts });
  await notifyAssigned(alerts, { actorId: admin.id });
  return Response.json({ assigned });
});
