import { requireUser, handler } from "@/lib/auth";
import { retryLink } from "@/lib/meetings";

/** Try creating the Meet link again (e.g. Google was connected after booking). */
export const POST = handler(async (req, ctx) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  return Response.json({ meeting: await retryLink(user, id) });
});
