import { ensureSchema } from "@/lib/db";
import { requireUser, handler } from "@/lib/auth";
import { sendToUsers } from "@/lib/push";

/** Send a test alert to all of the logged-in user's devices. */
export const POST = handler(async () => {
  const user = await requireUser();
  await ensureSchema();
  const r = await sendToUsers([user.id], {
    title: "✅ Lead alerts are on",
    body: `Hi ${user.name.split(" ")[0]}! You'll get a buzz like this when a new lead is assigned to you.`,
    url: "/leads",
    tag: "test",
  });
  return Response.json(r);
});
