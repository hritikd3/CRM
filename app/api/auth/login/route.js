import { sql, ensureSchema } from "@/lib/db";
import { checkPassword, createSession, handler, HttpError } from "@/lib/auth";

export const POST = handler(async (req) => {
  await ensureSchema();
  const body = await req.json().catch(() => ({}));
  const email = String(body.email || "").trim().toLowerCase();
  const rows = await sql`select id, name, email, role, status, password_hash from users where email = ${email}`;
  const u = rows[0];
  if (!u || !(await checkPassword(String(body.password || ""), u.password_hash)))
    throw new HttpError(401, "Wrong email or password");
  if (u.status === "disabled") throw new HttpError(403, "This account has been disabled. Contact your admin.");
  await createSession(u.id);
  return Response.json({ user: { id: u.id, name: u.name, email: u.email, role: u.role, status: u.status } });
});
