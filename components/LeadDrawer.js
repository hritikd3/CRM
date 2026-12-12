"use client";
import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import Icon from "./icons";
import StatusBadge from "./StatusBadge";
import { BusyButton, Skeleton, Spinner } from "./Feedback";
import WhatsAppPicker from "./WhatsAppPicker";
import { markCallStart } from "./ActivityTracker";
import { api, toast, fmtDate, fmtFollowUp, fmtPhone, timeAgo, toLocalInput, phoneDigits } from "@/lib/client";
import { STATUSES, SYSTEM_COLUMNS, SHEET_NOTE_COLUMNS, prettyLabel, prettyValue, parseLink, statusMeta } from "@/lib/constants";

const QUICK_NOTES = ["Didn't pick up", "Switched off", "Call back later", "Sent details on WhatsApp", "Asked for pricing", "Meeting fixed"];

function quickDate(kind) {
  const d = new Date();
  if (kind === "2h") d.setHours(d.getHours() + 2);
  if (kind === "eve") d.setHours(18, 0, 0, 0);
  if (kind === "tom") { d.setDate(d.getDate() + 1); d.setHours(11, 0, 0, 0); }
  if (kind === "3d") { d.setDate(d.getDate() + 3); d.setHours(11, 0, 0, 0); }
  if (kind === "week") { d.setDate(d.getDate() + 7); d.setHours(11, 0, 0, 0); }
  return toLocalInput(d);
}

