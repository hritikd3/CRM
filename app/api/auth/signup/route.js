import { sql, ensureSchema } from "@/lib/db";
import { hashPassword, createSession, handler, HttpError } from "@/lib/auth";

export const POST = handler(async (req) => {
  await ensureSchema();
  const body = await req.json().catch(() => ({}));
  const name = String(body.name || "").trim();
  const email = String(body.email || "").trim().toLowerCase();
  const phone = String(body.phone || "").trim() || null;
  const password = String(body.password || "");
  if (!name || !email || !password) throw new HttpError(400, "Name, email and password are required");
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new HttpError(400, "Enter a valid email");
  if (password.length < 6) throw new HttpError(400, "Password must be at least 6 characters");

  const exists = await sql`select 1 from users where email = ${email}`;
  if (exists.length) throw new HttpError(409, "An account with this email already exists");

  const adminEmails = (process.env.ADMIN_EMAILS || process.env.ADMIN_EMAIL || "")
    .split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  const [{ count }] = await sql`select count(*)::int as count from users`;
  const isAdmin = count === 0 || adminEmails.includes(email);

  const [user] = await sql`
    insert into users (name, email, phone, password_hash, role, status)
    values (${name}, ${email}, ${phone}, ${await hashPassword(password)},
            ${isAdmin ? "admin" : "sales"}, ${isAdmin ? "active" : "pending"})
    returning id, name, email, role, status`;
  await createSession(user.id);
  return Response.json({ user });
});
