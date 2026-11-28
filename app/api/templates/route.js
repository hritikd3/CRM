import { ensureSchema, getSetting, setSetting } from "@/lib/db";
import { requireUser, handler, HttpError } from "@/lib/auth";
import { DEFAULT_TEMPLATES } from "@/lib/whatsapp";

/** Everyone: the WhatsApp templates + company name (needed to fill messages). */
export const GET = handler(async () => {
  await requireUser();
  await ensureSchema();
  const [templates, company] = await Promise.all([getSetting("wa_templates"), getSetting("company_name", "")]);
  return Response.json({ templates: templates?.length ? templates : DEFAULT_TEMPLATES, company: company || "" });
});

/** Admin: save templates and/or company name. */
export const PUT = handler(async (req) => {
  await requireUser({ admin: true });
  await ensureSchema();
  const body = await req.json().catch(() => ({}));
  if (body.company !== undefined) await setSetting("company_name", String(body.company).trim().slice(0, 80));
  if (body.templates !== undefined) {
    if (!Array.isArray(body.templates)) throw new HttpError(400, "Bad templates");
    if (body.templates.length > 15) throw new HttpError(400, "Keep it to 15 messages or fewer");
    const templates = body.templates.map((t, i) => {
      const name = String(t.name || "").trim().slice(0, 40);
      const text = String(t.body || "").trim().slice(0, 1500);
      if (!name) throw new HttpError(400, `Message ${i + 1} needs a name`);
      if (!text) throw new HttpError(400, `"${name}" has no text`);
      return { id: String(t.id || `t${Date.now()}${i}`).slice(0, 40), name, body: text };
    });
    await setSetting("wa_templates", templates);
  }
  return Response.json({ ok: true });
});
