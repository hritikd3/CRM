import { ensureSchema, getSetting } from "@/lib/db";
import { requireUser, handler } from "@/lib/auth";

export const GET = handler(async () => {
  await requireUser({ admin: true });
  await ensureSchema();
  return Response.json({
    last_sync: await getSetting("last_sync"),
    cron_enabled: Boolean(process.env.CRON_SECRET),
  });
});
