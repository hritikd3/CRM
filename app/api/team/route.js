import { sql, ensureSchema } from "@/lib/db";
import { requireUser, handler } from "@/lib/auth";

/** Minimal list of active team members (names only) — used for assignment dropdowns and history. */
export const GET = handler(async () => {
  await requireUser();
  await ensureSchema();
  const team = await sql`select id, name, role, manager_id from users where status = 'active' order by name`;
  return Response.json({ team });
});
