"use client";
import { useEffect, useState } from "react";
import Icon from "./icons";
import { BusyButton, Skeleton } from "./Feedback";
import { api, toast } from "@/lib/client";
import { WEEKDAYS, MEETING_VARS, meetingMessage } from "@/lib/meetingShared";

const LENGTHS = [15, 20, 30, 45, 60];
const GAPS = [0, 5, 10, 15, 30];

/** Settings → Expert calls (admin): connect the expert's Google account, hours, and the WhatsApp message. */
export default function MeetingSettings({ me }) {
  const [data, setData] = useState(null);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);

  async function load() {
    const d = await api("/api/meetings/settings", { silent: true });
    setData(d);
    setForm(d.config);
  }
  useEffect(() => {
    load().catch((e) => toast(e.message, "error"));
    const q = new URLSearchParams(window.location.search).get("google");
    if (q) {
      toast(q === "ok" ? "Google connected. Every booking now gets its own Meet link" : q, q === "ok" ? "success" : "error");
      window.history.replaceState(null, "", "/settings#meetings");
    }
  }, []);

  if (!form) return <div id="meetings" className="card p-5 space-y-3"><Skeleton className="h-5 w-40" /><Skeleton className="h-24 w-full" /></div>;
  const g = data.google;
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const toggleDay = (d) => set("days", form.days.includes(d) ? form.days.filter((x) => x !== d) : [...form.days, d].sort());
  const preview = meetingMessage({
    template: form.template,
    meeting: { client_name: "Ronak Patel", starts_at: "2026-12-12T09:30:00Z", ends_at: new Date(Date.parse("2026-12-12T09:30:00Z") + form.slot_minutes * 60000).toISOString(), meet_url: "https://meet.google.com/abc-defg-hij" },
    user: me, expert: form.expert_name, tz: "Asia/Kolkata",
  });

  async function save() {
    setSaving(true);
    try { const r = await api("/api/meetings/settings", { method: "PUT", body: form }); setForm(r.config); toast("Expert call settings saved"); }
    catch (e) { toast(e.message, "error"); }
    setSaving(false);
  }
  async function disconnect() {
    if (!confirm("Disconnect the expert's Google account? New bookings won't get Meet links until you connect again.")) return;
    setDisconnecting(true);
    try { await api("/api/google", { method: "DELETE" }); await load(); toast("Google disconnected"); }
    catch (e) { toast(e.message, "error"); }
    setDisconnecting(false);
  }

  return (
    <section id="meetings" className="space-y-4 scroll-mt-20">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">Expert calls</h2>
        <p className="text-sm text-zinc-500 mt-0.5">Reps book the expert&apos;s free slots from the Meetings page. A slot can only be booked once.</p>
      </div>

      {/* Meeting link */}
      <div className="card p-5 space-y-3">
        <div>
          <label className="label" htmlFor="ms-link">Meeting link for every call</label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input id="ms-link" className="input flex-1" value={form.fixed_link || ""} onChange={(e) => set("fixed_link", e.target.value)} placeholder="https://meet.google.com/abc-defg-hij" />
            <BusyButton busy={saving} busyLabel="Saving…" onClick={save}>Save link</BusyButton>
          </div>
          <p className="text-xs text-zinc-500 mt-1.5">
            {form.fixed_link
              ? "Every booking gets this link, and reps send it to clients on WhatsApp. Clear it to create a new link for each call through Google instead."
              : "Empty: each call gets its own new Meet link (needs the Google connection below)."}
          </p>
        </div>
        {form.fixed_link && (
          <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900">
            So clients can join without waiting: open this meeting in Google Meet as its owner, tap <b>Host controls</b> (the shield icon) → <b>Meeting access</b> → <b>Open</b>. You only do this once.
          </div>
        )}
      </div>

      {/* Google connection */}
      <div className={`card p-5 ${form.fixed_link ? "opacity-60" : ""}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className={`size-10 rounded-xl grid place-items-center shrink-0 ${g.connected && !g.error ? "bg-emerald-50 text-emerald-600" : "bg-zinc-100 text-zinc-500"}`}><Icon name="video" className="size-5" /></div>
            <div className="min-w-0">
              <div className="text-sm font-medium">Expert&apos;s Google account {form.fixed_link && <span className="text-zinc-400 font-normal">(not needed while a fixed link is set)</span>}</div>
              <div className="text-xs text-zinc-500 truncate">
                {!g.configured ? "Needs GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in the server settings (see README)."
                  : g.connected ? (g.error ? <span className="text-rose-600">{g.error}</span> : <>Connected as <b className="font-medium text-zinc-700">{g.email || "Google account"}</b>. Each booking gets its own open Meet link and lands on this calendar.</>)
                  : "Connect the expert's Google account so every booking gets its own Meet link."}
              </div>
            </div>
          </div>
          {g.configured && (
            <div className="flex gap-2">
              {g.connected && <BusyButton busy={disconnecting} className="btn-ghost text-zinc-500" onClick={disconnect}>Disconnect</BusyButton>}
              <a href="/api/google/connect" className={g.connected && !g.error ? "btn-outline" : "btn-primary"}>{g.connected ? "Reconnect" : "Connect Google"}</a>
            </div>
          )}
        </div>
      </div>

      {/* Hours + message */}
      <div className="card p-5 space-y-5">
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="label" htmlFor="ms-expert">Expert&apos;s name (used in the message)</label>
            <input id="ms-expert" className="input" value={form.expert_name} onChange={(e) => set("expert_name", e.target.value)} />
          </div>
          <div>
            <span className="label">Working days</span>
            <div className="flex flex-wrap gap-1.5">
              {[1, 2, 3, 4, 5, 6, 0].map((d) => (
                <button key={d} type="button" onClick={() => toggleDay(d)}
                  className={`chip py-1 cursor-pointer ${form.days.includes(d) ? "bg-brand-600 text-white ring-brand-600" : "bg-white text-zinc-600 ring-zinc-200 hover:bg-zinc-50"}`}>{WEEKDAYS[d]}</button>
              ))}
            </div>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div><label className="label" htmlFor="ms-start">From</label><input id="ms-start" type="time" className="input" value={form.start} onChange={(e) => set("start", e.target.value)} /></div>
          <div><label className="label" htmlFor="ms-end">To</label><input id="ms-end" type="time" className="input" value={form.end} onChange={(e) => set("end", e.target.value)} /></div>
          <div>
            <label className="label" htmlFor="ms-len">Call length</label>
            <select id="ms-len" className="input" value={form.slot_minutes} onChange={(e) => set("slot_minutes", Number(e.target.value))}>
              {LENGTHS.map((n) => <option key={n} value={n}>{n} minutes</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="ms-gap">Break between calls</label>
            <select id="ms-gap" className="input" value={form.gap_minutes} onChange={(e) => set("gap_minutes", Number(e.target.value))}>
              {GAPS.map((n) => <option key={n} value={n}>{n ? `${n} minutes` : "No break"}</option>)}
            </select>
          </div>
        </div>
        <p className="text-xs text-zinc-500 -mt-2">
          Lunch or other meetings? Block that time in the expert&apos;s Google Calendar and those slots show as &quot;Expert busy&quot;.
          On a free Gmail account, Meet calls with 3 or more people end after 60 minutes.
        </p>

        <div className="grid md:grid-cols-2 gap-4">
          <div>
            <label className="label" htmlFor="ms-tpl">WhatsApp message sent to the client</label>
            <textarea id="ms-tpl" rows={11} className="input font-[inherit] leading-relaxed" value={form.template} onChange={(e) => set("template", e.target.value)} />
            <div className="mt-1.5 flex flex-wrap gap-1">
              {MEETING_VARS.map((v) => (
                <button key={v.key} type="button" title={v.label} onClick={() => set("template", `${form.template}{${v.key}}`)}
                  className="chip bg-zinc-50 text-zinc-600 ring-zinc-200 hover:bg-zinc-100 cursor-pointer font-mono text-[11px]">{`{${v.key}}`}</button>
              ))}
              <button type="button" className="text-xs text-zinc-500 hover:underline ml-1" onClick={() => set("template", data.default_template)}>Reset</button>
            </div>
          </div>
          <div>
            <span className="label">Preview</span>
            <div className="rounded-xl bg-[#e7ddd3] p-3 h-[calc(100%-1.5rem)] min-h-40">
              <div className="ml-auto max-w-[92%] rounded-lg rounded-tr-none bg-[#d9fdd3] px-3 py-2 text-[13px] leading-relaxed text-zinc-900 whitespace-pre-wrap shadow-sm">{preview}</div>
            </div>
          </div>
        </div>

        <BusyButton busy={saving} busyLabel="Saving…" onClick={save}>Save expert call settings</BusyButton>
      </div>
    </section>
  );
}
