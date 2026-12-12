/**
 * The expert's Google account: one-time OAuth connection, then server-side calls to
 *  - Meet REST API   -> a fresh meeting room per booking, access OPEN (anyone with the link joins, no knocking)
 *  - Calendar API    -> an event on the expert's calendar (reminder + rep invited), and busy times
 * The refresh token lives in the settings table (key "google_expert") and never goes to the browser.
 */
import { getSetting, setSetting } from "./db";

const URLS = {
  auth: "https://accounts.google.com/o/oauth2/v2/auth",
  token: process.env.GOOGLE_TOKEN_URL || "https://oauth2.googleapis.com/token",
  meet: process.env.GOOGLE_MEET_API || "https://meet.googleapis.com/v2",
  calendar: process.env.GOOGLE_CALENDAR_API || "https://www.googleapis.com/calendar/v3",
};

export const SCOPES = [
  "openid",
  "email",
  "https://www.googleapis.com/auth/meetings.space.created",
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/calendar.freebusy",
];

export function googleConfigured() {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

export function authUrl(redirectUri, state) {
  const p = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  });
  return `${URLS.auth}?${p}`;
}

async function tokenCall(params) {
  const res = await fetch(URLS.token, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID,
      client_secret: process.env.GOOGLE_CLIENT_SECRET,
      ...params,
    }),
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = new Error(data.error_description || data.error || `Google sign-in failed (${res.status})`);
    e.code = data.error;
    throw e;
  }
  return data;
}

function emailFromIdToken(idToken) {
  try {
    const payload = JSON.parse(Buffer.from(String(idToken).split(".")[1], "base64url").toString());
    return payload.email || "";
  } catch {
    return "";
  }
}

/** OAuth callback: swap the code for tokens and remember the account. */
export async function connectWithCode(code, redirectUri) {
  const t = await tokenCall({ code, redirect_uri: redirectUri, grant_type: "authorization_code" });
  if (!t.refresh_token) throw new Error("Google didn't return a refresh token. Remove the app's access in your Google account and connect again.");
  const granted = String(t.scope || "").split(" ");
  const missing = SCOPES.filter((s) => s.startsWith("https://") && !granted.includes(s));
  await setSetting("google_expert", {
    refresh_token: t.refresh_token,
    email: emailFromIdToken(t.id_token),
    connected_at: new Date().toISOString(),
    missing_scopes: missing,
    error: null,
  });
  cached = globalThis.__crmGoogleToken = { token: t.access_token, exp: Date.now() + (t.expires_in - 120) * 1000 };
  return { email: emailFromIdToken(t.id_token), missing };
}

export async function disconnect() {
  const g = await getSetting("google_expert");
  cached = globalThis.__crmGoogleToken = null;
  await setSetting("google_expert", null);
  if (g?.refresh_token) {
    fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(g.refresh_token)}`, { method: "POST" }).catch(() => {});
  }
}

/** What the Settings page may show (no tokens). */
export async function connectionInfo() {
  const g = await getSetting("google_expert");
  return {
    configured: googleConfigured(),
    connected: Boolean(g?.refresh_token),
    email: g?.email || "",
    error: g?.error || null,
    missing_scopes: g?.missing_scopes || [],
  };
}

let cached = globalThis.__crmGoogleToken || null;

async function accessToken() {
  if (cached && cached.exp > Date.now()) return cached.token;
  if (!googleConfigured()) return null;
  const g = await getSetting("google_expert");
  if (!g?.refresh_token) return null;
  try {
    const t = await tokenCall({ refresh_token: g.refresh_token, grant_type: "refresh_token" });
    cached = globalThis.__crmGoogleToken = { token: t.access_token, exp: Date.now() + (t.expires_in - 120) * 1000 };
    if (g.error) await setSetting("google_expert", { ...g, error: null });
    return cached.token;
  } catch (e) {
    if (e.code === "invalid_grant") {
      await setSetting("google_expert", { ...g, error: "Google access expired or was removed. Reconnect the expert's account in Settings." });
    }
    throw e;
  }
}

async function gfetch(url, { method = "GET", body } = {}) {
  const token = await accessToken();
  if (!token) throw new Error("The expert's Google account isn't connected");
  const res = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  if (res.status === 204) return {};
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error?.message || `Google request failed (${res.status})`);
  return data;
}

export async function isConnected() {
  if (!googleConfigured()) return false;
  const g = await getSetting("google_expert");
  return Boolean(g?.refresh_token);
}

/** A brand-new Meet room. accessType OPEN = anyone with the link joins without asking. */
async function createOpenSpace() {
  const space = await gfetch(`${URLS.meet}/spaces`, { method: "POST", body: { config: { accessType: "OPEN" } } });
  if (!space.meetingUri) throw new Error("Google didn't return a Meet link");
  return { url: space.meetingUri, open: space.config?.accessType ? space.config.accessType === "OPEN" : true };
}

/**
 * Creates the Meet link + a calendar event for one booking.
 * Normal path: open Meet room via the Meet API, link put on the calendar event.
 * Fallback (Meet API refused): the calendar event creates its own Meet link (guests not on the invite may have to ask to join).
 * Returns { url, open, eventId, warning }.
 */
export async function createMeeting({ start, end, summary, description, guestEmails = [] }) {
  let url = null, open = false, warning = null;
  try {
    ({ url, open } = await createOpenSpace());
  } catch (e) {
    warning = `Open Meet room not available (${e.message}). Used a Calendar Meet link instead.`;
  }

  const event = {
    summary,
    description: url ? `${description}\n\nJoin: ${url}` : description,
    start: { dateTime: start.toISOString() },
    end: { dateTime: end.toISOString() },
    attendees: guestEmails.filter(Boolean).map((email) => ({ email })),
    reminders: { useDefault: false, overrides: [{ method: "popup", minutes: 10 }] },
    ...(url ? { location: url } : { conferenceData: { createRequest: { requestId: `crm-${start.getTime()}-${Math.random().toString(36).slice(2, 8)}`, conferenceSolutionKey: { type: "hangoutsMeet" } } } }),
  };

  let eventId = null;
  try {
    const q = new URLSearchParams({ sendUpdates: "all", ...(url ? {} : { conferenceDataVersion: "1" }) });
    const ev = await gfetch(`${URLS.calendar}/calendars/primary/events?${q}`, { method: "POST", body: event });
    eventId = ev.id || null;
    if (!url) url = ev.hangoutLink || ev.conferenceData?.entryPoints?.find((p) => p.entryPointType === "video")?.uri || null;
  } catch (e) {
    if (!url) throw e; // no link at all
    warning = warning || `Meet link created, but adding it to the expert's calendar failed (${e.message}).`;
  }
  if (!url) throw new Error("Couldn't create a Meet link");
  return { url, open, eventId, warning };
}

export async function cancelEvent(eventId) {
  if (!eventId) return;
  await gfetch(`${URLS.calendar}/calendars/primary/events/${encodeURIComponent(eventId)}?sendUpdates=all`, { method: "DELETE" }).catch(() => {});
}

/** Busy periods on the expert's own calendar ([{start, end}] as Dates). Empty if not connected or on error. */
export async function busyTimes(from, to) {
  try {
    if (!(await isConnected())) return [];
    const r = await gfetch(`${URLS.calendar}/freeBusy`, {
      method: "POST",
      body: { timeMin: from.toISOString(), timeMax: to.toISOString(), items: [{ id: "primary" }] },
    });
    return (r.calendars?.primary?.busy || []).map((b) => ({ start: new Date(b.start), end: new Date(b.end) }));
  } catch {
    return [];
  }
}
