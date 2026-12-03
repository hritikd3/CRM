import { ensureSchema } from "@/lib/db";
import { requireUser, handler } from "@/lib/auth";
import { getVapidKeys } from "@/lib/push";

/** Public key the browser needs to subscribe to push notifications. */
export const GET = handler(async () => {
  await requireUser();
  await ensureSchema();
  const { publicKey } = await getVapidKeys();
  return Response.json({ publicKey });
});
