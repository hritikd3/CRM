import { sql, ensureSchema } from "@/lib/db";
import { requireUser, handler } from "@/lib/auth";
import { loadLeadFor } from "@/lib/leadAccess";

/** Logs a call / WhatsApp attempt. Body: { channel: "phone" | "whatsapp" } */
export const POST = handler(async (req, ctx) => {
  const user = await requireUser();
  await ensureSchema();
  const { id } = await ctx.params;
  const lead = await loadLeadFor(user, id);
  const body = await req.json().catch(() => ({}));
  const channel = body.channel === "whatsapp" ? "whatsapp" : "phone";
  await sql`
    with u as (
      update leads set call_count = call_count + ${channel === "phone" ? 1 : 0},
        last_activity_at = now(), updated_at = now() where id = ${lead.id} returning id
    )
    insert into activities (lead_id, user_id, type, data)
    select id, ${user.id}, 'call', ${sql.json({ channel })} from u`;
  return Response.json({ ok: true });
});
