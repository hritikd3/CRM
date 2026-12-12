/** Expert-call booking: settings defaults, time helpers and the WhatsApp message. Safe for server and browser. */
import { fillTemplate } from "./whatsapp";

export const MEETING_VARS = [
  { key: "first_name", label: "Client's first name" },
  { key: "expert", label: "Expert's name" },
  { key: "date", label: "Date, e.g. Fri, 12 Dec" },
  { key: "time", label: "Time, e.g. 3:00 pm" },
  { key: "duration", label: "Length in minutes" },
  { key: "link", label: "Google Meet link" },
  { key: "my_name", label: "Your name (the rep)" },
];

export const DEFAULT_MEETING_TEMPLATE = `Hi {first_name}, Greetings from Growth Winners Solution! 🙏

Your free SEO consultation call with {expert} is confirmed ✅

📅 {date}
⏰ {time} ({duration} minutes)
🎥 Google Meet: {link}

Just tap the link at the time of the call to join, from your phone or laptop.

See you there!
– {my_name}`;

export const DEFAULT_MEETING_CONFIG = {
  expert_name: "our SEO expert",
  days: [1, 2, 3, 4, 5, 6], // 0 = Sunday
  start: "11:00",
  end: "19:00",
  slot_minutes: 30,
  gap_minutes: 0,
  horizon_days: 14,
  // One Meet room used for every call. Empty = a new link per call via Google.
  fixed_link: "https://meet.google.com/txz-azpf-mdo",
  template: DEFAULT_MEETING_TEMPLATE,
};

/** Accepts "meet.google.com/abc-defg-hij" or a full https link. Returns the clean URL or null. */
export function cleanMeetLink(v) {
  let s = String(v || "").trim();
  if (!s) return "";
  if (!/^https?:\/\//i.test(s)) s = "https://" + s;
  try {
    const u = new URL(s);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    return u.toString().replace(/\/$/, "");
  } catch { return null; }
}

export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function normalizeConfig(c) {
  return { ...DEFAULT_MEETING_CONFIG, ...(c || {}) };
}

const HM = /^([01]\d|2[0-3]):([0-5]\d)$/;
export const hmToMin = (hm) => { const m = HM.exec(hm || ""); return m ? +m[1] * 60 + +m[2] : null; };

/** Milliseconds the zone is ahead of UTC at that instant. */
function tzOffsetMs(date, tz) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
      .formatToParts(date).map((x) => [x.type, x.value])
  );
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - date.getTime();
}

/** "2026-12-12" + 900 minutes (15:00) in tz -> Date */
export function zonedDate(day, minutes, tz) {
  const [y, m, d] = day.split("-").map(Number);
  const guess = Date.UTC(y, m - 1, d, 0, minutes);
  return new Date(guess - tzOffsetMs(new Date(guess), tz));
}

/** Date -> "2026-12-12" in tz */
export const dayKey = (date, tz) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date(date));

export function addDays(day, n) {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
export const weekdayOf = (day) => { const [y, m, d] = day.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); };

/** The bookable days from today, as "YYYY-MM-DD". */
export function bookableDays(cfg, tz, now = new Date()) {
  const today = dayKey(now, tz);
  const out = [];
  for (let i = 0; i < 60 && out.length < cfg.horizon_days; i++) {
    const day = addDays(today, i);
    if (cfg.days.includes(weekdayOf(day))) out.push(day);
  }
  return out;
}

/** Slot start/end times for one day. */
export function daySlots(cfg, day, tz) {
  if (!cfg.days.includes(weekdayOf(day))) return [];
  const from = hmToMin(cfg.start), to = hmToMin(cfg.end);
  const len = Number(cfg.slot_minutes), step = len + Number(cfg.gap_minutes || 0);
  if (from == null || to == null || !(len > 0)) return [];
  const out = [];
  for (let m = from; m + len <= to; m += step) out.push({ start: zonedDate(day, m, tz), end: zonedDate(day, m + len, tz) });
  return out;
}

export const fmtDay = (d, tz) => new Intl.DateTimeFormat("en-IN", { timeZone: tz, weekday: "short", day: "numeric", month: "short" }).format(new Date(d));
export const fmtTime = (d, tz) => new Intl.DateTimeFormat("en-IN", { timeZone: tz, hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(d)).replace(/\s?(am|pm)$/i, (x) => " " + x.trim().toLowerCase());

/** WhatsApp text for a booked meeting. */
export function meetingMessage({ template, meeting, user, company, expert, tz }) {
  const minutes = Math.round((new Date(meeting.ends_at) - new Date(meeting.starts_at)) / 60000);
  const vars = {
    expert: expert || "our expert",
    date: fmtDay(meeting.starts_at, tz),
    time: fmtTime(meeting.starts_at, tz),
    duration: String(minutes),
    link: meeting.meet_url || "(link will be shared shortly)",
  };
  const body = String(template || DEFAULT_MEETING_TEMPLATE).replace(/\{(expert|date|time|duration|link)\}/g, (_, k) => vars[k]);
  return fillTemplate(body, { lead: { full_name: meeting.client_name }, user, company });
}
