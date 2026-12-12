"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Icon from "./icons";
import { BusyButton, Skeleton, Spinner } from "./Feedback";
import { useTemplates } from "./WhatsAppPicker";
import { api, toast, fmtPhone } from "@/lib/client";
import { waLink } from "@/lib/whatsapp";
import { fmtDay, fmtTime, dayKey, addDays, meetingMessage } from "@/lib/meetingShared";

export default function MeetingsView({ user, leadId }) {
  const [data, setData] = useState(null);
  const [day, setDay] = useState(null);
  const [picked, setPicked] = useState(null); // slot start ISO
  const [justBooked, setJustBooked] = useState(null);
  const [lead, setLead] = useState(null);
  const tpl = useTemplates();
  const formRef = useRef(null);

  const load = useCallback(async (d, silent = false) => {
    try {
      const r = await api(`/api/meetings${d ? `?date=${d}` : ""}`, { silent });
      setData(r);
      setDay(r.day);
      // the picked slot was taken meanwhile -> drop it
      setPicked((p) => (p && !r.slots.some((s) => s.start === p && s.state === "free") ? null : p));
    } catch (e) { if (!silent) toast(e.message, "error"); }
  }, []);

  useEffect(() => { load(null); }, [load]);

  // keep slots live so two reps don't pick the same time
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === "visible") load(day, true); }, 30000);
    return () => clearInterval(t);
  }, [day, load]);

  useEffect(() => {
    if (!leadId) return;
    api(`/api/leads/${leadId}`, { silent: true }).then((d) => setLead(d.lead)).catch(() => toast("Couldn't load that lead", "error"));
  }, [leadId]);

  function pickDay(d) { setPicked(null); setDay(d); load(d); }
  function pickSlot(s) {
    setPicked(s.start);
    setJustBooked(null);
    setTimeout(() => formRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 50);
  }

  const send = (m) => sendWhatsApp(m, { data, user, tpl });

  if (!data) return <PageSkeleton />;
  const tz = data.tz;
  const today = dayKey(new Date(), tz);
  const slot = data.slots.find((s) => s.start === picked);
  const freeCount = data.slots.filter((s) => s.state === "free").length;

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl md:text-2xl font-semibold tracking-tight">Expert calls</h1>
          <p className="text-sm text-zinc-500 mt-1">Book a time with <b className="font-medium text-zinc-700">{data.expert}</b>. {data.fixed_link ? "Every call uses the team's Google Meet room." : "Each call gets its own Google Meet link that anyone can join."}</p>
        </div>
        {lead && (
          <div className="chip bg-brand-50 text-brand-700 ring-brand-200 py-1">
            <Icon name="inbox" className="size-3.5" /> Booking for {lead.full_name || "lead"}
            <Link href="/meetings" className="ml-0.5 hover:text-brand-900" aria-label="Clear lead"><Icon name="x" className="size-3.5" /></Link>
          </div>
        )}
      </div>

      {!data.google && !data.fixed_link && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 flex gap-2.5">
          <Icon name="video" className="size-5 shrink-0 mt-px" />
          <div>
            Slots can be booked, but Meet links are off until the expert&apos;s Google account is connected.{" "}
            {user.role === "admin" ? <Link href="/settings#meetings" className="font-medium underline">Connect it in Settings</Link> : "Ask your admin to connect it."}
          </div>
        </div>
      )}

      {/* Days */}
      <div className="-mx-4 px-4 md:mx-0 md:px-0 overflow-x-auto scrollbar-none">
        <div className="flex gap-2 w-max">
          {data.days.map((d) => {
            const on = d === day;
            const label = d === today ? "Today" : d === addDays(today, 1) ? "Tomorrow" : fmtDay(`${d}T12:00:00Z`, "UTC").split(",")[0];
            return (
              <button key={d} onClick={() => pickDay(d)}
                className={`rounded-xl border px-3.5 py-2 text-left min-w-[78px] transition ${on ? "bg-brand-600 border-brand-600 text-white shadow-sm" : "bg-white border-zinc-200 hover:border-brand-300"}`}>
                <div className={`text-[11px] font-medium ${on ? "text-brand-100" : "text-zinc-500"}`}>{label}</div>
                <div className="text-sm font-semibold">{fmtDay(`${d}T12:00:00Z`, "UTC").split(", ")[1] || d}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Slots */}
      <div className="card p-4 md:p-5">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold">{fmtDay(`${day}T12:00:00Z`, "UTC")}</h2>
          <span className="text-xs text-zinc-500">{freeCount ? `${freeCount} free slot${freeCount === 1 ? "" : "s"} · ${data.slot_minutes} min each` : "No free slots"}</span>
        </div>
        {data.slots.length === 0 ? (
          <p className="text-sm text-zinc-500 py-6 text-center">The expert doesn&apos;t take calls on this day.</p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
            {data.slots.map((s) => <SlotButton key={s.start} s={s} tz={tz} picked={picked === s.start} onPick={() => pickSlot(s)} />)}
          </div>
        )}
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-zinc-500">
          <Legend className="bg-white ring-1 ring-zinc-300" label="Free" />
          <Legend className="bg-brand-100 ring-1 ring-brand-300" label="Booked by you" />
          <Legend className="bg-zinc-200" label="Booked by someone else" />
          <Legend className="bg-[repeating-linear-gradient(45deg,#e4e4e7_0_3px,#fafafa_3px_6px)]" label="Expert busy" />
        </div>
      </div>

      {slot && (
        <div ref={formRef}>
          <BookForm key={slot.start} slot={slot} tz={tz} lead={lead} fixed={Boolean(data.fixed_link)} onCancel={() => setPicked(null)}
            onBooked={(m) => { setPicked(null); setJustBooked(m); load(day, true); }} />
        </div>
      )}

      {justBooked && <BookedCard m={justBooked} tz={tz} fixed={data.fixed_link} onSend={() => send(justBooked)} onClose={() => setJustBooked(null)} />}

      <Upcoming list={data.upcoming} tz={tz} user={user} onSend={send} onChanged={() => load(day, true)} />
    </div>
  );
}

function Legend({ className, label }) {
  return <span className="inline-flex items-center gap-1.5"><span className={`size-3 rounded ${className}`} />{label}</span>;
}

function SlotButton({ s, tz, picked, onPick }) {
  const time = fmtTime(s.start, tz);
  if (s.state === "free") {
    return (
      <button onClick={onPick}
        className={`rounded-lg border px-3 py-2.5 text-left transition ${picked ? "bg-brand-600 border-brand-600 text-white shadow-sm ring-4 ring-brand-100" : "bg-white border-zinc-300 hover:border-brand-500 hover:bg-brand-50"}`}>
        <div className="text-sm font-semibold tabular-nums">{time}</div>
        <div className={`text-[11px] ${picked ? "text-brand-100" : "text-emerald-600"}`}>{picked ? "Selected" : "Free"}</div>
      </button>
    );
  }
  const m = s.meeting;
  const cls = s.state === "booked"
    ? m?.mine ? "bg-brand-50 border-brand-200 text-brand-900" : "bg-zinc-100 border-zinc-200 text-zinc-500"
    : s.state === "busy" ? "border-zinc-200 text-zinc-400 bg-[repeating-linear-gradient(45deg,#f4f4f5_0_6px,#fafafa_6px_12px)]"
    : "bg-zinc-50 border-zinc-100 text-zinc-300";
  const sub = s.state === "booked" ? (m?.mine ? `You · ${m.client_name?.split(" ")[0] || ""}` : `Booked · ${m?.booked_by_name?.split(" ")[0]}`)
    : s.state === "busy" ? "Expert busy" : "Passed";
  return (
    <div className={`rounded-lg border px-3 py-2.5 cursor-not-allowed ${cls}`} title={s.state === "booked" && m?.full ? `${m.client_name} · booked by ${m.booked_by_name}` : undefined}>
      <div className={`text-sm font-semibold tabular-nums ${s.state === "booked" && !m?.mine ? "line-through decoration-zinc-400" : ""}`}>{time}</div>
      <div className="text-[11px] truncate">{sub}</div>
    </div>
  );
}

function BookForm({ slot, tz, lead, fixed, onCancel, onBooked }) {
  const [name, setName] = useState(lead?.full_name || "");
  const [phone, setPhone] = useState(lead?.phone || "");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function submit(e) {
    e.preventDefault();
    setErr(""); setBusy(true);
    try {
      const r = await api("/api/meetings", { method: "POST", body: { start: slot.start, client_name: name, client_phone: phone, note, lead_id: lead?.id } });
      onBooked(r.meeting);
      toast(r.meeting.meet_url && !fixed ? "Booked! Meet link is ready" : "Call booked");
    } catch (e) { setErr(e.message); }
    setBusy(false);
  }

  return (
    <form onSubmit={submit} className="card p-5 space-y-4 ring-2 ring-brand-100 border-brand-200 animate-[fadein_.15s_ease-out]">
      <style>{`@keyframes fadein{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:none}}`}</style>
      <div className="flex items-center gap-3">
        <div className="size-10 rounded-xl bg-brand-600 text-white grid place-items-center shrink-0"><Icon name="calendar" className="size-5" /></div>
        <div>
          <div className="font-semibold">{fmtTime(slot.start, tz)} – {fmtTime(slot.end, tz)}</div>
          <div className="text-xs text-zinc-500">{fmtDay(slot.start, tz)}</div>
        </div>
      </div>
      <div className="grid sm:grid-cols-2 gap-3">
        <div>
          <label className="label" htmlFor="m-name">Client name</label>
          <input id="m-name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Ronak Patel" required autoFocus={!lead} />
        </div>
        <div>
          <label className="label" htmlFor="m-phone">Client WhatsApp number</label>
          <input id="m-phone" className="input tabular-nums" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="98765 43210" required />
        </div>
      </div>
      <div>
        <label className="label" htmlFor="m-note">Note for the expert <span className="text-zinc-400 font-normal">(optional)</span></label>
        <input id="m-note" className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Dental clinic in Pune, wants local SEO" />
      </div>
      {err && <p className="text-sm text-rose-600">{err}</p>}
      <div className="flex flex-wrap gap-2">
        <BusyButton busy={busy} busyLabel="Booking…" type="submit"><Icon name="video" /> {fixed ? "Book this call" : <>Book &amp; create Meet link</>}</BusyButton>
        <button type="button" className="btn-ghost" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

function MeetLink({ m }) {
  if (!m.meet_url) return null;
  return (
    <div className="flex items-center gap-2 rounded-lg bg-zinc-50 border border-zinc-200 pl-3 pr-1 py-1">
      <Icon name="video" className="size-4 text-emerald-600 shrink-0" />
      <a href={m.meet_url} target="_blank" rel="noopener noreferrer" className="text-sm font-medium text-zinc-800 truncate hover:underline flex-1 min-w-0">{m.meet_url.replace(/^https:\/\//, "")}</a>
      <button className="btn-ghost px-2 py-1" title="Copy link" onClick={() => { navigator.clipboard?.writeText(m.meet_url); toast("Link copied"); }}><Icon name="copy" /></button>
    </div>
  );
}

function BookedCard({ m, tz, fixed, onSend, onClose }) {
  return (
    <div className="card p-5 border-emerald-200 ring-2 ring-emerald-100 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="size-10 rounded-full bg-emerald-100 text-emerald-700 grid place-items-center shrink-0"><Icon name="check" className="size-5" strokeWidth={2.2} /></div>
          <div>
            <div className="font-semibold">Booked for {m.client_name}</div>
            <div className="text-xs text-zinc-500">{fmtDay(m.starts_at, tz)} · {fmtTime(m.starts_at, tz)} – {fmtTime(m.ends_at, tz)}</div>
          </div>
        </div>
        <button onClick={onClose} className="btn-ghost p-1.5 -mr-1.5" aria-label="Close"><Icon name="x" /></button>
      </div>
      <MeetLink m={m} />
      {m.meet_url && m.meet_url !== fixed && <OpenNote m={m} />}
      {m.meet_error && !m.meet_url && <p className="text-sm text-amber-700">{m.meet_error}</p>}
      <button onClick={onSend} className="btn w-full text-white bg-emerald-600 hover:bg-emerald-700 py-2.5">
        <Icon name="chat" /> Send booking details on WhatsApp
      </button>
    </div>
  );
}

function OpenNote({ m }) {
  return m.meet_open
    ? <p className="text-xs text-emerald-700 flex items-center gap-1"><Icon name="check" className="size-3.5" /> Open link: the client joins directly, nobody has to let them in.</p>
    : <p className="text-xs text-amber-700">The expert may need to tap &quot;Admit&quot; when the client joins.</p>;
}

function Upcoming({ list, tz, user, onSend, onChanged }) {
  const [busyId, setBusyId] = useState(null);
  async function cancel(m) {
    if (!confirm(`Cancel the call with ${m.client_name} on ${fmtDay(m.starts_at, tz)} at ${fmtTime(m.starts_at, tz)}? The slot becomes free for others.`)) return;
    setBusyId(m.id);
    try { await api(`/api/meetings/${m.id}`, { method: "DELETE" }); toast("Booking cancelled"); onChanged(); }
    catch (e) { toast(e.message, "error"); }
    setBusyId(null);
  }
  async function retry(m) {
    setBusyId(m.id);
    try {
      const r = await api(`/api/meetings/${m.id}/link`, { method: "POST" });
      toast(r.meeting.meet_url ? "Meet link created" : r.meeting.meet_error || "Still no link", r.meeting.meet_url ? "success" : "error");
      onChanged();
    } catch (e) { toast(e.message, "error"); }
    setBusyId(null);
  }

  const title = user.role === "admin" ? "All upcoming calls" : user.role === "manager" ? "Upcoming calls (you and your team)" : "My upcoming calls";
  return (
    <div>
      <h2 className="text-sm font-semibold mb-2">{title}</h2>
      {list.length === 0 ? (
        <div className="card p-6 text-center text-sm text-zinc-500">No calls booked yet. Pick a free slot above.</div>
      ) : (
        <div className="card divide-y divide-zinc-100">
          {list.map((m) => {
            const live = new Date(m.starts_at) <= new Date() && new Date(m.ends_at) > new Date();
            return (
              <div key={m.id} className="p-4 flex flex-col sm:flex-row sm:items-center gap-3">
                <div className="w-28 shrink-0">
                  <div className="text-sm font-semibold tabular-nums">{fmtTime(m.starts_at, tz)}</div>
                  <div className="text-xs text-zinc-500">{fmtDay(m.starts_at, tz)}</div>
                  {live && <span className="chip mt-1 bg-rose-50 text-rose-700 ring-rose-200">● Live now</span>}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium truncate">
                    {m.lead_id ? <Link href={`/leads?lead=${m.lead_id}`} className="hover:underline">{m.client_name}</Link> : m.client_name}
                    <span className="text-zinc-400 font-normal"> · {fmtPhone(m.client_phone)}</span>
                  </div>
                  <div className="text-xs text-zinc-500 truncate">
                    {m.mine ? "Booked by you" : `Booked by ${m.booked_by_name}`}{m.note ? ` · ${m.note}` : ""}
                  </div>
                  {!m.meet_url && m.meet_error && <div className="text-xs text-amber-700 mt-0.5">{m.meet_error}</div>}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {busyId === m.id && <Spinner className="size-4 text-brand-600 mr-1" />}
                  {m.meet_url ? (
                    <>
                      <a href={m.meet_url} target="_blank" rel="noopener noreferrer" className="btn-outline px-2.5 py-1.5" title="Join on Google Meet"><Icon name="video" /> Join</a>
                      <button className="btn-ghost px-2 py-1.5" title="Copy Meet link" onClick={() => { navigator.clipboard?.writeText(m.meet_url); toast("Link copied"); }}><Icon name="copy" /></button>
                    </>
                  ) : (
                    <button className="btn-outline px-2.5 py-1.5" disabled={busyId === m.id} onClick={() => retry(m)}><Icon name="refresh" /> Create link</button>
                  )}
                  <button className="btn px-2.5 py-1.5 text-white bg-emerald-600 hover:bg-emerald-700" title="Send booking details on WhatsApp" onClick={() => onSend(m)}><Icon name="chat" /></button>
                  <button className="btn-ghost px-2 py-1.5 text-zinc-500 hover:text-rose-600" title="Cancel booking" disabled={busyId === m.id} onClick={() => cancel(m)}><Icon name="x" /></button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function sendWhatsApp(m, { data, user, tpl }) {
  const text = meetingMessage({ template: data.template, meeting: m, user, company: tpl?.company, expert: data.expert, tz: data.tz });
  window.open(waLink(m.client_phone, text), "_blank", "noopener,noreferrer");
  if (m.lead_id) api(`/api/leads/${m.lead_id}/call`, { method: "POST", body: { channel: "whatsapp", template: "Expert call booked" }, silent: true }).catch(() => {});
}

function PageSkeleton() {
  return (
    <div className="space-y-6 max-w-4xl">
      <div className="space-y-2"><Skeleton className="h-7 w-44" /><Skeleton className="h-4 w-80" /></div>
      <div className="flex gap-2">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-14 w-20 rounded-xl" />)}</div>
      <div className="card p-5 grid grid-cols-2 sm:grid-cols-4 gap-2">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-14" />)}</div>
    </div>
  );
}
