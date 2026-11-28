import { sql } from "./db";
import { HttpError } from "./auth";
import { scopeFor, inScope } from "./scope";

export async function loadLeadFor(user, id, scope) {
  const leadId = Number(id);
  if (!Number.isInteger(leadId)) throw new HttpError(400, "Bad lead id");
  const rows = await sql`select l.*, u.name as assigned_name, s.name as sheet_name, s.columns as sheet_columns
    from leads l left join users u on u.id = l.assigned_to left join sheets s on s.id = l.sheet_id
    where l.id = ${leadId}`;
  const lead = rows[0];
  if (!lead) throw new HttpError(404, "Lead not found");
  const sc = scope || (await scopeFor(user));
  if (!inScope(sc, lead.assigned_to))
    throw new HttpError(403, user.role === "manager" ? "This lead isn't assigned to you or your team" : "This lead is not assigned to you");
  return lead;
}
