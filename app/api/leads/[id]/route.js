import { sql, ensureSchema, getSetting } from "@/lib/db";
import { requireUser, handler, HttpError } from "@/lib/auth";
import { loadLeadFor } from "@/lib/leadAccess";
import { assignLeads } from "@/lib/assign";
import { STATUS_KEYS } from "@/lib/constants";
import { scopeFor, canAssign } from "@/lib/scope";
import { notifyAssigned } from "@/lib/push";

export const GET = handler(async (_req, ctx) => {
  const user = await requireUser();
  await ensureSchema();
  const { id } = await ctx.params;
  const lead = await loadLeadFor(user, id);
  const activities = await sql`
    select a.id, a.type, a.note, a.data, a.created_at, u.name as user_name
    from activities a left join users u on u.id = a.user_id
    where a.lead_id = ${lead.id} order by a.created_at desc limit 200`;
  const { sheet_columns, ...rest } = lead;
  const columns = sheet_columns || (await getSetting("sheet_columns", []));
  return Response.json({ lead: rest, activities, columns });
});

/**
 * Body: { status?, follow_up_at? (ISO or null), note?, assigned_to? (admin) }
 * Everything in one request becomes one timeline entry.
 */
export const PATCH = handler(async (req, ctx) => {
  const user = await requireUser();
  await ensureSchema();
  const { id } = await ctx.params;
  const scope = await scopeFor(user);
  const lead = await loadLeadFor(user, id, scope);
  const body = await req.json().catch(() => ({}));

  if ("assigned_to" in body) {
    if (!canAssign(user)) throw new HttpError(403, "Only admins and managers can reassign leads");
    const to = body.assigned_to === null || body.assigned_to === "" ? null : Number(body.assigned_to);
    if (!scope.all && (to === null || !scope.ids.includes(to)))
      throw new HttpError(403, "You can only assign leads to yourself or your team");
    if (to === null) {
      if (lead.assigned_to !== null) {
        await sql`
          with u as (update leads set assigned_to = null, assigned_at = null, updated_at = now() where id = ${lead.id} returning id)
          insert into activities (lead_id, user_id, type, data)
          select id, ${user.id}, 'assign', ${sql.json({ from: lead.assigned_to, to: null })} from u`;
      }
    } else {
      const ok = await sql`select 1 from users where id = ${to} and status = 'active'`;
      if (!ok.length) throw new HttpError(400, "That team member is not active");
      const alerts = [];
      await assignLeads({ leadIds: [lead.id], userIds: [to], actorId: user.id, collect: alerts });
      await notifyAssigned(alerts, { actorId: user.id });
    }
  }

  const changes = {};
  let newStatus = lead.status;
  if (body.status !== undefined && body.status !== lead.status) {
    if (!STATUS_KEYS.includes(body.status)) throw new HttpError(400, "Unknown status");
    changes.status_from = lead.status;
    changes.status_to = body.status;
    newStatus = body.status;
  }
  let followUp = lead.follow_up_at;
  if (body.follow_up_at !== undefined) {
    const next = body.follow_up_at ? new Date(body.follow_up_at) : null;
    if (next && isNaN(next)) throw new HttpError(400, "Bad follow-up date");
    const prevMs = lead.follow_up_at ? new Date(lead.follow_up_at).getTime() : null;
    if ((next?.getTime() ?? null) !== prevMs) {
      changes.follow_up_at = next ? next.toISOString() : null;
      followUp = next;
    }
  }
  const note = String(body.note || "").trim().slice(0, 4000);

  if (Object.keys(changes).length || note) {
    await sql`
      with u as (
        update leads set status = ${newStatus}, follow_up_at = ${followUp},
          last_activity_at = now(), updated_at = now() where id = ${lead.id} returning id
      )
      insert into activities (lead_id, user_id, type, note, data)
      select id, ${user.id}, 'update', ${note || null}, ${sql.json(changes)} from u`;
  }
  return Response.json({ ok: true });
});
