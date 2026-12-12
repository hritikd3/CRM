"use client";
import { useEffect, useState, useCallback } from "react";
import Icon from "./icons";
import { Avatar } from "./Shell";
import { BusyButton, Skeleton, Spinner } from "./Feedback";
import { api, toast, fmtDate, timeAgo } from "@/lib/client";
import WhatsAppTemplates from "./WhatsAppTemplates";
import MeetingSettings from "./MeetingSettings";

const MODES = [
  { key: "manager", label: "A manager's team", hint: "New leads go to everyone who reports to that manager, one after another. Team changes on the Team page apply automatically." },
  { key: "people", label: "Specific people", hint: "New leads go to the people you pick, one after another." },
  { key: "team", label: "Whole sales team", hint: "New leads go to every active sales member in turn." },
  { key: "manual", label: "I'll assign manually", hint: "New leads wait as unassigned until you assign them." },
];

export default function SettingsView({ me }) {
  const [sheets, setSheets] = useState(null);
  const [team, setTeam] = useState([]);
  const [info, setInfo] = useState(null);
  const [adding, setAdding] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const load = useCallback(async () => {
    try {
      const [s, t, i] = await Promise.all([api("/api/sheets"), api("/api/team"), api("/api/settings")]);
      setSheets(s.sheets); setTeam(t.team); setInfo(i);
    } catch (e) { toast(e.message, "error"); }
  }, []);
  useEffect(() => { load(); }, [load]);

  async function syncAll() {
    setSyncing(true);
    try {
      const r = await api("/api/sync", { method: "POST", body: { force: true } });
      if (r.ok) toast(r.added || r.moved ? `Synced: ${r.added} new lead${r.added === 1 ? "" : "s"}${r.moved ? `, ${r.moved} moved between sheets` : ""}${r.assigned ? `, ${r.assigned} assigned` : ""}` : "All sheets synced, no new leads");
      else toast(r.error, "error");
      await load();
    } catch (e) { toast(e.message, "error"); }
    setSyncing(false);
  }

  if (!sheets) return (
    <div className="space-y-6 max-w-4xl">
      <Skeleton className="h-7 w-32" />
      {[0, 1].map((i) => <div key={i} className="card p-5 space-y-3"><Skeleton className="h-4 w-48" /><Skeleton className="h-3 w-full" /><Skeleton className="h-10 w-full" /></div>)}
    </div>
  );

  const ls = info?.last_sync;
  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
          <p className="text-sm text-zinc-500 mt-0.5">Your Meta lead sheets, who each sheet's leads go to, and WhatsApp messages</p>
        </div>
        <div className="flex gap-2">
          {sheets.length > 0 && (
            <BusyButton className="btn-outline" onClick={syncAll} busy={syncing} busyLabel="Syncing all…">
              <Icon name="refresh" className="size-4" /> Sync all
            </BusyButton>
          )}
          <button className="btn-primary" onClick={() => setAdding(true)} disabled={adding}>+ Add sheet</button>
        </div>
      </div>

      {ls && (
        <div className="flex items-start gap-2.5 text-sm text-zinc-600">
          <span className={`mt-1.5 size-2 rounded-full shrink-0 ${ls.ok ? "bg-emerald-500" : "bg-rose-500"}`} />
          <span>
            Last sync {timeAgo(ls.at)} · {ls.rows ?? 0} rows across {ls.sheets?.length ?? sheets.filter((s) => s.active).length} sheet{(ls.sheets?.length ?? 0) === 1 ? "" : "s"}
            {ls.added ? ` · ${ls.added} new` : ""}. All sheets sync every minute while the CRM is open
            {info.cron_enabled ? ", and on a schedule when nobody is logged in." : "."}
          </span>
        </div>
      )}

      {adding && <AddSheet team={team} onCancel={() => setAdding(false)} onAdded={() => { setAdding(false); load(); }} />}

      {sheets.length === 0 && !adding && (
        <div className="card p-10 text-center">
          <div className="mx-auto size-11 rounded-full bg-brand-50 text-brand-600 grid place-items-center mb-3"><Icon name="inbox" className="size-5" /></div>
          <p className="font-medium">No lead sheets yet</p>
          <p className="text-sm text-zinc-500 mt-1 mb-4">Add the Google Sheet your Meta lead form writes to.</p>
          <button className="btn-primary" onClick={() => setAdding(true)}>+ Add your first sheet</button>
        </div>
      )}

      <div className="space-y-4">
        {sheets.map((s) => <SheetCard key={s.id} sheet={s} team={team} onChanged={load} />)}
      </div>

      <p className="text-xs text-zinc-500 leading-relaxed">
        Sheets must be shared as <b>Anyone with the link → Viewer</b>. For a tab other than the first one, open that tab and copy the link
        (it ends with <code className="bg-zinc-100 px-1 rounded">#gid=…</code>). Leads are matched by their Meta lead id, so a lead is never
        duplicated, even if it appears in two sheets. Editing the sheet never overwrites statuses or remarks made in the CRM.
      </p>

      <WhatsAppTemplates me={me} />

      <MeetingSettings me={me} />
    </div>
  );
}

