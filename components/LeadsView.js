"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import Icon from "./icons";
import StatusBadge from "./StatusBadge";
import LeadDrawer, { PlatformTag } from "./LeadDrawer";
import { markCallStart } from "./ActivityTracker";
import { api, toast, fmtFollowUp, fmtPhone, timeAgo, phoneDigits } from "@/lib/client";
import { BusyButton, Skeleton, Spinner } from "./Feedback";
import { STATUSES } from "@/lib/constants";

const VIEWS = [
  { key: "", label: "All" },
  { key: "untouched", label: "Not called yet" },
  { key: "today", label: "Follow-ups today" },
  { key: "overdue", label: "Overdue" },
  { key: "new_today", label: "New today" },
];

export default function LeadsView({ user }) {
  const isAdmin = user.role === "admin";
  const manager = user.role === "manager";
  const admin = isAdmin || manager; // can see team columns and hand out leads
  const sp = useSearchParams();
  const params = {
    q: sp.get("q") || "",
    status: sp.get("status") || "",
    view: sp.get("view") || "",
    assignee: sp.get("assignee") || "",
    sheet: sp.get("sheet") || "",
    page: Number(sp.get("page") || 1),
  };
  const openId = sp.get("lead");

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [team, setTeam] = useState([]);
  const [sheets, setSheets] = useState([]);
  // People this user may hand leads to: admins → everyone; managers → themselves + their team
  const assignable = isAdmin ? team : team.filter((t) => t.id === user.id || t.manager_id === user.id);
  const myTeam = team.filter((t) => t.manager_id === user.id);
  const [search, setSearch] = useState(params.q);
  const [selected, setSelected] = useState([]);
  const [assignTo, setAssignTo] = useState("");
  const [sync, setSync] = useState(null);
  const [syncing, setSyncing] = useState(false);
  const [assigning, setAssigning] = useState(false);

  const setParam = useCallback((patch) => {
    const n = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) v ? n.set(k, v) : n.delete(k);
    if (!("page" in patch) && !("lead" in patch)) n.delete("page");
    // Update the URL in the browser only (no server round trip). Next.js keeps useSearchParams in sync.
    window.history.replaceState(null, "", `/leads?${n.toString()}`);
  }, [sp]);

  const qs = `q=${encodeURIComponent(params.q)}&status=${params.status}&view=${params.view}&assignee=${params.assignee}&sheet=${params.sheet}&page=${params.page}`;
  const load = useCallback(async (silent) => {
    if (!silent) setLoading(true);
    try { setData(await api(`/api/leads?${qs}`, { silent })); } catch (e) { toast(e.message, "error"); }
    setLoading(false);
  }, [qs]);

  useEffect(() => { load(); setSelected([]); }, [load]);
  useEffect(() => {
    api("/api/team", { silent: true }).then((d) => setTeam(d.team)).catch(() => {});
    api("/api/sheets", { silent: true }).then((d) => setSheets(d.sheets)).catch(() => {});
  }, []);

  // debounce search box -> URL
  useEffect(() => {
    if (search === params.q) return;
    const t = setTimeout(() => setParam({ q: search }), 350);
    return () => clearTimeout(t);
  }, [search]); // eslint-disable-line

  // Auto-sync from Google Sheet: on open and every 60s while the page is open.
  const loadRef = useRef(load);
  loadRef.current = load;
  useEffect(() => {
    let stop = false;
    const tick = async () => {
      try {
        const r = await api("/api/sync", { method: "POST", body: {}, silent: true });
        if (stop) return;
        setSync(r);
        if (!r.skipped && (r.added > 0 || r.moved > 0)) {
          loadRef.current(true);
          toast(r.added ? `${r.added} new lead${r.added === 1 ? "" : "s"} from the sheet` : `${r.moved} lead${r.moved === 1 ? "" : "s"} moved between sheets`, "info");
        }
      } catch {}
    };
    tick();
    const t = setInterval(() => { if (document.visibilityState === "visible") tick(); }, 60_000);
    return () => { stop = true; clearInterval(t); };
  }, []);

  async function syncNow() {
    setSyncing(true);
    try {
      const r = await api("/api/sync", { method: "POST", body: { force: true } });
      setSync(r);
      if (r.ok) toast(r.added || r.moved ? `Synced: ${r.added} new lead${r.added === 1 ? "" : "s"}${r.moved ? `, ${r.moved} moved between sheets` : ""}${r.assigned ? `, ${r.assigned} assigned` : ""}` : "Sheet synced, no new leads");
      else toast(r.error, "error");
      await load(true);
    } catch (e) { toast(e.message, "error"); }
    setSyncing(false);
  }

  async function bulkAssign() {
    if (!assignTo || !selected.length || assigning) return;
    setAssigning(true);
    try {
      const body = assignTo === "even"
        ? { leadIds: selected, userIds: (isAdmin ? team.filter((t) => t.role === "sales") : myTeam).map((t) => t.id) }
        : { leadIds: selected, userId: Number(assignTo) };
      const r = await api("/api/leads/assign", { method: "POST", body });
      const who = assignTo === "even" ? (isAdmin ? "the sales team" : "your team") : team.find((t) => String(t.id) === String(assignTo))?.name;
      toast(`${selected.length} lead${selected.length === 1 ? "" : "s"} assigned to ${who}`);
      setSelected([]); setAssignTo("");
      await load(true);
    } catch (e) { toast(e.message, "error"); }
    setAssigning(false);
  }

  const leads = data?.leads || [];
  const counts = data?.counts || {};
  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const allChecked = leads.length > 0 && leads.every((l) => selected.includes(l.id));
  const quickCall = (l) => (markCallStart(), api(`/api/leads/${l.id}/call`, { method: "POST", body: { channel: "phone" }, silent: true }).then(() => load(true)).catch(() => {}));

  return (
    <div className="space-y-4">
      {/* Title row */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{isAdmin ? "All leads" : manager ? "My team's leads" : "My leads"}</h1>
          <p className="text-sm text-zinc-500 mt-0.5 flex items-center gap-1.5">
            <span className={`size-1.5 rounded-full ${sync?.ok === false ? "bg-rose-500" : "bg-emerald-500"}`} />
            {sync?.ok === false ? `Sync problem: ${sync.error}` : sync?.at ? `Live from ${sheets.length > 1 ? `${sheets.length} Google Sheets` : "Google Sheet"} · synced ${timeAgo(sync.at)}` : "Connecting to Google Sheets…"}
          </p>
        </div>
        {isAdmin && (
          <BusyButton className="btn-outline" onClick={syncNow} busy={syncing} busyLabel="Syncing sheet…">
            <Icon name="refresh" className="size-4" /> Sync now
          </BusyButton>
        )}
      </div>

      {/* Quick views */}
      <div className="flex gap-1 overflow-x-auto scrollbar-none -mx-4 px-4 md:mx-0 md:px-0">
        {VIEWS.map((v) => (
          <button key={v.key} onClick={() => setParam({ view: v.key })}
            className={`shrink-0 rounded-lg px-3 py-1.5 text-sm font-medium transition ${params.view === v.key ? "bg-zinc-900 text-white" : "text-zinc-600 hover:bg-zinc-200/60"}`}>
            {v.label}
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="card p-3 space-y-3">
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Icon name="search" className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
            <input className="input pl-9" placeholder="Search name, phone, email, campaign…" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          {sheets.length > 1 && (
            <select className="input sm:w-52" value={params.sheet} onChange={(e) => setParam({ sheet: e.target.value })} aria-label="Sheet">
              <option value="">All sheets</option>
              {sheets.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          )}
          {admin && (
            <select className="input sm:w-52" value={params.assignee} onChange={(e) => setParam({ assignee: e.target.value })}>
              <option value="">{isAdmin ? "Everyone" : "My whole team"}</option>
              {isAdmin && <option value="unassigned">Unassigned</option>}
              {assignable.map((t) => <option key={t.id} value={t.id}>{t.id === user.id ? `${t.name} (me)` : t.name}</option>)}
            </select>
          )}
        </div>
        <div className="flex gap-1.5 overflow-x-auto scrollbar-none">
          <StatusFilter active={!params.status} onClick={() => setParam({ status: "" })} label="All" count={counts.all} />
          {STATUSES.map((s) => (
            <StatusFilter key={s.key} active={params.status === s.key} onClick={() => setParam({ status: s.key })} label={s.label} count={counts[s.key] || 0} dot={s.dot} />
          ))}
        </div>
      </div>

      {/* Bulk assign bar */}
      {admin && selected.length > 0 && (
        <div className="sticky top-16 md:top-3 z-20 card px-4 py-2.5 flex flex-wrap items-center gap-2 bg-brand-50 border-brand-100">
          <span className="text-sm font-medium text-brand-700">{selected.length} selected</span>
          <select className="input w-auto py-1.5" value={assignTo} disabled={assigning} onChange={(e) => setAssignTo(e.target.value)}>
            <option value="">Assign to…</option>
            {(isAdmin || myTeam.length > 1) && <option value="even">{isAdmin ? "Split evenly across sales team" : `Split evenly across my team (${myTeam.length})`}</option>}
            {assignable.map((t) => <option key={t.id} value={t.id}>{t.id === user.id ? `${t.name} (me)` : t.name}</option>)}
          </select>
          <BusyButton className="btn-primary py-1.5" disabled={!assignTo} busy={assigning} busyLabel={`Assigning ${selected.length}…`} onClick={bulkAssign}>Assign</BusyButton>
          <button className="btn-ghost py-1.5 ml-auto" disabled={assigning} onClick={() => setSelected([])}>Clear</button>
        </div>
      )}

      {/* List */}
      <div className={`card overflow-hidden relative transition-opacity ${loading && data ? "opacity-60" : ""}`} aria-busy={loading}>
        {loading && data && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-10 flex items-center gap-2 rounded-full bg-white px-3 py-1 text-xs font-medium text-zinc-600 shadow ring-1 ring-zinc-200">
            <Spinner className="size-3.5 text-brand-600" /> Loading
          </div>
        )}
        {loading && !data ? (
          <ListSkeleton />
        ) : leads.length === 0 ? (
          <div className="p-12 text-center">
            <div className="mx-auto size-11 rounded-full bg-zinc-100 grid place-items-center text-zinc-400 mb-3"><Icon name="inbox" className="size-5" /></div>
            <p className="font-medium">No leads here</p>
            <p className="text-sm text-zinc-500 mt-1">{isAdmin ? "Try another filter, or sync the sheet." : manager ? "Leads assigned to you or your team will show up here." : "New leads will show up here once they're assigned to you."}</p>
          </div>
        ) : (
          <>
            {/* Desktop table */}
            <table className="hidden lg:table w-full text-sm">
              <thead className="bg-zinc-50/80 text-xs text-zinc-500 border-b border-zinc-200">
                <tr className="text-left">
                  {admin && <th className="pl-4 w-8"><input type="checkbox" className="accent-brand-600" checked={allChecked}
                    onChange={() => setSelected(allChecked ? [] : leads.map((l) => l.id))} /></th>}
                  <th className="px-4 py-2.5 font-medium">Lead</th>
                  <th className="px-4 py-2.5 font-medium">Source</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  {admin && <th className="px-4 py-2.5 font-medium">Assigned to</th>}
                  <th className="px-4 py-2.5 font-medium">Follow-up</th>
                  <th className="px-4 py-2.5 font-medium">Last remark</th>
                  <th className="px-4 py-2.5 w-10"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {leads.map((l) => (
                  <tr key={l.id} onClick={() => setParam({ lead: l.id })} className="hover:bg-brand-50/40 cursor-pointer">
                    {admin && <td className="pl-4" onClick={(e) => e.stopPropagation()}>
                      <input type="checkbox" className="accent-brand-600" checked={selected.includes(l.id)}
                        onChange={() => setSelected((s) => s.includes(l.id) ? s.filter((x) => x !== l.id) : [...s, l.id])} /></td>}
                    <td className="px-4 py-3">
                      <div className="font-medium text-zinc-900">{l.full_name || "Unnamed"}</div>
                      <div className="text-xs text-zinc-500 tabular-nums mt-0.5 whitespace-nowrap">{fmtPhone(l.phone)}</div>
                    </td>
                    <td className="px-4 py-3 max-w-[220px]">
                      <div className="flex items-center gap-1.5"><PlatformTag p={l.platform} /><span className="text-xs text-zinc-500 whitespace-nowrap">{timeAgo(l.lead_created_at)}</span></div>
                      {sheets.length > 1 && l.sheet_name && <div className="text-xs font-medium text-zinc-700 truncate mt-0.5" title={`Sheet: ${l.sheet_name}`}>{l.sheet_name}</div>}
                      <div className="text-xs text-zinc-500 truncate mt-0.5" title={l.campaign_name}>{l.campaign_name}</div>
                    </td>
                    <td className="px-4 py-3"><StatusBadge status={l.status} />
                      {l.call_count > 0 && <div className="text-[11px] text-zinc-400 mt-1">{l.call_count} call{l.call_count > 1 ? "s" : ""}</div>}</td>
                    {admin && <td className="px-4 py-3 text-zinc-700 whitespace-nowrap">{l.assigned_name || <span className="text-amber-600 text-xs font-medium">Unassigned</span>}</td>}
                    <td className="px-4 py-3 whitespace-nowrap"><FollowUp d={l.follow_up_at} status={l.status} /></td>
                    <td className="px-4 py-3 max-w-[260px]"><div className="text-zinc-600 truncate" title={l.last_note || ""}>{l.last_note || <span className="text-zinc-300">—</span>}</div></td>
                    <td className="px-2 py-3" onClick={(e) => e.stopPropagation()}>
                      {l.phone && <a href={`tel:+${phoneDigits(l.phone)}`} onClick={() => quickCall(l)} title="Call"
                        className="grid place-items-center size-8 rounded-lg text-brand-600 hover:bg-brand-50"><Icon name="phone" /></a>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Mobile / tablet cards */}
            <ul className="lg:hidden divide-y divide-zinc-100">
              {leads.map((l) => (
                <li key={l.id} className="flex items-stretch">
                  {admin && (
                    <label className="pl-3 pr-1 flex items-center" onClick={(e) => e.stopPropagation()}>
                      <input type="checkbox" className="accent-brand-600 size-4" checked={selected.includes(l.id)}
                        onChange={() => setSelected((s) => s.includes(l.id) ? s.filter((x) => x !== l.id) : [...s, l.id])} />
                    </label>
                  )}
                  <button onClick={() => setParam({ lead: l.id })} className="flex-1 min-w-0 text-left px-4 py-3 active:bg-zinc-50">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium truncate">{l.full_name || "Unnamed"}</span>
                      <StatusBadge status={l.status} />
                    </div>
                    <div className="mt-1 text-xs text-zinc-500 tabular-nums whitespace-nowrap">{fmtPhone(l.phone)}</div>
                    <div className="mt-1 flex items-center gap-1.5 text-xs text-zinc-500 min-w-0">
                      <PlatformTag p={l.platform} /><span className="whitespace-nowrap">{timeAgo(l.lead_created_at)}</span>
                      {sheets.length > 1 && l.sheet_name && <span className="truncate">· {l.sheet_name}</span>}
                    </div>
                    {(l.follow_up_at || l.last_note || (admin && l.assigned_name !== undefined)) && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                        {l.follow_up_at && <FollowUp d={l.follow_up_at} status={l.status} />}
                        {admin && <span className="text-zinc-500">{l.assigned_name ? `→ ${l.assigned_name}` : <span className="text-amber-600">Unassigned</span>}</span>}
                        {l.last_note && <span className="text-zinc-500 truncate max-w-full">“{l.last_note}”</span>}
                      </div>
                    )}
                  </button>
                  {l.phone && (
                    <a href={`tel:+${phoneDigits(l.phone)}`} onClick={() => quickCall(l)} aria-label="Call"
                      className="w-14 grid place-items-center text-brand-600 border-l border-zinc-100 active:bg-brand-50"><Icon name="phone" className="size-5" /></a>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      {/* Pagination */}
      {data && data.total > data.pageSize && (
        <div className="flex items-center justify-between text-sm text-zinc-500">
          <span>{(params.page - 1) * data.pageSize + 1}–{Math.min(params.page * data.pageSize, data.total)} of {data.total}</span>
          <div className="flex gap-1">
            <button className="btn-outline px-2 py-1.5" disabled={params.page <= 1} onClick={() => setParam({ page: params.page - 1 })}><Icon name="chevronLeft" /></button>
            <button className="btn-outline px-2 py-1.5" disabled={params.page >= totalPages} onClick={() => setParam({ page: params.page + 1 })}><Icon name="chevronRight" /></button>
          </div>
        </div>
      )}

      {openId && <LeadDrawer leadId={openId} user={user} team={team} onClose={() => setParam({ lead: "" })} onChanged={() => load(true)} />}

    </div>
  );
}

function ListSkeleton() {
  return (
    <div className="divide-y divide-zinc-100">
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} className="flex items-center gap-4 px-4 py-4">
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3.5 w-40" />
            <Skeleton className="h-3 w-28" />
          </div>
          <Skeleton className="hidden sm:block h-3 w-32" />
          <Skeleton className="h-5 w-20 rounded-full" />
          <Skeleton className="hidden lg:block h-3 w-24" />
        </div>
      ))}
    </div>
  );
}

function StatusFilter({ active, onClick, label, count, dot }) {
  return (
    <button onClick={onClick}
      className={`shrink-0 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ring-1 ring-inset transition ${active ? "bg-brand-600 text-white ring-brand-600" : "bg-white text-zinc-600 ring-zinc-200 hover:bg-zinc-50"}`}>
      {dot && <span className={`size-1.5 rounded-full ${active ? "bg-white" : dot}`} />}
      {label}
      <span className={`tabular-nums ${active ? "text-brand-100" : "text-zinc-400"}`}>{count ?? 0}</span>
    </button>
  );
}

function FollowUp({ d, status }) {
  if (!d) return <span className="text-zinc-300">—</span>;
  const closed = ["converted", "not_interested", "junk"].includes(status);
  const overdue = !closed && new Date(d) < new Date();
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-medium ${overdue ? "text-rose-600" : "text-zinc-600"}`}>
      <Icon name="clock" className="size-3.5" /> {fmtFollowUp(d)}{overdue && " · overdue"}
    </span>
  );
}
