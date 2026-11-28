"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import Icon from "./icons";
import { Skeleton } from "./Feedback";
import { api } from "@/lib/client";
import { fillTemplate, waLink } from "@/lib/whatsapp";

let cache = null; // templates are shared by every lead, so load them once per page

export function useTemplates() {
  const [data, setData] = useState(cache);
  useEffect(() => {
    if (cache) return;
    api("/api/templates", { silent: true }).then((d) => { cache = d; setData(d); }).catch(() => setData({ templates: [], company: "" }));
  }, []);
  return data;
}
export function clearTemplateCache() { cache = null; }

/**
 * Panel shown under the Call / WhatsApp buttons: pick a ready message (already filled with the
 * lead's name) and WhatsApp opens with it typed in. The rep can still edit it before sending.
 */
export default function WhatsAppPicker({ lead, user, onSent, onClose }) {
  const data = useTemplates();

  function open(text, templateName) {
    window.open(waLink(lead.phone, text), "_blank", "noopener,noreferrer");
    onSent?.(templateName);
    onClose?.();
  }

  return (
    <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-2.5 animate-[fadein_.15s_ease-out]">
      <style>{`@keyframes fadein{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:none}}`}</style>
      <div className="flex items-center justify-between px-1.5 pb-2">
        <span className="text-xs font-semibold text-emerald-800">Choose a message. It opens in WhatsApp ready to send</span>
        <button className="text-emerald-700 hover:text-emerald-900 p-0.5" onClick={onClose} aria-label="Close"><Icon name="x" className="size-4" /></button>
      </div>
      <div className="space-y-1.5 max-h-[340px] overflow-y-auto">
        {!data ? [0, 1, 2].map((i) => <Skeleton key={i} className="h-16 w-full" />) : data.templates.map((t) => {
          const text = fillTemplate(t.body, { lead, user, company: data.company });
          return (
            <button key={t.id} onClick={() => open(text, t.name)}
              className="group w-full text-left rounded-lg bg-white border border-zinc-200 px-3 py-2.5 hover:border-emerald-400 hover:shadow-sm transition">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium text-zinc-900">{t.name}</span>
                <span className="text-xs font-medium text-emerald-700 opacity-70 group-hover:opacity-100 inline-flex items-center gap-1">
                  Send <Icon name="chevronRight" className="size-3.5" />
                </span>
              </div>
              <p className="mt-1 text-xs text-zinc-600 whitespace-pre-line line-clamp-3">{text}</p>
            </button>
          );
        })}
      </div>
      <div className="flex items-center justify-between px-1.5 pt-2 text-xs">
        <button className="font-medium text-emerald-800 hover:underline" onClick={() => open("", "")}>Open chat without a message</button>
        {user.role === "admin" && <Link href="/settings#whatsapp" className="text-zinc-500 hover:text-zinc-800 hover:underline">Edit messages</Link>}
      </div>
    </div>
  );
}
