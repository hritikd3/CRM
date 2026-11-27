export const STATUSES = [
  { key: "new", label: "New", color: "bg-sky-50 text-sky-700 ring-sky-200", dot: "bg-sky-500" },
  { key: "contacted", label: "Contacted", color: "bg-indigo-50 text-indigo-700 ring-indigo-200", dot: "bg-indigo-500" },
  { key: "not_reachable", label: "Not reachable", color: "bg-zinc-100 text-zinc-700 ring-zinc-200", dot: "bg-zinc-400" },
  { key: "follow_up", label: "Follow-up", color: "bg-amber-50 text-amber-800 ring-amber-200", dot: "bg-amber-500" },
  { key: "interested", label: "Interested", color: "bg-violet-50 text-violet-700 ring-violet-200", dot: "bg-violet-500" },
  { key: "converted", label: "Converted", color: "bg-emerald-50 text-emerald-700 ring-emerald-200", dot: "bg-emerald-500" },
  { key: "not_interested", label: "Not interested", color: "bg-rose-50 text-rose-700 ring-rose-200", dot: "bg-rose-500" },
  { key: "junk", label: "Junk / Invalid", color: "bg-stone-100 text-stone-600 ring-stone-200", dot: "bg-stone-400" },
];
export const STATUS_KEYS = STATUSES.map((s) => s.key);
export const statusMeta = (k) => STATUSES.find((s) => s.key === k) || STATUSES[0];

// Columns the CRM shows elsewhere; everything else in the sheet row is shown as "Form answers".
export const SYSTEM_COLUMNS = new Set([
  "id", "created_time", "ad_id", "ad_name", "adset_id", "adset_name", "campaign_id",
  "campaign_name", "form_id", "form_name", "is_organic", "platform", "full_name",
  "phone_number", "email", "lead_status",
]);

export function prettyLabel(key) {
  let s = String(key).replace(/_+/g, " ").replace(/\s+,/g, ",").trim();
  s = s.replace(/\s*\?\s*$/, "?");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function prettyValue(v) {
  return String(v ?? "").replace(/_/g, " ").trim();
}

// Manual tracking columns the team used in the sheet before the CRM. Shown as "Earlier notes from sheet".
export const SHEET_NOTE_COLUMNS = [
  "Follow up date", "Total phone call", "What They Said",
  "Follow Up 1", "Follow Up 2", "Follow Up 3", "Follow Up 4", "Follow Up 5",
];

/** "[site.com](https://site.com)" -> { text, href }. Plain URLs/domains also become links. */
export function parseLink(v) {
  const s = String(v ?? "").trim();
  const md = s.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
  if (md) return { text: md[1], href: md[2] };
  if (/^https?:\/\//i.test(s)) return { text: s.replace(/^https?:\/\//i, "").replace(/\/$/, ""), href: s };
  if (/^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(s)) return { text: s, href: `https://${s}` };
  return null;
}
