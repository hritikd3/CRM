"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import Icon from "./icons";
import LogoutButton from "./LogoutButton";
import Logo from "./Logo";
import { LeadAlertsProvider, LeadAlertsBanner, LeadAlertsControl } from "./LeadAlerts";
import { ActivityTracker, TodayTimer } from "./ActivityTracker";

export default function Shell({ user, children }) {
  const path = usePathname();
  const admin = user.role === "admin";
  const manager = user.role === "manager";
  const nav = admin
    ? [
        { href: "/dashboard", label: "Dashboard", icon: "chart" },
        { href: "/leads", label: "Leads", icon: "inbox" },
        { href: "/meetings", label: "Meetings", icon: "calendar" },
        { href: "/time", label: "Time", icon: "clock" },
        { href: "/team", label: "Team", icon: "users" },
        { href: "/settings", label: "Settings", icon: "cog" },
      ]
    : manager
    ? [
        { href: "/dashboard", label: "My team", icon: "chart" },
        { href: "/leads", label: "Leads", icon: "inbox" },
        { href: "/meetings", label: "Meetings", icon: "calendar" },
        { href: "/time", label: "Time", icon: "clock" },
      ]
    : [
        { href: "/leads", label: "My leads", icon: "inbox" },
        { href: "/meetings", label: "Meetings", icon: "calendar" },
      ];
  const bottomNav = nav.length > 1;

  return (
    <LeadAlertsProvider>
    <ActivityTracker>
    <div className="min-h-dvh md:pl-60">
      {/* Desktop sidebar */}
      <aside className="hidden md:flex fixed inset-y-0 left-0 w-60 flex-col border-r border-zinc-200 bg-white">
        <div className="h-16 flex items-center gap-2.5 px-5 border-b border-zinc-100">
          <Logo size={32} />
        </div>
        <nav className="flex-1 p-3 space-y-0.5">
          {nav.map((n) => {
            const active = path.startsWith(n.href);
            return (
              <Link key={n.href} href={n.href}
                className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ${active ? "bg-brand-50 text-brand-700" : "text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900"}`}>
                <Icon name={n.icon} className="size-[18px]" /> {n.label}
              </Link>
            );
          })}
        </nav>
        <div className="p-3 border-t border-zinc-100">
          <div className="mb-1"><LeadAlertsControl /></div>
          <div className="flex items-center gap-3 px-2 py-2">
            <Avatar name={user.name} />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium truncate">{user.name}</div>
              <div className="flex items-center gap-1.5 mt-0.5"><span className="text-xs text-zinc-500 capitalize">{user.role}</span><TodayTimer /></div>
            </div>
          </div>
          <LogoutButton className="btn-ghost w-full justify-start text-zinc-500" />
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="md:hidden sticky top-0 z-30 h-14 flex items-center justify-between px-4 bg-white/90 backdrop-blur border-b border-zinc-200">
        <Logo size={28} />
        <div className="flex items-center gap-1">
          <TodayTimer className="mr-0.5" />
          <LeadAlertsControl compact />
          <Avatar name={user.name} small />
          <LogoutButton className="btn-ghost px-2" label="" />
        </div>
      </header>

      <main className={`mx-auto max-w-[1400px] px-4 md:px-8 py-5 md:py-8 ${bottomNav ? "pb-24 md:pb-8" : ""}`}><LeadAlertsBanner />{children}</main>

      {/* Mobile bottom nav (admin has several sections) */}
      {bottomNav && (
        <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-zinc-200 grid pb-[env(safe-area-inset-bottom)]"
          style={{ gridTemplateColumns: `repeat(${nav.length}, minmax(0, 1fr))` }}>
          {nav.map((n) => {
            const active = path.startsWith(n.href);
            return (
              <Link key={n.href} href={n.href} className={`flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium ${active ? "text-brand-600" : "text-zinc-500"}`}>
                <Icon name={n.icon} className="size-5" /> {n.label}
              </Link>
            );
          })}
        </nav>
      )}
    </div>
    </ActivityTracker>
    </LeadAlertsProvider>
  );
}

export function Avatar({ name = "", small }) {
  const initials = name.split(" ").filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  const hue = [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 0);
  return (
    <div className={`${small ? "size-7 text-[11px]" : "size-8 text-xs"} rounded-full grid place-items-center font-semibold shrink-0`}
      style={{ background: `hsl(${hue} 70% 93%)`, color: `hsl(${hue} 45% 35%)` }}>
      {initials || "?"}
    </div>
  );
}
