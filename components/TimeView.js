"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Avatar } from "./Shell";
import { Skeleton, Spinner } from "./Feedback";
import { fmtMinutes } from "./ActivityTracker";
import { api, toast } from "@/lib/client";

const RANGES = [[7, "7 days"], [14, "14 days"], [30, "30 days"]];
const HOURS = Array.from({ length: 15 }, (_, i) => i + 8); // 8 am – 10 pm
const ONLINE_MS = 5 * 60 * 1000;

const time = (d) => (d ? new Date(d).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }) : "");
const dayLabel = (iso) => new Date(iso + "T00:00:00").toLocaleDateString("en-IN", { weekday: "short" }).slice(0, 2);
const dateLabel = (iso) => new Date(iso + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short", weekday: "short" });

export default function TimeView({ me }) {
  const [days, setDays] = useState(7);
  const [d, setD] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    return api(`/api/activity?days=${days}`).then(setD).catch((e) => toast(e.message, "error")).finally(() => setLoading(false));
  }, [days]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { const t = setInterval(() => load(), 60_000); return () => clearInterval(t); }, [load]);

  const people = d?.people || [];
  const todayTotal = (p) => (p.today ? p.today.active + p.today.call : 0);
  const online = people.filter((p) => p.today?.last_at && Date.now() - new Date(p.today.last_at).getTime() < ONLINE_MS);
  const workedToday = people.filter((p) => todayTotal(p) > 0);
  const teamToday = people.reduce((s, p) => s + todayTotal(p), 0);
  const maxDay = Math.max(60, ...people.flatMap((p) => Object.values(p.days).map((x) => x.active + x.call)));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
            Time in CRM {loading && d && <Spinner className="size-4 text-zinc-400" />}
          </h1>
          <p className="text-sm text-zinc-500 mt-0.5">
            {me.role === "manager" ? "How much time you and your team spend working each day" : "How much time each person spends working each day"}
          </p>
        </div>
        <div className="inline-flex rounded-lg bg-zinc-200/60 p-0.5">
          {RANGES.map(([k, l]) => (
            <button key={k} onClick={() => setDays(k)}
              className={`px-3 py-1.5 text-sm font-medium rounded-md transition ${days === k ? "bg-white shadow-sm text-zinc-900" : "text-zinc-600"}`}>{l}</button>
          ))}
        </div>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Stat label="Online now" value={d ? online.length : null} accent="text-emerald-600" sub={online.slice(0, 3).map((p) => p.name.split(" ")[0]).join(", ")} />
        <Stat label="Worked today" value={d ? `${workedToday.length}/${people.length}` : null} />
        <Stat label="Team time today" value={d ? fmtMinutes(teamToday) : null} />
        <Stat label="Avg per person today" value={d ? fmtMinutes(workedToday.length ? teamToday / workedToday.length : 0) : null} />
      </div>

      {/* Table */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-zinc-50/80 text-xs text-zinc-500">
              <tr className="text-left">
                <th className="px-5 py-2.5 font-medium">Member</th>
                <th className="px-4 py-2.5 font-medium">Today</th>
                <th className="px-4 py-2.5 font-medium whitespace-nowrap">Started → last seen</th>
                <th className="px-4 py-2.5 font-medium">Today by hour <span className="font-normal text-zinc-400">(8am–10pm)</span></th>
                <th className="px-4 py-2.5 font-medium whitespace-nowrap">Last {days} days</th>
                <th className="px-4 py-2.5 font-medium text-right whitespace-nowrap">Avg / day</th>
                <th className="px-5 py-2.5 font-medium text-right whitespace-nowrap">Today's work</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {!d ? Array.from({ length: 4 }).map((_, i) => (
                <tr key={i}><td colSpan={7} className="px-5 py-4"><div className="flex items-center gap-3"><Skeleton className="size-8 rounded-full" /><Skeleton className="h-4 w-40" /><Skeleton className="h-4 flex-1" /></div></td></tr>
              )) : people.length === 0 ? (
                <tr><td colSpan={7} className="px-5 py-10 text-center text-zinc-500">No one to show yet.</td></tr>
              ) : people.map((p) => {
                const t = p.today;
                const isOnline = t?.last_at && Date.now() - new Date(t.last_at).getTime() < ONLINE_MS;
                const maxHour = Math.max(60, ...HOURS.map((h) => Number(t?.by_hour?.[h] || 0)));
                return (
                  <tr key={p.id} className="align-middle">
                    <td className="px-5 py-3.5">
                      <Link href={`/leads?assignee=${p.id}`} className="flex items-center gap-2.5 group">
                        <span className="relative"><Avatar name={p.name} />
                          {isOnline && <span className="absolute -right-0.5 -bottom-0.5 size-3 rounded-full bg-emerald-500 ring-2 ring-white" title="Online now" />}
                        </span>
                        <span className="min-w-0">
                          <span className="block font-medium group-hover:text-brand-600 whitespace-nowrap">{p.name}</span>
                          <span className="block text-xs text-zinc-500">{isOnline ? <span className="text-emerald-600">Online now</span> : <span className="capitalize">{p.role}</span>}</span>
                        </span>
                      </Link>
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <div className={`text-base font-semibold tabular-nums ${todayTotal(p) ? "" : "text-zinc-300"}`}>{todayTotal(p) ? fmtMinutes(todayTotal(p)) : "–"}</div>
                      {t && <div className="text-[11px] text-zinc-500 tabular-nums">{fmtMinutes(t.active)} in CRM · {fmtMinutes(t.call)} calls</div>}
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap text-zinc-600 tabular-nums">
                      {t?.first_at ? <>{time(t.first_at)} <span className="text-zinc-400">→</span> {time(t.last_at)}</> : <span className="text-zinc-300">Not started</span>}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-end gap-[3px] h-8" title="Minutes active in each hour">
                        {HOURS.map((h) => {
                          const m = Number(t?.by_hour?.[h] || 0);
                          return <div key={h} className={`w-2.5 rounded-sm ${m ? "bg-brand-500" : "bg-zinc-100"}`}
                            style={{ height: `${m ? Math.max(12, (m / maxHour) * 100) : 12}%` }}
                            title={`${h % 12 || 12}${h < 12 ? "am" : "pm"}: ${m} min`} />;
                        })}
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-end gap-1 h-10">
                        {d.dates.map((iso) => {
                          const x = p.days[iso]; const m = x ? x.active + x.call : 0;
                          const isToday = iso === d.today;
                          return (
                            <div key={iso} className="flex flex-col items-center gap-0.5" title={`${dateLabel(iso)}: ${fmtMinutes(m)}`}>
                              <div className={`${days > 14 ? "w-1.5" : "w-3"} rounded-sm ${m ? (isToday ? "bg-emerald-500" : "bg-brand-400") : "bg-zinc-100"}`}
                                style={{ height: `${m ? Math.max(8, (m / maxDay) * 30) : 4}px` }} />
                              {days <= 7 && <span className={`text-[9px] ${isToday ? "text-emerald-600 font-semibold" : "text-zinc-400"}`}>{dayLabel(iso)}</span>}
                            </div>
                          );
                        })}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-right tabular-nums whitespace-nowrap">{p.avg ? fmtMinutes(p.avg) : <span className="text-zinc-300">–</span>}</td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap text-xs text-zinc-600">
                      <div><b className="text-zinc-900 tabular-nums">{p.calls_today}</b> calls / msgs</div>
                      <div><b className="text-zinc-900 tabular-nums">{p.updates_today}</b> updates</div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      
    </div>
  );
}

function Stat({ label, value, sub, accent = "" }) {
  return (
    <div className="card p-4">
      <div className="text-xs font-medium text-zinc-500">{label}</div>
      {value == null ? <Skeleton className="mt-2.5 h-6 w-14" /> : <div className={`mt-1.5 text-2xl font-semibold tabular-nums tracking-tight ${accent}`}>{value}</div>}
      {sub ? <div className="text-xs text-zinc-500 mt-0.5 truncate">{sub}</div> : null}
    </div>
  );
}
