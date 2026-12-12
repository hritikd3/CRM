import { requireUser, handler } from "@/lib/auth";
import { dayView, book } from "@/lib/meetings";

/** Slots for a day (?date=YYYY-MM-DD) + my upcoming expert calls. */
export const GET = handler(async (req) => {
  const user = await requireUser();
  const day = new URL(req.url).searchParams.get("date");
  return Response.json(await dayView(user, day));
});

/** Book a slot: { start, client_name, client_phone, lead_id?, note? } -> the booking with its Meet link. */
export const POST = handler(async (req) => {
  const user = await requireUser();
  const body = await req.json().catch(() => ({}));
  return Response.json({ meeting: await book(user, body) });
});
