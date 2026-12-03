"use client";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import Icon from "./icons";
import { Spinner } from "./Feedback";
import { api, toast } from "@/lib/client";

/**
 * "Lead alerts": browser push notifications so a rep's phone buzzes when a lead is assigned to them.
 * state: loading | unsupported | ios-install | denied | off | on
 */
const Ctx = createContext(null);
export const useLeadAlerts = () => useContext(Ctx);

const DISMISS_KEY = "lead-alerts-banner-dismissed";

function urlBase64ToUint8Array(base64) {
  const pad = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}
const isIOS = () => /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isStandalone = () => window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone === true;

async function saveSubscription(sub) {
  await api("/api/push/subscribe", { method: "POST", body: { subscription: sub.toJSON() }, silent: true });
}

export function LeadAlertsProvider({ children }) {
  const [state, setState] = useState("loading");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
      if (!supported) return setState(isIOS() && !isStandalone() ? "ios-install" : "unsupported");
      try {
        const reg = await navigator.serviceWorker.register("/sw.js");
        if (Notification.permission === "denied") return setState("denied");
        const sub = await reg.pushManager.getSubscription();
        if (sub && Notification.permission === "granted") {
          saveSubscription(sub).catch(() => {}); // re-link this phone to whoever is logged in now
          setState("on");
        } else setState("off");
      } catch {
        setState("unsupported");
      }
    })();
  }, []);

  const turnOn = useCallback(async () => {
    setBusy(true);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        setState(perm === "denied" ? "denied" : "off");
        if (perm === "denied") toast("Notifications are blocked. Allow them in your browser's site settings.", "error");
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const { publicKey } = await api("/api/push/key", { silent: true });
      let sub = await reg.pushManager.getSubscription();
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey) });
      await saveSubscription(sub);
      setState("on");
      const r = await api("/api/push/test", { method: "POST", silent: true }).catch(() => null);
      toast(r?.sent ? "Lead alerts are on. You should feel a test buzz now" : "Lead alerts are on");
    } catch (e) {
      toast(e.message || "Couldn't turn on alerts on this device", "error");
    } finally {
      setBusy(false);
    }
  }, []);

  const turnOff = useCallback(async () => {
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await api("/api/push/subscribe", { method: "DELETE", body: { endpoint: sub.endpoint }, silent: true }).catch(() => {});
        await sub.unsubscribe();
      }
      setState("off");
      toast("Lead alerts turned off on this device");
    } finally {
      setBusy(false);
    }
  }, []);

  const sendTest = useCallback(async () => {
    setBusy(true);
    try {
      const r = await api("/api/push/test", { method: "POST" });
      toast(r.sent ? "Test alert sent. Check your notifications" : "No device received it. Try turning alerts off and on again", r.sent ? "success" : "error");
    } catch (e) { toast(e.message, "error"); }
    setBusy(false);
  }, []);

  return <Ctx.Provider value={{ state, busy, turnOn, turnOff, sendTest }}>{children}</Ctx.Provider>;
}

/** Banner at the top of the app until alerts are on (or dismissed). */
export function LeadAlertsBanner() {
  const ctx = useLeadAlerts();
  const [dismissed, setDismissed] = useState(true);
  useEffect(() => { try { setDismissed(localStorage.getItem(DISMISS_KEY) === "1"); } catch { setDismissed(false); } }, []);
  if (!ctx || dismissed) return null;
  const { state, busy, turnOn } = ctx;
  if (!["off", "ios-install"].includes(state)) return null;
  const dismiss = () => { setDismissed(true); try { localStorage.setItem(DISMISS_KEY, "1"); } catch {} };

  return (
    <div className="mb-5 card border-brand-200 bg-gradient-to-r from-brand-50 to-white p-4 flex items-start sm:items-center gap-3.5">
      <div className="size-10 shrink-0 rounded-xl bg-brand-600 text-white grid place-items-center text-lg">🔔</div>
      <div className="flex-1 min-w-0">
        <div className="font-semibold text-sm">Get a buzz when a new lead is yours</div>
        {state === "ios-install" ? (
          <p className="text-sm text-zinc-600 mt-0.5">
            On iPhone: tap the <b>Share</b> button → <b>Add to Home Screen</b>, open the app from your home screen, then turn on alerts here.
          </p>
        ) : (
          <p className="text-sm text-zinc-600 mt-0.5">Your phone will notify you the moment a lead is assigned to you. Tap it to call.</p>
        )}
      </div>
      {state === "off" && (
        <button className="btn-primary shrink-0" onClick={turnOn} disabled={busy}>
          {busy ? <><Spinner /> Turning on…</> : "Turn on"}
        </button>
      )}
      <button className="btn-ghost p-1.5 shrink-0 text-zinc-400" onClick={dismiss} aria-label="Dismiss"><Icon name="x" /></button>
    </div>
  );
}

/** Compact control for the sidebar (desktop) and header (mobile). */
export function LeadAlertsControl({ compact = false }) {
  const ctx = useLeadAlerts();
  const [open, setOpen] = useState(false);
  if (!ctx || ctx.state === "loading" || ctx.state === "unsupported") return null;
  const { state, busy, turnOn, turnOff, sendTest } = ctx;
  const on = state === "on";

  const label = on ? "Lead alerts on" : state === "denied" ? "Alerts blocked" : state === "ios-install" ? "Alerts: add to Home Screen" : "Lead alerts off";

  return (
    <div className="relative">
      <button onClick={() => (state === "off" ? turnOn() : setOpen((o) => !o))} disabled={busy}
        className={compact ? `btn-ghost px-2 relative ${on ? "text-brand-600" : "text-zinc-500"}` : `w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition ${on ? "text-brand-700 bg-brand-50" : "text-zinc-600 hover:bg-zinc-50"}`}
        aria-label={label} title={label}>
        {busy ? <Spinner className="size-[18px]" /> : <span className="text-[16px] leading-none">{on ? "🔔" : "🔕"}</span>}
        {!compact && <span className="flex-1 text-left">{label}</span>}
        {!compact && !on && state === "off" && <span className="text-xs text-brand-600">Turn on</span>}
        {compact && !on && state === "off" && <span className="absolute top-1 right-1 size-2 rounded-full bg-rose-500" />}
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className={`absolute z-50 w-64 rounded-xl border border-zinc-200 bg-white shadow-lg p-3 text-sm ${compact ? "right-0 top-11" : "left-0 bottom-12"}`}>
            {on && (
              <>
                <p className="text-zinc-600 mb-2.5">This device buzzes when a lead is assigned to you.</p>
                <div className="flex gap-2">
                  <button className="btn-outline py-1.5 flex-1" onClick={() => { setOpen(false); sendTest(); }}>Send test</button>
                  <button className="btn-ghost py-1.5 text-rose-600" onClick={() => { setOpen(false); turnOff(); }}>Turn off</button>
                </div>
              </>
            )}
            {state === "denied" && (
              <p className="text-zinc-600">Notifications are blocked for this site. Open your browser's <b>site settings</b> (the 🔒 next to the address), allow <b>Notifications</b>, then reload.</p>
            )}
            {state === "ios-install" && (
              <p className="text-zinc-600">On iPhone, alerts only work from the home-screen app: tap <b>Share</b> → <b>Add to Home Screen</b>, then open it from there.</p>
            )}
          </div>
        </>
      )}
    </div>
  );
}
