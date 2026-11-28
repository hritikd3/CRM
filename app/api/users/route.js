import { sql, ensureSchema } from "@/lib/db";
import { requireUser, handler } from "@/lib/auth";

export const GET = handler(async () => {
  await requireUser({ admin: true });
  await ensureSchema();
  const users = await sql`
    select u.id, u.name, u.email, u.phone, u.role, u.status, u.created_at, u.manager_id,
      (select count(*)::int from users m where m.manager_id = u.id) as team_size,
      (select count(*)::int from leads l where l.assigned_to = u.id) as lead_count
    from users u order by (u.status = 'pending') desc, u.role, u.name`;
  return Response.json({ users });
});
