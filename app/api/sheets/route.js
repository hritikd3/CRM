import { sql, ensureSchema } from "@/lib/db";
import { requireUser, handler, HttpError } from "@/lib/auth";
import { readSheetInput } from "@/lib/sheetInput";
import { fetchSheet, runSync } from "@/lib/sync";

export const maxDuration = 60;

/** Everyone: [{id, name}] for the "Sheet" filter. Admin: full details + lead counts. */
export const GET = handler(async () => {
  const user = await requireUser();
  await ensureSchema();
  if (user.role !== "admin") {
    const sheets = await sql`select id, name from sheets order by id`;
    return Response.json({ sheets });
  }
  const sheets = await sql`
    select s.id, s.name, s.url, s.active, s.assign_mode, s.assignees, s.last_sync, s.created_at,
      count(l.id)::int as total,
      count(l.id) filter (where l.assigned_to is null)::int as unassigned
    from sheets s left join leads l on l.sheet_id = s.id
    group by s.id order by s.id`;
  return Response.json({ sheets });
});

/** Admin: add a sheet. Checks the link works first, then pulls its leads right away. */
export const POST = handler(async (req) => {
  const admin = await requireUser({ admin: true });
  await ensureSchema();
  const input = readSheetInput(await req.json().catch(() => ({})));

  const dupe = await sql`select name from sheets where url = ${input.url}`;
  if (dupe.length) throw new HttpError(409, `This sheet is already added as "${dupe[0].name}"`);
  try {
    await fetchSheet(input.url);
  } catch (e) {
    throw new HttpError(400, e.message);
  }

  const [sheet] = await sql`
    insert into sheets (name, url, assign_mode, assignees, active)
    values (${input.name}, ${input.url}, ${input.assign_mode}, ${sql.json(input.assignees)}, true)
    returning id, name`;
  const sync = await runSync({ actorId: admin.id, sheetId: sheet.id });
  return Response.json({ sheet, sync: sync.sheets?.[0] || sync });
});
