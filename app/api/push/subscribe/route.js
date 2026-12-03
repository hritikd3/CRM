import { sql, ensureSchema } from "@/lib/db";
import { requireUser, handler, HttpError } from "@/lib/auth";

/** Save this browser/phone as a place to send the logged-in user's lead alerts. */
export const POST = handler(async (req) => {
  const user = await requireUser();
  await ensureSchema();
  const { subscription } = await req.json().catch(() => ({}));
  const endpoint = String(subscription?.endpoint || "");
  const p256dh = String(subscription?.keys?.p256dh || "");
  const auth = String(subscription?.keys?.auth || "");
  if (!/^https?:\/\//.test(endpoint) || !p256dh || !auth) throw new HttpError(400, "Invalid subscription");
  const ua = (req.headers.get("user-agent") || "").slice(0, 300);
  // Same phone, different person logged in → the alerts follow whoever is logged in now
  await sql`
    insert into push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
    values (${user.id}, ${endpoint}, ${p256dh}, ${auth}, ${ua})
    on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh,
      auth = excluded.auth, user_agent = excluded.user_agent`;
  return Response.json({ ok: true });
});

/** Stop alerts on this browser/phone. Allowed without being logged in (used right before logout). */
export const DELETE = handler(async (req) => {
  await ensureSchema();
  const { endpoint } = await req.json().catch(() => ({}));
  if (endpoint) await sql`delete from push_subscriptions where endpoint = ${String(endpoint)}`;
  return Response.json({ ok: true });
});
