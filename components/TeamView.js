"use client";
import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { Avatar } from "./Shell";
import { api, toast, fmtDate } from "@/lib/client";
import { BusyButton, Skeleton, Spinner } from "./Feedback";

const STATUS_STYLE = {
  active: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  pending: "bg-amber-50 text-amber-800 ring-amber-200",
  disabled: "bg-zinc-100 text-zinc-500 ring-zinc-200",
};

export default function TeamView({ me }) {
  const [users, setUsers] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const load = useCallback(() => api("/api/users").then((d) => setUsers(d.users)).catch((e) => toast(e.message, "error")), []);
  useEffect(() => { load(); }, [load]);

  async function update(u, body, confirmText, done) {
    if (confirmText && !confirm(confirmText)) return;
    setBusyId(u.id);
    try {
      await api(`/api/users/${u.id}`, { method: "PATCH", body });
      await load();
      toast(done || `${u.name} updated`);
    } catch (e) { toast(e.message, "error"); }
    setBusyId(null);
  }

  const pending = users?.filter((u) => u.status === "pending") || [];
  const managers = users?.filter((u) => u.role === "manager" && u.status === "active") || [];
  const signupUrl = typeof window !== "undefined" ? `${window.location.origin}/signup` : "/signup";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Team</h1>
          <p className="text-sm text-zinc-500 mt-0.5">Approve sign-ups and manage who can see leads</p>
        </div>
        <button className="btn-outline" onClick={() => { navigator.clipboard?.writeText(signupUrl); toast("Sign-up link copied"); }}>
          Copy sign-up link
        </button>
      </div>

      {pending.length > 0 && (
        <div className="card border-amber-200 bg-amber-50/50 p-4">
          <div className="text-sm font-medium text-amber-900 mb-3">{pending.length} waiting for approval</div>
          <div className="space-y-2">
            {pending.map((u) => (
              <div key={u.id} className="flex flex-wrap items-center gap-3 bg-white rounded-lg border border-amber-100 px-3 py-2.5">
                <Avatar name={u.name} />
                <div className="min-w-0 flex-1">
                  <div className="font-medium text-sm">{u.name}</div>
                  <div className="text-xs text-zinc-500">{u.email}{u.phone ? ` · ${u.phone}` : ""} · signed up {fmtDate(u.created_at)}</div>
                </div>
                <BusyButton className="btn-primary py-1.5" busy={busyId === u.id} busyLabel="Approving…"
                  onClick={() => update(u, { status: "active" }, null, `${u.name} approved, they can log in now`)}>Approve</BusyButton>
                <button className="btn-ghost py-1.5 text-rose-600" disabled={busyId === u.id}
                  onClick={() => update(u, { status: "disabled" }, `Reject ${u.name}?`, `${u.name} rejected`)}>Reject</button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm whitespace-nowrap">
            <thead className="bg-zinc-50/80 text-xs text-zinc-500">
              <tr className="text-left">
                <th className="px-5 py-2.5 font-medium">Member</th>
                <th className="px-4 py-2.5 font-medium">Role</th>
                <th className="px-4 py-2.5 font-medium">Reports to</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-4 py-2.5 font-medium text-right">Leads</th>
                <th className="px-4 py-2.5 font-medium">Joined</th>
                <th className="px-5 py-2.5"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {!users ? Array.from({ length: 3 }).map((_, i) => (
                <tr key={i}><td colSpan={7} className="px-5 py-3.5"><div className="flex items-center gap-3"><Skeleton className="size-8 rounded-full" /><div className="space-y-1.5"><Skeleton className="h-3.5 w-32" /><Skeleton className="h-3 w-44" /></div></div></td></tr>
              )) : users.map((u) => (
                <tr key={u.id} className={busyId === u.id ? "opacity-60" : ""}>
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-3">
                      <Avatar name={u.name} />
                      <div>
                        <div className="font-medium">{u.name}{u.id === me.id && <span className="text-zinc-400 font-normal"> (you)</span>}</div>
                        <div className="text-xs text-zinc-500">{u.email}{u.phone ? ` · ${u.phone}` : ""}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <select className="input w-auto py-1 text-xs" value={u.role} disabled={u.id === me.id || busyId === u.id}
                      onChange={(e) => {
                        const r = e.target.value;
                        const msg = r === "admin" ? `Make ${u.name} an admin? Admins see every lead and can manage the team.`
                          : r === "manager" ? `Make ${u.name} a manager? Then set "Reports to: ${u.name}" for the people in their team. They'll see and assign their team's leads.`
                          : u.role === "manager" && u.team_size ? `${u.name} manages ${u.team_size} people. Making them Sales removes that team link.` : null;
                        update(u, { role: r }, msg, `${u.name} is now ${r === "sales" ? "in Sales" : `a${r === "admin" ? "n" : ""} ${r}`}`);
                      }}>
                      <option value="sales">Sales</option><option value="manager">Manager</option><option value="admin">Admin</option>
                    </select>
                    {u.role === "manager" && <div className="text-[11px] text-zinc-500 mt-1">{u.team_size} in team</div>}
                  </td>
                  <td className="px-4 py-3">
                    {u.role === "sales" ? (
                      <select className="input w-auto py-1 text-xs" value={u.manager_id || ""} disabled={busyId === u.id}
                        onChange={(e) => {
                          const mid = e.target.value ? Number(e.target.value) : null;
                          const mName = users.find((x) => x.id === mid)?.name;
                          update(u, { manager_id: mid }, null, mid ? `${u.name} now reports to ${mName}` : `${u.name} no longer reports to a manager`);
                        }}>
                        <option value="">{managers.length ? "Nobody (you)" : "No managers yet"}</option>
                        {managers.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                      </select>
                    ) : <span className="text-zinc-300">—</span>}
                  </td>
                  <td className="px-4 py-3"><span className={`chip capitalize ${STATUS_STYLE[u.status]}`}>{u.status}</span></td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    <Link href={`/leads?assignee=${u.id}`} className="hover:underline text-brand-600">{u.lead_count}</Link>
                  </td>
                  <td className="px-4 py-3 text-zinc-500">{fmtDate(u.created_at)}</td>
                  <td className="px-5 py-3 text-right">
                    {busyId === u.id ? <Spinner className="size-4 text-brand-600 inline" /> : u.id !== me.id && (u.status === "active" ? (
                      <button className="btn-ghost py-1 text-rose-600" onClick={() => {
                        if (!confirm(`Disable ${u.name}? They won't be able to log in.`)) return;
                        const unassign = u.lead_count > 0 && confirm(`Also unassign ${u.name}'s open leads so you can give them to someone else?`);
                        update(u, { status: "disabled", unassignLeads: unassign }, null, `${u.name} disabled`);
                      }}>Disable</button>
                    ) : u.status === "disabled" ? (
                      <button className="btn-ghost py-1" onClick={() => update(u, { status: "active" }, null, `${u.name} enabled`)}>Enable</button>
                    ) : null)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
