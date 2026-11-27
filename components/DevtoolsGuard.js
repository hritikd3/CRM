"use client";
import { useEffect } from "react";

/**
 * Deterrent only: blocks right-click "Inspect" and the common DevTools / view-source shortcuts.
 * It cannot truly stop a determined person (browser menu, disabling JS, etc.) — real protection
 * is on the server, where every API checks who is logged in and what they may see.
 * Off during `npm run dev` so you can still debug. Turn off in production with NEXT_PUBLIC_BLOCK_DEVTOOLS=false.
 */
export default function DevtoolsGuard() {
  useEffect(() => {
    const enabled = process.env.NODE_ENV === "production" && process.env.NEXT_PUBLIC_BLOCK_DEVTOOLS !== "false";
    if (!enabled) return;

    const isEditable = (el) => el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));

    // Right-click: blocked on the page, but still allowed inside text boxes so people can paste.
    const onContext = (e) => { if (!isEditable(e.target)) e.preventDefault(); };

    const onKey = (e) => {
      const k = (e.key || "").toLowerCase();
      const ctrlOrCmd = e.ctrlKey || e.metaKey;
      const block =
        k === "f12" ||
        (ctrlOrCmd && e.shiftKey && ["i", "j", "c", "k"].includes(k)) || // DevTools panels (Windows/Linux, Firefox)
        (e.metaKey && e.altKey && ["i", "j", "c", "u"].includes(k)) ||   // DevTools / source (Mac)
        (ctrlOrCmd && k === "u");                                         // View source
      if (block) { e.preventDefault(); e.stopPropagation(); }
    };

    document.addEventListener("contextmenu", onContext);
    window.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("contextmenu", onContext);
      window.removeEventListener("keydown", onKey, true);
    };
  }, []);
  return null;
}
