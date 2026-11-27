import { requireUser, handler } from "@/lib/auth";
import { runSync, maybeSync } from "@/lib/sync";

export const maxDuration = 60;

/** POST {force:true} (admin) = sync now. POST {} (any active user) = sync if last one is >60s old. */
export const POST = handler(async (req) => {
  const body = await req.json().catch(() => ({}));
  if (body.force) {
    const admin = await requireUser({ admin: true });
    const sheetId = Number(body.sheetId) || null;
    return Response.json(await runSync({ actorId: admin.id, sheetId }));
  }
  await requireUser();
  return Response.json(await maybeSync(60_000));
});

/** Scheduled sync (Vercel Cron / any uptime pinger): send header Authorization: Bearer <CRON_SECRET> or ?key=<CRON_SECRET> */
export async function GET(req) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization");
  const key = new URL(req.url).searchParams.get("key");
  if (!secret || (auth !== `Bearer ${secret}` && key !== secret))
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  return Response.json(await runSync());
}
