import { requireUser, handler } from "@/lib/auth";
import { cancel } from "@/lib/meetings";

/** Cancel a booking (the rep who booked it, their manager, or an admin). */
export const DELETE = handler(async (req, ctx) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  return Response.json(await cancel(user, id));
});