/* ---------------- add a sheet ---------------- */
function AddSheet({ team, onCancel, onAdded }) {
  const [form, setForm] = useState({ name: "", url: "", assign_mode: "people", assignees: [] });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function submit(e) {
    e.preventDefault();
    setErr(""); setBusy(true);
    try {
      const r = await api("/api/sheets", { method: "POST", body: form });
      const s = r.sync || {};
      toast(s.ok === false ? `Added "${form.name}" but sync failed: ${s.error}` :
        `Added "${form.name}": ${s.added ?? 0} lead${s.added === 1 ? "" : "s"} imported${s.assigned ? `, ${s.assigned} assigned` : ""}`, s.ok === false ? "error" : "success");
      onAdded();
    } catch (e) { setErr(e.message); }
    setBusy(false);
  }

  return (
    <form onSubmit={submit} className="card p-5 space-y-4 ring-2 ring-brand-100 border-brand-200">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">Add a lead sheet</h2>
        <button type="button" className="btn-ghost p-1.5" onClick={onCancel} aria-label="Cancel"><Icon name="x" /></button>
      </div>
      <div className="grid sm:grid-cols-[220px_1fr] gap-3">
        <div>
          <label className="label">Name</label>
          <input className="input" placeholder="e.g. Aakash – Pune SEO" value={form.name} autoFocus
            onChange={(e) => setForm({ ...form, name: e.target.value })} required />
        </div>
        <div>
          <label className="label">Google Sheet link</label>
          <input className="input" placeholder="https://docs.google.com/spreadsheets/d/…" value={form.url}
            onChange={(e) => setForm({ ...form, url: e.target.value })} required />
        </div>
      </div>
      <WhoGets mode={form.assign_mode} assignees={form.assignees} team={team}
        onMode={(m) => setForm({ ...form, assign_mode: m, assignees: [] })} onAssignees={(a) => setForm({ ...form, assignees: a })} />
      {err && <p className="text-sm text-rose-600 bg-rose-50 rounded-lg px-3 py-2">{err}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-ghost" onClick={onCancel} disabled={busy}>Cancel</button>
        <BusyButton className="btn-primary" busy={busy} busyLabel="Checking sheet & importing…">Add & import leads</BusyButton>
      </div>
    </form>
  );
}

/* ---------------- one sheet ---------------- */
function SheetCard({ sheet, team, onChanged }) {
  const [edit, setEdit] = useState(false);
  const [form, setForm] = useState(() => pick(sheet));
  const [busy, setBusy] = useState("");
  useEffect(() => { setForm(pick(sheet)); }, [sheet]);

  const dirty = JSON.stringify(form) !== JSON.stringify(pick(sheet));
  const ls = sheet.last_sync;
  const nameOf = (id) => team.find((t) => t.id === id)?.name;

  async function run(kind, fn) {
    setBusy(kind);
    try { await fn(); await onChanged(); } catch (e) { toast(e.message, "error"); }
    setBusy("");
  }
  const save = () => run("save", async () => {
    const r = await api(`/api/sheets/${sheet.id}`, { method: "PATCH", body: form });
    toast(r.sync ? `Saved. ${r.sync.added ?? 0} new lead${r.sync.added === 1 ? "" : "s"} imported` : "Sheet settings saved");
    setEdit(false);
  });
  const toggleActive = () => run("active", async () => {
    const r = await api(`/api/sheets/${sheet.id}`, { method: "PATCH", body: { active: !sheet.active } });
    toast(sheet.active ? `"${sheet.name}" paused. It won't sync until you resume it` : `"${sheet.name}" resumed${r.sync?.added ? `: ${r.sync.added} new leads` : ""}`);
  });
  const remove = () => {
    if (!confirm(`Remove "${sheet.name}"?\n\nIts ${sheet.total} leads stay in the CRM with all statuses and remarks. It just stops syncing.`)) return;
    run("remove", async () => { await api(`/api/sheets/${sheet.id}`, { method: "DELETE" }); toast(`"${sheet.name}" removed`); });
  };
  const syncOne = () => run("sync", async () => {
    const r = await api("/api/sync", { method: "POST", body: { force: true, sheetId: sheet.id } });
    const s = r.sheets?.[0] || r;
    if (s.ok === false) toast(s.error, "error");
    else toast(s.added ? `${s.added} new lead${s.added === 1 ? "" : "s"}${s.assigned ? `, ${s.assigned} assigned` : ""}` : "Synced, no new leads");
  });
  const assignWaiting = () => run("assign", async () => {
    const r = await api(`/api/sheets/${sheet.id}/assign`, { method: "POST" });
    toast(`${r.assigned} waiting lead${r.assigned === 1 ? "" : "s"} assigned`);
  });

  const targets = sheet.assign_mode === "people" ? (sheet.assignees || []).map(nameOf).filter(Boolean) : [];

  return (
    <div className={`card overflow-hidden ${!sheet.active ? "opacity-75" : ""}`}>
      <div className="p-5 space-y-4">
        {/* Title row */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="font-semibold truncate">{sheet.name}</h3>
              {!sheet.active && <span className="chip bg-zinc-100 text-zinc-600 ring-zinc-200">Paused</span>}
            </div>
            <a href={sheet.url} target="_blank" rel="noreferrer" className="text-xs text-brand-600 hover:underline break-all line-clamp-1">{sheet.url}</a>
          </div>
          <div className="flex items-center gap-1">
            <BusyButton className="btn-ghost py-1.5 px-2.5" busy={busy === "sync"} busyLabel="Syncing…" disabled={!sheet.active || !!busy} onClick={syncOne} title="Sync this sheet now">
              <Icon name="refresh" /> Sync
            </BusyButton>
            <button className="btn-ghost py-1.5 px-2.5" disabled={!!busy} onClick={() => setEdit((e) => !e)}>{edit ? "Close" : "Edit"}</button>
          </div>
        </div>

        {/* Stats + status */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
          <span><b className="tabular-nums">{sheet.total}</b> <span className="text-zinc-500">leads</span></span>
          <span className={sheet.unassigned ? "text-amber-700" : "text-zinc-500"}>
            <b className="tabular-nums">{sheet.unassigned}</b> waiting to be assigned
          </span>
          {sheet.unassigned > 0 && (
            busy === "assign"
              ? <span className="inline-flex items-center gap-1.5 text-xs font-medium text-brand-600"><Spinner className="size-3.5" /> Assigning…</span>
              : <button className="text-xs font-medium text-brand-600 hover:underline disabled:opacity-50" disabled={!!busy} onClick={assignWaiting}>
                  Assign them now →
                </button>
          )}
          <span className="flex items-center gap-1.5 text-xs text-zinc-500 sm:ml-auto">
            <span className={`size-1.5 rounded-full ${!ls ? "bg-zinc-300" : ls.ok ? "bg-emerald-500" : "bg-rose-500"}`} />
            {!ls ? "Not synced yet" : ls.ok ? `Synced ${timeAgo(ls.at)} · ${ls.rows} rows` : `Sync failed ${timeAgo(ls.at)}`}
          </span>
        </div>
        {ls && !ls.ok && <p className="text-sm text-rose-700 bg-rose-50 rounded-lg px-3 py-2">{ls.error}</p>}
        {ls?.warning && <p className="text-sm text-amber-800 bg-amber-50 rounded-lg px-3 py-2">{ls.warning}</p>}

        {/* Who gets the leads (summary) */}
        {!edit && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg bg-zinc-50 px-3.5 py-2.5 text-sm">
            <span className="text-zinc-500">New leads go to</span>
            {sheet.assign_mode === "manager" ? (() => {
              const mid = (sheet.assignees || [])[0];
              const m = team.find((t) => t.id === mid);
              const members = team.filter((t) => t.manager_id === mid);
              return m ? (
                <>
                  <b className="font-medium">{m.name}'s team</b>
                  <span className="text-zinc-500">({members.length ? members.map((x) => x.name).join(", ") : `nobody reports to ${m.name} yet, so leads go to ${m.name}`})</span>
                </>
              ) : <span className="text-amber-700 font-medium">no manager picked</span>;
            })() : sheet.assign_mode === "people" ? (
              targets.length ? targets.map((n) => (
                <span key={n} className="inline-flex items-center gap-1.5 rounded-full bg-white ring-1 ring-zinc-200 pl-0.5 pr-2.5 py-0.5 text-xs font-medium">
                  <Avatar name={n} small /> {n}
                </span>
              )) : <span className="text-amber-700 font-medium">nobody yet (pick people)</span>
            ) : sheet.assign_mode === "team" ? <b className="font-medium">the whole sales team, in turn</b>
              : <b className="font-medium">nobody automatically. You assign them</b>}
            <button className="ml-auto text-xs font-medium text-brand-600 hover:underline" onClick={() => setEdit(true)}>Change</button>
          </div>
        )}

        {/* Edit panel */}
        {edit && (
          <div className="rounded-xl border border-zinc-200 bg-zinc-50/60 p-4 space-y-4">
            <div className="grid sm:grid-cols-[220px_1fr] gap-3">
              <div><label className="label">Name</label>
                <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
              <div><label className="label">Google Sheet link</label>
                <input className="input" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} /></div>
            </div>
            <WhoGets mode={form.assign_mode} assignees={form.assignees} team={team}
              onMode={(m) => setForm({ ...form, assign_mode: m, assignees: m === sheet.assign_mode ? pick(sheet).assignees : [] })} onAssignees={(a) => setForm({ ...form, assignees: a })} />
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button className="btn-ghost text-rose-600 py-1.5" disabled={!!busy} onClick={remove}>
                {busy === "remove" ? <><Spinner /> Removing…</> : "Remove sheet"}
              </button>
              <button className="btn-ghost py-1.5" disabled={!!busy} onClick={toggleActive}>
                {busy === "active" ? <><Spinner /> {sheet.active ? "Pausing…" : "Resuming…"}</> : sheet.active ? "Pause syncing" : "Resume syncing"}
              </button>
              <div className="ml-auto flex gap-2">
                <button className="btn-ghost py-1.5" disabled={!!busy} onClick={() => { setForm(pick(sheet)); setEdit(false); }}>Cancel</button>
                <BusyButton className="btn-primary py-1.5" disabled={!dirty} busy={busy === "save"} busyLabel="Saving…" onClick={save}>Save changes</BusyButton>
              </div>
            </div>
            <p className="text-xs text-zinc-500">
              Changing who gets the leads applies to new leads from now on. Use “Assign them now” for leads already waiting,
              or reassign individual leads from the Leads page. Added {fmtDate(sheet.created_at)}.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

function pick(s) {
  return { name: s.name, url: s.url, assign_mode: s.assign_mode, assignees: [...(s.assignees || [])].sort((a, b) => a - b) };
}

/* ---------------- "who gets these leads" picker ---------------- */
function WhoGets({ mode, assignees, team, onMode, onAssignees }) {
  const toggle = (id) => onAssignees((assignees.includes(id) ? assignees.filter((x) => x !== id) : [...assignees, id]).sort((a, b) => a - b));
  const hint = MODES.find((m) => m.key === mode)?.hint;
  return (
    <div className="space-y-2.5">
      <label className="label">Who gets this sheet's leads?</label>
      <div className="inline-flex flex-wrap rounded-lg bg-zinc-200/60 p-0.5">
        {MODES.map((m) => (
          <button type="button" key={m.key} onClick={() => onMode(m.key)}
            className={`px-3 py-1.5 text-sm font-medium rounded-md transition ${mode === m.key ? "bg-white shadow-sm text-zinc-900" : "text-zinc-600 hover:text-zinc-900"}`}>
            {m.label}
          </button>
        ))}
      </div>
      <p className="text-xs text-zinc-500">{hint}</p>
      {mode === "manager" && (() => {
        const managers = team.filter((t) => t.role === "manager");
        const mid = assignees[0];
        const members = team.filter((t) => t.manager_id === mid);
        return managers.length === 0 ? (
          <p className="text-sm text-amber-700">No managers yet. On the Team page, set someone's role to <b>Manager</b> and choose who reports to them.</p>
        ) : (
          <div className="space-y-2">
            <select className="input w-auto" value={mid || ""} onChange={(e) => onAssignees(e.target.value ? [Number(e.target.value)] : [])}>
              <option value="">Choose a manager…</option>
              {managers.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
            {mid && (
              <p className="text-xs text-zinc-500">
                {members.length ? <>Leads will rotate between <b>{members.map((x) => x.name).join(", ")}</b>.</>
                  : <>Nobody reports to this manager yet, so leads will go to the manager until you add their team.</>}
              </p>
            )}
          </div>
        );
      })()}
      {mode === "people" && (
        team.length === 0 ? <p className="text-sm text-amber-700">No active team members yet. Approve sign-ups in Team first.</p> : (
          <div className="flex flex-wrap gap-2">
            {team.map((t) => {
              const on = assignees.includes(t.id);
              return (
                <button type="button" key={t.id} onClick={() => toggle(t.id)} aria-pressed={on}
                  className={`inline-flex items-center gap-2 rounded-full pl-1 pr-3 py-1 text-sm font-medium ring-1 transition ${on ? "bg-brand-50 text-brand-700 ring-brand-300" : "bg-white text-zinc-700 ring-zinc-200 hover:ring-zinc-300"}`}>
                  <Avatar name={t.name} small />
                  {t.name}
                  {t.role === "admin" && <span className="text-[10px] uppercase tracking-wide text-zinc-400">admin</span>}
                  {on && <Icon name="check" className="size-3.5" strokeWidth={2.5} />}
                </button>
              );
            })}
          </div>
        )
      )}
    </div>
  );
}
