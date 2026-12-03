"use client";
import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import Icon from "./icons";
import StatusBadge from "./StatusBadge";
import { Avatar } from "./Shell";
import { api, toast, timeAgo } from "@/lib/client";
import { Skeleton, Spinner } from "./Feedback";
import { fmtMinutes } from "./ActivityTracker";

const RANGES = [["today", "Today"], ["7d", "7 days"], ["30d", "30 days"], ["all", "All time"]];

export default function Dashboard({ me }) {
  const isAdmin = me?.role === "admin";
  const [range, setRange] = useState("today");
  const [d, setD] = useState(null);
  const [busy, setBusy] = useState(false);

  const [loading, setLoading] = useState(true);
  const load = useCallback(() => {
    setLoading(true);
    return api(`/api/stats?range=${range}`).then(setD).catch((e) => toast(e.message, "error")).finally(() => setLoading(false));
  }, [range]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    api("/api/sync", { method: "POST", body: {}, silent: true }).then((r) => { if (r.added) { load(); toast(`${r.added} new lead${r.added === 1 ? "" : "s"} from the sheet`, "info"); } }).catch(() => {});
  }, []); // eslint-disable-line

  async function distribute() {
    if (!confirm("Split all unassigned leads evenly across the active sales team?")) return;
    setBusy(true);
    try {
      const r = await api("/api/leads/assign", { method: "POST", body: { allUnassigned: true } });
      toast(`${r.assigned} lead${r.assigned === 1 ? "" : "s"} split across the sales team`); await load();
    } catch (e) { toast(e.message, "error"); }
    setBusy(false);
  }

  const o = d?.overview;
  const rangeLabel = RANGES.find((r) => r[0] === range)[1].toLowerCase();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">{isAdmin ? "Dashboard" : "My team"} {loading && d && <Spinner className="size-4 text-zinc-400" />}</h1>
          <p className="text-sm text-zinc-500 mt-0.5">{isAdmin ? "How leads are moving through your team" : "Your leads and your team's, and how they're moving"}</p>
        </div>
        <div className="inline-flex rounded-lg bg-zinc-200/60 p-0.5">
          {RANGES.map(([k, l]) => (
            <button key={k} onClick={() => setRange(k)}
              className={`px-3 py-1.5 text-sm font-medium rounded-md transition ${range === k ? "bg-white shadow-sm text-zinc-900" : "text-zinc-600"}`}>{l}</button>
          ))}
        </div>
      </div>

      {/* KPIs */}
      <div className={`grid grid-cols-2 md:grid-cols-3 ${isAdmin ? "xl:grid-cols-6" : "xl:grid-cols-5"} gap-3 transition-opacity ${loading && d ? "opacity-60" : ""}`}>
        <Kpi label="Total leads" value={o?.total} href="/leads" />
        <Kpi label={`New (${rangeLabel})`} value={o?.new_in_range} href="/leads?view=new_today" accent="text-brand-600" />
        {isAdmin && (
          <Kpi label="Unassigned" value={o?.unassigned} href="/leads?assignee=unassigned" accent={o?.unassigned ? "text-amber-600" : ""}
          action={o?.unassigned ? (busy
            ? <span className="inline-flex items-center gap-1.5 text-xs font-medium text-brand-600"><Spinner className="size-3.5" /> Distributing…</span>
            : <button onClick={distribute} className="text-xs font-medium text-brand-600 hover:underline">Distribute →</button>) : null} />
        )}
        <Kpi label="Not called yet" value={o?.untouched} href="/leads?view=untouched" />
        <Kpi label="Overdue follow-ups" value={o?.overdue} href="/leads?view=overdue" accent={o?.overdue ? "text-rose-600" : ""} />
        <Kpi label="Converted" value={o?.converted} href="/leads?status=converted" accent="text-emerald-600" />
      </div>

      {/* Team table */}
      <div className="card overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-100 flex items-center justify-between">
          <div>
            <h2 className="font-semibold">Team performance</h2>
            <p className="text-xs text-zinc-500">Allocated and status are current totals · calls and remarks are for {rangeLabel}</p>
          </div>
          {isAdmin && <Link href="/team" className="text-sm text-brand-600 font-medium hover:underline">Manage team</Link>}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm whitespace-nowrap">
            <thead className="bg-zinc-50/80 text-xs text-zinc-500">
              <tr className="text-left">
                <th className="px-5 py-2.5 font-medium">Member</th>
                <Th>Time in CRM</Th><Th>Allocated</Th><Th>New ({rangeLabel})</Th><Th>Not called</Th><Th>Calls</Th><Th>Remarks</Th>
                <Th>Follow-up</Th><Th>Interested</Th><Th>Converted</Th><Th>Not int.</Th><Th>Overdue</Th>
                <th className="px-5 py-2.5 font-medium">Last active</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {!d ? Array.from({ length: 3 }).map((_, i) => (
                  <tr key={i}><td colSpan={13} className="px-5 py-3.5"><div className="flex items-center gap-3"><Skeleton className="size-7 rounded-full" /><Skeleton className="h-3.5 w-32" /><Skeleton className="h-3.5 flex-1" /></div></td></tr>
                ))
                : d.reps.length === 0 ? <tr><td colSpan={13} className="px-5 py-8 text-center text-zinc-500">{isAdmin ? <>No active sales members yet. Approve sign-ups in <Link href="/team" className="text-brand-600">Team</Link>.</> : "Nobody reports to you yet. Ask your admin to add your team members."}</td></tr>
                : d.reps.map((r) => (
                  <tr key={r.id} className="hover:bg-zinc-50/60">
                    <td className="px-5 py-3">
                      <Link href={`/leads?assignee=${r.id}`} className="flex items-center gap-2.5 group">
                        <Avatar name={r.name} small />
                        <span className="font-medium group-hover:text-brand-600">{r.name}</span>
                      </Link>
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums whitespace-nowrap">
                      {r.minutes ? <Link href="/time" className="font-medium text-emerald-700 hover:underline">{fmtMinutes(r.minutes)}</Link> : <span className="text-zinc-300">–</span>}
                    </td>
                    <Td strong>{r.allocated}</Td>
                    <Td>{r.allocated_in_range}</Td>
                    <Td warn={r.untouched > 0} href={`/leads?assignee=${r.id}&view=untouched`}>{r.untouched}</Td>
                    <Td>{r.calls}</Td>
                    <Td>{r.remarks}</Td>
                    <Td href={`/leads?assignee=${r.id}&status=follow_up`}>{r.follow_up}</Td>
                    <Td href={`/leads?assignee=${r.id}&status=interested`}>{r.interested}</Td>
                    <Td good={r.converted > 0} href={`/leads?assignee=${r.id}&status=converted`}>{r.converted}</Td>
                    <Td>{r.not_interested}</Td>
                    <Td bad={r.overdue > 0} href={`/leads?assignee=${r.id}&view=overdue`}>{r.overdue}</Td>
                    <td className="px-5 py-3 text-zinc-500 text-xs">{r.last_at ? timeAgo(r.last_at) : "—"}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid lg:grid-cols-5 gap-6">
        {/* Feed */}
        <div className="card lg:col-span-3">
          <div className="px-5 py-4 border-b border-zinc-100"><h2 className="font-semibold">Latest remarks & calls</h2></div>
          <ul className="divide-y divide-zinc-100 max-h-[520px] overflow-y-auto">
            {!d && Array.from({ length: 4 }).map((_, i) => (
              <li key={i} className="flex gap-3 px-5 py-3.5"><Skeleton className="size-7 rounded-full" /><div className="flex-1 space-y-2"><Skeleton className="h-3.5 w-2/3" /><Skeleton className="h-3 w-1/2" /></div></li>
            ))}
            {d?.feed.length === 0 && <li className="px-5 py-8 text-sm text-zinc-500 text-center">No activity yet.</li>}
            {d?.feed.map((a) => (
              <li key={a.id}>
                <Link href={`/leads?lead=${a.lead_id}`} className="flex gap-3 px-5 py-3 hover:bg-zinc-50/70">
                  <Avatar name={a.user_name || "?"} small />
                  <div className="min-w-0 flex-1 text-sm">
                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
                      <span className="font-medium">{a.user_name}</span>
                      <span className="text-zinc-500">{a.type === "call" ? (a.data?.channel === "whatsapp" ? "messaged" : "called") : "updated"}</span>
                      <span className="font-medium text-zinc-800">{a.lead_name || "a lead"}</span>
                      {a.data?.status_to && <StatusBadge status={a.data.status_to} />}
                      <span className="text-xs text-zinc-400 ml-auto">{timeAgo(a.created_at)}</span>
                    </div>
                    {a.note && <p className="text-zinc-600 mt-0.5 line-clamp-2">{a.note}</p>}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div className="lg:col-span-2 space-y-6 self-start">
        {/* Sheets */}
        {d?.sheets?.length > 0 && (
          <div className="card">
            <div className="px-5 py-4 border-b border-zinc-100 flex items-center justify-between">
              <h2 className="font-semibold">Lead sheets</h2>
              <Link href="/settings" className="text-sm text-brand-600 font-medium hover:underline">Manage</Link>
            </div>
            <table className="w-full text-sm">
              <thead className="text-xs text-zinc-500"><tr className="text-left"><th className="px-5 py-2 font-medium">Sheet</th><Th>Leads</Th><Th>Waiting</Th><Th>Warm</Th><Th>Won</Th></tr></thead>
              <tbody className="divide-y divide-zinc-100">
                {d.sheets.map((s) => (
                  <tr key={s.id} className={s.active ? "" : "opacity-60"}>
                    <td className="px-5 py-2.5 max-w-[190px]">
                      <Link href={`/leads?sheet=${s.id}`} className="flex items-center gap-1.5 hover:text-brand-600">
                        <span className={`size-1.5 rounded-full shrink-0 ${s.last_sync?.ok === false ? "bg-rose-500" : s.active ? "bg-emerald-500" : "bg-zinc-300"}`}
                          title={s.last_sync?.ok === false ? s.last_sync.error : s.active ? "Syncing" : "Paused"} />
                        <span className="truncate">{s.name}</span>
                      </Link>
                      {s.in_range > 0 && range !== "all" && <span className="text-[11px] text-brand-600">+{s.in_range} {rangeLabel}</span>}
                    </td>
                    <Td strong>{s.total}</Td>
                    <Td warn={s.unassigned > 0} href={`/leads?sheet=${s.id}&assignee=unassigned`}>{s.unassigned}</Td>
                    <Td>{s.warm}</Td>
                    <Td good={s.converted > 0}>{s.converted}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {/* Campaigns */}
        <div className="card">
          <div className="px-5 py-4 border-b border-zinc-100"><h2 className="font-semibold">Campaigns</h2></div>
          <table className="w-full text-sm">
            <thead className="text-xs text-zinc-500"><tr className="text-left"><th className="px-5 py-2 font-medium">Campaign</th><Th>Leads</Th><Th>Warm</Th><Th>Won</Th></tr></thead>
            <tbody className="divide-y divide-zinc-100">
              {d?.campaigns.map((c) => (
                <tr key={c.campaign}>
                  <td className="px-5 py-2.5 max-w-[200px] truncate" title={c.campaign}>{c.campaign}
                    {c.in_range > 0 && range !== "all" && <span className="ml-1.5 text-[11px] text-brand-600">+{c.in_range}</span>}</td>
                  <Td strong>{c.total}</Td><Td>{c.warm}</Td><Td good={c.converted > 0}>{c.converted}</Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </div>
      </div>

    </div>
  );
}

function Kpi({ label, value, href, accent = "", action }) {
  return (
    <div className="card p-4 relative hover:border-zinc-300 transition">
      <Link href={href} className="absolute inset-0" aria-label={label} />
      <div className="text-xs font-medium text-zinc-500">{label}</div>
      {value == null ? <Skeleton className="mt-2.5 h-6 w-12" />
        : <div className={`mt-1.5 text-2xl font-semibold tabular-nums tracking-tight ${accent}`}>{value}</div>}
      {action && <div className="relative mt-1">{action}</div>}
    </div>
  );
}
const Th = ({ children }) => <th className="px-3 py-2.5 font-medium text-right">{children}</th>;
function Td({ children, strong, warn, bad, good, href }) {
  const cls = `px-3 py-3 text-right tabular-nums ${strong ? "font-semibold" : ""} ${bad ? "text-rose-600 font-medium" : warn ? "text-amber-600 font-medium" : good ? "text-emerald-600 font-medium" : children ? "text-zinc-700" : "text-zinc-300"}`;
  return <td className={cls}>{href && children ? <Link href={href} className="hover:underline">{children}</Link> : children}</td>;
}
