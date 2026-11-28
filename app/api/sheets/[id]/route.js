import { sql, ensureSchema } from "@/lib/db";
import { requireUser, handler, HttpError } from "@/lib/auth";
import { readSheetInput } from "@/lib/sheetInput";
import { fetchSheet, runSync } from "@/lib/sync";

export const maxDuration = 60;

/** Admin: edit name / link / who gets the leads / pause. */
export const PATCH = handler(async (req, ctx) => {
  const admin = await requireUser({ admin: true });
  await ensureSchema();
  const { id } = await ctx.params;
  const sheetId = Number(id);
  const [current] = await sql`select * from sheets where id = ${sheetId}`;
  if (!current) throw new HttpError(404, "Sheet not found");

  const body = await req.json().catch(() => ({}));
  const input = readSheetInput({ ...body, ...((body.assign_mode === "people" || body.assign_mode === "manager") && body.assignees === undefined ? { assignees: current.assignees } : {}) }, { partial: true });
  if (input.url && input.url !== current.url) {
    const dupe = await sql`select name from sheets where url = ${input.url} and id <> ${sheetId}`;
    if (dupe.length) throw new HttpError(409, `This sheet is already added as "${dupe[0].name}"`);
    try { await fetchSheet(input.url); } catch (e) { throw new HttpError(400, e.message); }
  }

  const next = { ...current, ...input };
  await sql`update sheets set name = ${next.name}, url = ${next.url}, active = ${next.active},
    assign_mode = ${next.assign_mode}, assignees = ${sql.json(next.assignees || [])} where id = ${sheetId}`;

  // Link changed or sheet switched back on: pull leads now
  let sync = null;
  if ((input.url && input.url !== current.url) || (input.active === true && !current.active)) {
    sync = (await runSync({ actorId: admin.id, sheetId })).sheets?.[0] || null;
  }
  return Response.json({ ok: true, sync });
});

/** Admin: remove a sheet. Its leads, statuses and remarks are kept (shown as "Removed sheet"). */
export const DELETE = handler(async (_req, ctx) => {
  await requireUser({ admin: true });
  await ensureSchema();
  const { id } = await ctx.params;
  const rows = await sql`delete from sheets where id = ${Number(id)} returning id`;
  if (!rows.length) throw new HttpError(404, "Sheet not found");
  return Response.json({ ok: true });
});
