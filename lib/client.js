"use client";
/* ---------- global loading state (drives the top progress bar) ---------- */
let pending = 0;
const loadingListeners = new Set();
function bump(d) {
  pending = Math.max(0, pending + d);
  loadingListeners.forEach((fn) => fn(pending > 0));
}
export function onLoading(fn) {
  loadingListeners.add(fn);
  fn(pending > 0);
  return () => loadingListeners.delete(fn);
}

/* ---------- toasts ---------- */
export function toast(message, type = "success") {
  if (typeof window === "undefined" || !message) return;
  window.dispatchEvent(new CustomEvent("crm-toast", { detail: { message, type, id: Math.random() } }));
}

/**
 * JSON fetch helper. Shows the top loading bar unless `silent` (used for background polling).
 */
export async function api(url, { method = "GET", body, silent = false } = {}) {
  if (!silent) bump(1);
  try {
    const res = await fetch(url, {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && typeof window !== "undefined" && !url.startsWith("/api/auth")) window.location.href = "/login";
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    return data;
  } catch (e) {
    if (e instanceof TypeError) throw new Error("Network problem. Check your connection and try again.");
    throw e;
  } finally {
    if (!silent) bump(-1);
  }
}

export function timeAgo(d) {
  if (!d) return "";
  const s = Math.round((Date.now() - new Date(d).getTime()) / 1000);
  const abs = Math.abs(s);
  const fmt = (n, u) => `${n}${u}`;
  let out;
  if (abs < 45) out = "just now";
  else if (abs < 3600) out = fmt(Math.round(abs / 60), "m");
  else if (abs < 86400) out = fmt(Math.round(abs / 3600), "h");
  else if (abs < 86400 * 30) out = fmt(Math.round(abs / 86400), "d");
  else return fmtDate(d);
  if (out === "just now") return out;
  return s >= 0 ? `${out} ago` : `in ${out}`;
}

export function fmtDate(d, withTime = false) {
  if (!d) return "";
  return new Date(d).toLocaleString("en-IN", {
    day: "numeric", month: "short",
    ...(new Date(d).getFullYear() !== new Date().getFullYear() ? { year: "numeric" } : {}),
    ...(withTime ? { hour: "numeric", minute: "2-digit" } : {}),
  });
}

/** Friendly follow-up label: "Today 4:00 pm", "Tomorrow 11:00 am", "28 Nov 3:00 pm" */
export function fmtFollowUp(d) {
  if (!d) return "";
  const date = new Date(d);
  const t = date.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
  const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(date) - day(new Date())) / 86400000);
  if (diff === 0) return `Today ${t}`;
  if (diff === 1) return `Tomorrow ${t}`;
  if (diff === -1) return `Yesterday ${t}`;
  return `${fmtDate(date)} ${t}`;
}

export function toLocalInput(d) {
  if (!d) return "";
  const x = new Date(d);
  const pad = (n) => String(n).padStart(2, "0");
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}T${pad(x.getHours())}:${pad(x.getMinutes())}`;
}

export function fmtPhone(p) {
  const d = String(p || "").replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("91")) return `+91 ${d.slice(2, 7)} ${d.slice(7)}`;
  if (d.length === 10) return `${d.slice(0, 5)} ${d.slice(5)}`;
  return p || "";
}

export const phoneDigits = (p) => String(p || "").replace(/\D/g, "");
