"use client";
import { useEffect, useRef, useState } from "react";
import Icon from "./icons";
import { onLoading } from "@/lib/client";

/** Thin animated bar at the very top while any request is running (appears after 150ms, so quick calls don't flicker). */
export function TopLoader() {
  const [show, setShow] = useState(false);
  const timer = useRef();
  useEffect(() => onLoading((busy) => {
    clearTimeout(timer.current);
    if (busy) timer.current = setTimeout(() => setShow(true), 150);
    else setShow(false);
  }), []);
  return (
    <div className={`fixed top-0 inset-x-0 z-[100] h-[3px] overflow-hidden pointer-events-none transition-opacity duration-300 ${show ? "opacity-100" : "opacity-0"}`}>
      <div className="h-full w-1/3 bg-brand-600 rounded-r-full animate-[toploader_1.1s_ease-in-out_infinite]" />
      <style>{`@keyframes toploader{0%{transform:translateX(-100%)}100%{transform:translateX(300%)}}`}</style>
    </div>
  );
}

const TOAST_STYLE = {
  success: { icon: "check", cls: "bg-zinc-900 text-white", iconCls: "text-emerald-400" },
  error: { icon: "x", cls: "bg-rose-600 text-white", iconCls: "text-white" },
  info: { icon: "sparkles", cls: "bg-zinc-900 text-white", iconCls: "text-brand-100" },
};

/** Stacked toasts, bottom-center. Trigger with toast("Saved") / toast("Oops", "error") from lib/client. */
export function Toaster() {
  const [items, setItems] = useState([]);
  useEffect(() => {
    const on = (e) => {
      const t = e.detail;
      setItems((list) => [...list.slice(-2), t]);
      setTimeout(() => setItems((list) => list.filter((x) => x.id !== t.id)), t.type === "error" ? 5000 : 3000);
    };
    window.addEventListener("crm-toast", on);
    return () => window.removeEventListener("crm-toast", on);
  }, []);
  return (
    <div className="fixed bottom-20 md:bottom-6 inset-x-0 z-[100] flex flex-col items-center gap-2 pointer-events-none px-4">
      {items.map((t) => {
        const s = TOAST_STYLE[t.type] || TOAST_STYLE.success;
        return (
          <div key={t.id} role="status"
            className={`pointer-events-auto flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm shadow-lg max-w-md animate-[toastin_.2s_ease-out] ${s.cls}`}>
            <Icon name={s.icon} className={`size-4 shrink-0 ${s.iconCls}`} strokeWidth={2.2} /> {t.message}
          </div>
        );
      })}
      <style>{`@keyframes toastin{from{transform:translateY(8px);opacity:0}to{transform:none;opacity:1}}`}</style>
    </div>
  );
}

export function Spinner({ className = "size-4" }) {
  return (
    <svg className={`animate-spin ${className}`} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity=".25" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

/** Button that shows a spinner + busy label while `busy`. */
export function BusyButton({ busy, busyLabel, children, className = "btn-primary", disabled, ...rest }) {
  return (
    <button className={className} disabled={busy || disabled} aria-busy={busy} {...rest}>
      {busy ? <><Spinner /> {busyLabel || children}</> : children}
    </button>
  );
}

/** Grey shimmer block for skeleton screens. */
export function Skeleton({ className = "" }) {
  return <div className={`rounded-md bg-zinc-200/70 animate-pulse ${className}`} />;
}
