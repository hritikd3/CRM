"use client";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { api } from "@/lib/client";

/**
 * Counts time spent working in the CRM.
 * - Active minute: the tab is on screen AND the person clicked, typed, scrolled or touched in the last 3 minutes.
 *   An idle tab left open does not count. Several open tabs never count twice (the server dedupes per minute).
 * - Call time: after tapping Call or WhatsApp the phone leaves the CRM. When they come back, the time away
 *   is credited as call time (max 8 minutes per call, so a forgotten phone can't inflate it).
 */
const IDLE_AFTER_MS = 3 * 60 * 1000;
const CALL_KEY = "crm-call-started-at";
const Ctx = createContext(null);
export const useTodayTime = () => useContext(Ctx);

/** Call this when someone taps Call / WhatsApp. */
export function markCallStart() {
  try { localStorage.setItem(CALL_KEY, String(Date.now())); } catch {}
}

export function fmtMinutes(m) {
  const n = Math.round(m || 0);
  if (!n) return "0m";
  const h = Math.floor(n / 60), r = n % 60;
  return h ? `${h}h ${String(r).padStart(2, "0")}m` : `${r}m`;
}

export function ActivityTracker({ children }) {
  const [today, setToday] = useState(null); // { active_minutes, call_minutes, first_at }
  const lastInteract = useRef(Date.now());

  useEffect(() => {
    let stopped = false;
    const update = (r) => { if (!stopped && r && typeof r.active_minutes === "number") setToday(r); };
    const ping = (body) => api("/api/activity/ping", { method: "POST", body, silent: true }).then(update).catch(() => {});

    api("/api/activity/ping", { silent: true }).then(update).catch(() => {});

    let lastMove = 0;
    const touch = () => { lastInteract.current = Date.now(); };
    const move = () => { const n = Date.now(); if (n - lastMove > 10_000) { lastMove = n; touch(); } };
    const events = ["pointerdown", "keydown", "touchstart", "wheel", "scroll"];
    events.forEach((e) => window.addEventListener(e, touch, { passive: true, capture: true }));
    window.addEventListener("mousemove", move, { passive: true });

    const isActive = () => document.visibilityState === "visible" && Date.now() - lastInteract.current < IDLE_AFTER_MS;

    // Credit call time when coming back from the phone dialler / WhatsApp
    const creditCall = () => {
      let started = 0;
      try { started = Number(localStorage.getItem(CALL_KEY)) || 0; } catch {}
      if (!started) return;
      const away = Date.now() - started;
      try { localStorage.removeItem(CALL_KEY); } catch {}
      if (away < 45_000 || away > 6 * 60 * 60 * 1000) return; // too short to be a call, or stale
      ping({ callMinutes: Math.min(8, Math.round(away / 60000)) });
    };
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      touch();
      creditCall();
    };
    document.addEventListener("visibilitychange", onVisible);

    // First minute counts as soon as the app opens; then once a minute while active
    if (isActive()) ping({ active: true });
    creditCall();
    const t = setInterval(() => { if (isActive()) ping({ active: true }); }, 60_000);

    return () => {
      stopped = true;
      clearInterval(t);
      events.forEach((e) => window.removeEventListener(e, touch, { capture: true }));
      window.removeEventListener("mousemove", move);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  return <Ctx.Provider value={today}>{children}</Ctx.Provider>;
}

/** Small "⏱ 2h 14m today" pill. */
export function TodayTimer({ className = "" }) {
  const t = useTodayTime();
  if (!t) return null;
  const total = (t.active_minutes || 0) + (t.call_minutes || 0);
  return (
    <span className={`inline-flex items-center gap-1 rounded-full bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 px-2 py-0.5 text-[11px] font-semibold tabular-nums whitespace-nowrap ${className}`}
      title={`Today: ${fmtMinutes(t.active_minutes)} active in the CRM + ${fmtMinutes(t.call_minutes)} on calls/WhatsApp`}>
      ⏱ {fmtMinutes(total)} <span className="font-normal text-emerald-600 hidden sm:inline">today</span>
    </span>
  );
}