export default function LeadDrawer({ leadId, user, team, onClose, onChanged }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const [status, setStatus] = useState("new");
  const [followUp, setFollowUp] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [reassigning, setReassigning] = useState(false);
  const [waOpen, setWaOpen] = useState(false);
  const [tab, setTab] = useState("details");
  const admin = user.role === "admin";
  const canReassign = admin || user.role === "manager";
  const assignable = admin ? team : team.filter((t) => t.id === user.id || t.manager_id === user.id);

  const load = useCallback(async () => {
    try {
      const d = await api(`/api/leads/${leadId}`);
      setData(d);
      setStatus(d.lead.status);
      setFollowUp(toLocalInput(d.lead.follow_up_at));
    } catch (e) { setErr(e.message); }
  }, [leadId]);

  useEffect(() => { setData(null); setErr(""); setNote(""); setWaOpen(false); load(); }, [load]);
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);


  async function save() {
    setSaving(true);
    try {
      await api(`/api/leads/${leadId}`, {
        method: "PATCH",
        body: { status, note, follow_up_at: followUp ? new Date(followUp).toISOString() : null },
      });
      setNote("");
      await load();
      onChanged?.();
      toast("Update saved");
    } catch (e) { toast(e.message, "error"); }
    setSaving(false);
  }

  async function logCall(channel, template) {
    markCallStart();
    api(`/api/leads/${leadId}/call`, { method: "POST", body: { channel, template }, silent: true }).then(() => { load(); onChanged?.(); }).catch(() => {});
  }

  async function reassign(to) {
    setReassigning(true);
    try {
      await api(`/api/leads/${leadId}`, { method: "PATCH", body: { assigned_to: to || null } });
      await load(); onChanged?.();
      toast(to ? `Assigned to ${team.find((t) => String(t.id) === String(to))?.name || "member"}` : "Lead unassigned");
    } catch (e) { toast(e.message, "error"); }
    setReassigning(false);
  }

  const lead = data?.lead;
  const raw = lead?.raw || {};
  const order = data?.columns || [];
  const pos = (k) => { const i = order.indexOf(k); return i < 0 ? 999 : i; };
  const answers = Object.entries(raw).sort((x, y) => pos(x[0]) - pos(y[0])).filter(([k, v]) => !SYSTEM_COLUMNS.has(k) && !SHEET_NOTE_COLUMNS.includes(k) && String(v ?? "").trim());
  const sheetNotes = SHEET_NOTE_COLUMNS.map((k) => [k, raw[k]]).filter(([, v]) => String(v ?? "").trim());
  const digits = phoneDigits(lead?.phone);
  const dirty = lead && (status !== lead.status || note.trim() || followUp !== toLocalInput(lead.follow_up_at));

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-zinc-900/30 backdrop-blur-[1px]" onClick={onClose} />
      <div className="relative w-full sm:max-w-xl h-full bg-[#fafafa] shadow-2xl flex flex-col animate-[slide_.18s_ease-out]">
        <style>{`@keyframes slide{from{transform:translateX(24px);opacity:.6}to{transform:none;opacity:1}}`}</style>

        {/* Header */}
        <div className="bg-white border-b border-zinc-200 px-5 pt-4 pb-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              {lead ? (
                <>
                  <h2 className="text-lg font-semibold tracking-tight truncate">{lead.full_name || "Unnamed lead"}</h2>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                    <StatusBadge status={lead.status} />
                    {lead.platform && <PlatformTag p={lead.platform} />}
                    <span>Received {fmtDate(lead.lead_created_at, true)}</span>
                  </div>
                </>
              ) : <div className="space-y-2"><Skeleton className="h-5 w-44" /><Skeleton className="h-4 w-60" /></div>}
            </div>
            <button onClick={onClose} className="btn-ghost p-2 -mr-2" aria-label="Close"><Icon name="x" className="size-5" /></button>
          </div>

          {lead && (
            <div className="mt-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[17px] font-semibold tabular-nums tracking-tight">{fmtPhone(lead.phone) || "No phone"}</span>
                <span className="text-xs text-zinc-500">{lead.call_count} call{lead.call_count === 1 ? "" : "s"} logged</span>
              </div>
              {digits && (
                <div className="grid grid-cols-[1fr_1fr_auto] gap-2">
                  <a href={`tel:+${digits}`} onClick={() => logCall("phone")} className="btn-primary"><Icon name="phone" /> Call</a>
                  <button onClick={() => setWaOpen((o) => !o)} aria-expanded={waOpen}
                    className={`btn text-white ${waOpen ? "bg-emerald-700" : "bg-emerald-600 hover:bg-emerald-700"}`}><Icon name="chat" /> WhatsApp</button>
                  <button className="btn-outline px-3" title="Copy number"
                    onClick={() => { navigator.clipboard?.writeText(lead.phone); toast("Number copied"); }}><Icon name="copy" /></button>
                </div>
              )}
              {digits && (
                <Link href={`/meetings?lead=${lead.id}`} className="btn-outline w-full text-brand-700 border-brand-200 hover:bg-brand-50">
                  <Icon name="calendar" /> Book expert call
                </Link>
              )}
              {digits && waOpen && (
                <WhatsAppPicker lead={lead} user={user} onClose={() => setWaOpen(false)}
                  onSent={(t) => { logCall("whatsapp", t); toast(t ? `WhatsApp opened with "${t}"` : "WhatsApp chat opened"); }} />
              )}
            </div>
          )}
          {lead && canReassign && (
            <div className="mt-3 flex items-center gap-2 text-sm">
              <span className="text-zinc-500">Assigned to</span>
              <select className="input w-auto py-1" value={lead.assigned_to || ""} disabled={reassigning} onChange={(e) => reassign(e.target.value)}>
                {admin && <option value="">Unassigned</option>}
                {assignable.map((t) => <option key={t.id} value={t.id}>{t.id === user.id ? `${t.name} (me)` : t.name}</option>)}
              </select>
              {reassigning && <Spinner className="size-4 text-brand-600" />}
            </div>
          )}
        </div>

        {err && <p className="m-5 text-sm text-rose-600">{err}</p>}
        {!lead && !err && <DrawerSkeleton />}

        {lead && (
          <div className="flex-1 overflow-y-auto">
            {/* Update box */}
            <div className="p-5 pb-3">
              <div className="card p-4 space-y-3">
                <div>
                  <label className="label">Status</label>
                  <div className="flex flex-wrap gap-1.5">
                    {STATUSES.map((s) => (
                      <button key={s.key} type="button" onClick={() => setStatus(s.key)}
                        className={`chip py-1 cursor-pointer transition ${status === s.key ? s.color + " ring-2" : "bg-white text-zinc-600 ring-zinc-200 hover:bg-zinc-50"}`}>
                        <span className={`size-1.5 rounded-full ${s.dot}`} /> {s.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="label">Next follow-up</label>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <input type="datetime-local" className="input w-auto py-1.5" value={followUp} onChange={(e) => setFollowUp(e.target.value)} />
                    {[["2h", "In 2 hrs"], ["eve", "This evening"], ["tom", "Tomorrow"], ["3d", "3 days"], ["week", "Next week"]].map(([k, l]) => (
                      <button key={k} type="button" className="chip py-1 bg-white text-zinc-600 ring-zinc-200 hover:bg-zinc-50 cursor-pointer" onClick={() => setFollowUp(quickDate(k))}>{l}</button>
                    ))}
                    {followUp && <button type="button" className="text-xs text-zinc-400 hover:text-rose-600 px-1" onClick={() => setFollowUp("")}>Clear</button>}
                  </div>
                </div>
                <div>
                  <label className="label">Remark</label>
                  <textarea className="input min-h-[76px] resize-y" placeholder="What did they say?" value={note} onChange={(e) => setNote(e.target.value)} />
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {QUICK_NOTES.map((q) => (
                      <button key={q} type="button" className="text-xs rounded-md bg-zinc-100 px-2 py-1 text-zinc-600 hover:bg-zinc-200"
                        onClick={() => setNote((n) => (n ? `${n.trim()}. ${q}` : q))}>{q}</button>
                    ))}
                  </div>
                </div>
                <BusyButton className="btn-primary w-full" disabled={!dirty} busy={saving} busyLabel="Saving…" onClick={save}>Save update</BusyButton>
              </div>
            </div>

            {/* Tabs */}
            <div className="px-5 flex gap-4 border-b border-zinc-200 text-sm">
              {[["details", "Lead details"], ["history", `History (${data.activities.length})`]].map(([k, l]) => (
                <button key={k} onClick={() => setTab(k)}
                  className={`pb-2 -mb-px border-b-2 font-medium ${tab === k ? "border-brand-600 text-brand-700" : "border-transparent text-zinc-500 hover:text-zinc-800"}`}>{l}</button>
              ))}
            </div>

            <div className="p-5 space-y-4">
              {tab === "details" ? (
                <>
                  {answers.length > 0 && (
                    <Section title="Form answers">
                      {answers.map(([k, v]) => <Row key={k} label={prettyLabel(k)} value={v} />)}
                    </Section>
                  )}
                  {sheetNotes.length > 0 && (
                    <Section title="Earlier notes from sheet">
                      {sheetNotes.map(([k, v]) => <Row key={k} label={k} value={v} plain />)}
                    </Section>
                  )}
                  <Section title="Ad & source">
                    <Row label="Sheet" value={lead.sheet_id ? lead.sheet_name : "Removed sheet"} plain />
                    <Row label="Campaign" value={lead.campaign_name} plain />
                    <Row label="Ad set" value={lead.adset_name} plain />
                    <Row label="Ad" value={lead.ad_name} plain />
                    <Row label="Form" value={lead.form_name} plain />
                    <Row label="Platform" value={lead.platform === "ig" ? "Instagram" : lead.platform === "fb" ? "Facebook" : lead.platform} plain />
                    <Row label="Organic" value={raw.is_organic} plain />
                    <Row label="Email" value={lead.email} plain />
                    <Row label="Meta lead ID" value={lead.meta_id} plain mono />
                  </Section>
                </>
              ) : (
                <Timeline items={data.activities} team={team} />
              )}
            </div>
          </div>
        )}

      </div>
    </div>
  );
}

function DrawerSkeleton() {
  return (
    <div className="p-5 space-y-4">
      <div className="grid grid-cols-[1fr_1fr_auto] gap-2"><Skeleton className="h-10" /><Skeleton className="h-10" /><Skeleton className="h-10 w-12" /></div>
      <div className="card p-4 space-y-3">
        <Skeleton className="h-3 w-16" />
        <div className="flex flex-wrap gap-1.5">{Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-7 w-24 rounded-full" />)}</div>
        <Skeleton className="h-9 w-full" /><Skeleton className="h-20 w-full" /><Skeleton className="h-10 w-full" />
      </div>
      <div className="card p-4 space-y-3">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-4 w-full" />)}</div>
    </div>
  );
}

function Section({ title, children }) {
  return (
    <div>
      <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400 mb-2">{title}</h3>
      <div className="card divide-y divide-zinc-100">{children}</div>
    </div>
  );
}

function Row({ label, value, plain, mono }) {
  const s = String(value ?? "").trim();
  if (!s) return null;
  const link = parseLink(s);
  return (
    <div className="px-4 py-2.5 grid grid-cols-1 sm:grid-cols-[minmax(0,180px)_1fr] gap-0.5 sm:gap-4 text-sm">
      <div className="text-zinc-500">{label}</div>
      <div className={`text-zinc-900 break-words ${mono ? "font-mono text-xs" : ""}`}>
        {link ? <a href={link.href} target="_blank" rel="noreferrer noopener" className="text-brand-600 hover:underline">{link.text}</a>
          : plain ? s : <span className="first-letter:uppercase inline-block">{prettyValue(s)}</span>}
      </div>
    </div>
  );
}

function Timeline({ items, team }) {
  if (!items.length) return <p className="text-sm text-zinc-500 text-center py-8">No activity yet. Call the lead and save an update.</p>;
  const nameOf = (id) => (id == null ? "Unassigned" : team.find((t) => t.id === id)?.name || "someone");
  return (
    <ol className="relative border-l border-zinc-200 ml-2 space-y-5">
      {items.map((a) => (
        <li key={a.id} className="ml-5">
          <span className={`absolute -left-[5px] mt-1.5 size-2.5 rounded-full ring-4 ring-[#fafafa] ${a.type === "call" ? "bg-emerald-500" : a.type === "meeting" ? "bg-violet-500" : a.type === "assign" || a.type === "moved" ? "bg-zinc-400" : "bg-brand-500"}`} />
          <div className="text-xs text-zinc-500">
            <span className="font-medium text-zinc-700">{a.user_name || "System"}</span> · {timeAgo(a.created_at)} · {fmtDate(a.created_at, true)}
          </div>
          <div className="mt-1 text-sm text-zinc-800 space-y-1">
            {a.type === "call" && <div>{a.data?.channel === "whatsapp" ? (a.data?.template ? <>Sent WhatsApp: <b className="font-medium">{a.data.template}</b></> : "Opened WhatsApp chat") : "Called the lead"}</div>}
            {a.type === "meeting" && <div>{a.data?.action === "cancelled" ? "Cancelled the expert call for " : "Booked an expert call for "}<b className="font-medium">{fmtDate(a.data?.at, true)}</b></div>}
            {a.type === "moved" && <div>Moved from sheet <b>{a.data?.from || "?"}</b> to <b>{a.data?.to || "?"}</b></div>}
            {a.type === "assign" && <div>Assigned {a.data?.from ? `from ${nameOf(a.data.from)} ` : ""}to <b>{nameOf(a.data?.to)}</b></div>}
            {a.type === "update" && (
              <>
                {a.data?.status_to && (
                  <div className="flex items-center gap-1.5 text-xs">
                    <span className="text-zinc-500">{statusMeta(a.data.status_from).label}</span> → <StatusBadge status={a.data.status_to} />
                  </div>
                )}
                {"follow_up_at" in (a.data || {}) && (
                  <div className="text-xs text-zinc-500 flex items-center gap-1"><Icon name="clock" className="size-3.5" />
                    {a.data.follow_up_at ? `Follow-up set for ${fmtFollowUp(a.data.follow_up_at)}` : "Follow-up cleared"}</div>
                )}
                {a.note && <div className="rounded-lg bg-white border border-zinc-200 px-3 py-2 whitespace-pre-wrap">{a.note}</div>}
              </>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}

export function PlatformTag({ p }) {
  if (!p) return null;
  const ig = p === "ig";
  return (
    <span className={`inline-flex items-center rounded px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide ${ig ? "bg-pink-50 text-pink-700" : "bg-blue-50 text-blue-700"}`}>
      {ig ? "Instagram" : p === "fb" ? "Facebook" : p}
    </span>
  );
}
