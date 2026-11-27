import { useId } from "react";

const APP = process.env.NEXT_PUBLIC_APP_NAME || "Lead Desk";

/** The app mark: rising graph with an arrow. `size` in px. */
export function LogoMark({ size = 32, className = "" }) {
  const simple = size < 28; // drop the faint bars at small sizes so it stays crisp
  const gid = `logo-bg-${useId().replace(/:/g, "")}`; // unique per instance (a hidden copy can't break the others)
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className={`shrink-0 ${className}`} aria-hidden="true">
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#6366f1" />
          <stop offset="1" stopColor="#4338ca" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="15" fill={`url(#${gid})`} />
      {!simple && (
        <g fill="#fff" opacity=".22">
          <rect x="13" y="38" width="7" height="13" rx="2" />
          <rect x="25" y="32" width="7" height="19" rx="2" />
          <rect x="37" y="26" width="7" height="25" rx="2" />
        </g>
      )}
      <g fill="none" stroke="#fff" strokeWidth={simple ? 6.5 : 5.5} strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 40 L24 29 L32 35 L48 18" />
        <path d="M38 17 L49 17 L49 28" />
      </g>
    </svg>
  );
}

/** Mark + app name. */
export default function Logo({ size = 32, textClass = "font-semibold tracking-tight" }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <LogoMark size={size} />
      <span className={textClass}>{APP}</span>
    </span>
  );
}
