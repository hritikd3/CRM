import { ensureSchema } from "@/lib/db";
import { requireUser, handler } from "@/lib/auth";
import { disconnect } from "@/lib/google";

/** Admin: disconnect the expert's Google account. */
export const DELETE = handler(async () => {
  await requireUser({ admin: true });
  await ensureSchema();
  await disconnect();
  return Response.json({ ok: true });
});
