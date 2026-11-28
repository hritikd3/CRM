"use client";
import { useEffect, useRef, useState } from "react";
import Icon from "./icons";
import { BusyButton, Skeleton } from "./Feedback";
import { api, toast } from "@/lib/client";
import { DEFAULT_TEMPLATES, TEMPLATE_VARS, fillTemplate } from "@/lib/whatsapp";
import { clearTemplateCache } from "./WhatsAppPicker";

const SAMPLE_LEAD = { full_name: "ronak patel" };

/** Settings card: company name + editable WhatsApp messages with live preview. */
export default function WhatsAppTemplates({ me }) {
  const [saved, setSaved] = useState(null);
  const [company, setCompany] = useState("");
  const [items, setItems] = useState([]);
  const [busy, setBusy] = useState(false);
  const refs = useRef({});
  const lastFocus = useRef(null);

  useEffect(() => {
    api("/api/templates").then((d) => {
      setSaved(d); setCompany(d.company); setItems(d.templates.map((t) => ({ ...t })));
    }).catch((e) => toast(e.message, "error"));
  }, []);

  if (!saved) return <div id="whatsapp" className="card p-5 space-y-3"><Skeleton className="h-4 w-48" /><Skeleton className="h-24 w-full" /></div>;

  const dirty = company !== saved.company || JSON.stringify(items) !== JSON.stringify(saved.templates);
  const update = (i, patch) => setItems((list) => list.map((t, j) => (j === i ? { ...t, ...patch } : t)));
  const sampleUser = { name: me?.name || "Rahul", phone: me?.phone || "+91 98765 43210" };

  function insertVar(key) {
    const i = lastFocus.current ?? 0;
    const el = refs.current[i];
    const tag = `{${key}}`;
    if (!el) return;
    const { selectionStart: s = el.value.length, selectionEnd: e = el.value.length } = el;
    const next = el.value.slice(0, s) + tag + el.value.slice(e);
    update(i, { body: next });
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(s + tag.length, s + tag.length); });
  }

  async function save() {
    setBusy(true);
    try {
      await api("/api/templates", { method: "PUT", body: { company, templates: items } });
      clearTemplateCache();
      setSaved({ company, templates: items.map((t) => ({ ...t })) });
      toast("WhatsApp messages saved");
    } catch (e) { toast(e.message, "error"); }
    setBusy(false);
  }

  return (
    <section id="whatsapp" className="card p-5 space-y-5 scroll-mt-6">
      <div>
        <h2 className="font-semibold flex items-center gap-2"><span className="size-6 rounded-md bg-emerald-600 text-white grid place-items-center"><Icon name="chat" className="size-3.5" /></span> WhatsApp messages</h2>
        <p className="text-sm text-zinc-500 mt-1">
          When a rep taps <b>WhatsApp</b> on a lead, they pick one of these and WhatsApp opens with the message already typed, using the lead's name.
          They can still edit it before sending.
        </p>
      </div>

      <div className="max-w-sm">
        <label className="label">Your company name (used as {"{company}"})</label>
        <input className="input" placeholder="e.g. Growth Winners Solution" value={company} onChange={(e) => setCompany(e.target.value)} />
      </div>

      <div className="rounded-lg bg-zinc-50 px-3 py-2.5">
        <div className="text-xs text-zinc-500 mb-1.5">Click to insert into the message you're editing:</div>
        <div className="flex flex-wrap gap-1.5">
          {TEMPLATE_VARS.map((v) => (
            <button key={v.key} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => insertVar(v.key)}
              className="rounded-md bg-white ring-1 ring-zinc-200 px-2 py-1 text-xs hover:ring-emerald-400" title={v.label}>
              <code className="text-emerald-700">{`{${v.key}}`}</code> <span className="text-zinc-500">{v.label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-3">
        {items.map((t, i) => (
          <div key={t.id} className="rounded-xl border border-zinc-200 p-3.5 grid lg:grid-cols-2 gap-3">
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <input className="input py-1.5 font-medium" value={t.name} placeholder="Message name, e.g. First message"
                  onChange={(e) => update(i, { name: e.target.value })} />
                <button className="btn-ghost px-2 text-zinc-400 hover:text-zinc-700" title="Move up" disabled={i === 0}
                  onClick={() => setItems((l) => { const n = [...l]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; return n; })}>↑</button>
                <button className="btn-ghost px-2 text-zinc-400 hover:text-rose-600" title="Delete"
                  onClick={() => { if (confirm(`Delete "${t.name}"?`)) setItems((l) => l.filter((_, j) => j !== i)); }}><Icon name="x" /></button>
              </div>
              <textarea ref={(el) => (refs.current[i] = el)} onFocus={() => (lastFocus.current = i)}
                className="input min-h-[130px] resize-y font-[inherit] leading-relaxed" value={t.body}
                onChange={(e) => update(i, { body: e.target.value })} />
            </div>
            <div>
              <div className="label">Preview (for a lead named “Ronak Patel”)</div>
              <div className="rounded-lg bg-[#e7ffdb] border border-emerald-100 px-3 py-2 text-sm text-zinc-800 whitespace-pre-line shadow-sm min-h-[60px]">
                {fillTemplate(t.body, { lead: SAMPLE_LEAD, user: sampleUser, company: company || "our team" }) || <span className="text-zinc-400">Empty</span>}
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button className="btn-outline" disabled={items.length >= 15}
          onClick={() => setItems((l) => [...l, { id: `t${Date.now()}`, name: "New message", body: "Hi {first_name}, " }])}>+ Add message</button>
        <button className="btn-ghost text-zinc-500" onClick={() => { if (confirm("Replace your messages with the 4 starter messages?")) setItems(DEFAULT_TEMPLATES.map((t) => ({ ...t }))); }}>
          Reset to starter messages
        </button>
        <div className="ml-auto flex gap-2">
          {dirty && <button className="btn-ghost" onClick={() => { setCompany(saved.company); setItems(saved.templates.map((t) => ({ ...t }))); }}>Discard</button>}
          <BusyButton className="btn-primary" disabled={!dirty} busy={busy} busyLabel="Saving…" onClick={save}>Save messages</BusyButton>
        </div>
      </div>
    </section>
  );
}
