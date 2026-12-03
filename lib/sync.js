import Papa from "papaparse";
import { sql, ensureSchema, getSetting, setSetting } from "./db";
import { assignLeads, sheetTargetIds } from "./assign";
import { notifyAssigned } from "./push";

/**
 * Turn whatever link the admin pastes into a CSV download URL.
 * - normal Google Sheets link  -> /export?format=csv (keeps the #gid= tab)
 * - "Publish to web" link       -> pub?output=csv
 * - any other http(s) link      -> used as-is (a direct CSV file)
 */
export function sheetCsvUrl(url) {
  const u = String(url || "").trim();
  if (!/^https?:\/\//i.test(u)) return null;
  if (/\/spreadsheets\/d\/e\//.test(u)) {
    if (/output=csv/.test(u)) return u;
    const base = u.replace(/\/pub(html)?(\?.*)?(#.*)?$/, "/pub");
    const gid = u.match(/[#&?]gid=(\d+)/)?.[1];
    return `${base}?output=csv${gid ? `&gid=${gid}` : ""}`;
  }
  const id = u.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/)?.[1];
  if (id) {
    const gid = u.match(/[#&?]gid=(\d+)/)?.[1];
    return `https://docs.google.com/spreadsheets/d/${id}/export?format=csv${gid ? `&gid=${gid}` : ""}`;
  }
  if (/docs\.google\.com/.test(u)) return null;
  return u;
}

const clean = (v) => (v == null ? "" : String(v).trim());

function toLead(input) {
  let row = input;
  const metaId = clean(row.id);
  if (!metaId || metaId.startsWith("<")) return null;
  // Meta test leads have a real id but "<test lead: dummy data ...>" values
  if (Object.values(row).some((v) => /<test lead/i.test(String(v ?? "")))) return null;
  // drop empty/blank-header columns so the stored row stays clean
  row = Object.fromEntries(Object.entries(row).filter(([k]) => k && !k.startsWith("__blank_")));
  const t = new Date(clean(row.created_time));
  return {
    meta_id: metaId,
    full_name: clean(row.full_name) || null,
    phone: clean(row.phone_number || row.phone).replace(/^p:/i, "") || null,
    email: clean(row.email) || null,
    platform: clean(row.platform) || null,
    campaign_name: clean(row.campaign_name) || null,
    adset_name: clean(row.adset_name) || null,
    ad_name: clean(row.ad_name) || null,
    form_name: clean(row.form_name) || null,
    lead_created_at: isNaN(t) ? null : t,
    raw: row,
  };
}

/** Download + parse one sheet. Throws a friendly error if it can't be read. */
export async function fetchSheet(url) {
  const csvUrl = sheetCsvUrl(url);
  if (!csvUrl) throw new Error("That doesn't look like a Google Sheets link");
  let res;
  try {
    res = await fetch(csvUrl, { cache: "no-store", redirect: "follow", signal: AbortSignal.timeout(25_000) });
  } catch {
    throw new Error("Couldn't reach Google Sheets. Try again in a moment.");
  }
  if (!res.ok) throw new Error(`Couldn't read the sheet (HTTP ${res.status}). Is it shared as "Anyone with the link → Viewer"?`);
  const text = await res.text();
  if (/^\s*<(!doctype|html)/i.test(text)) throw new Error('Google asked for a login. Share the sheet as "Anyone with the link → Viewer".');

  const parsed = Papa.parse(text, { header: true, skipEmptyLines: "greedy", transformHeader: (h, i) => h.trim() || `__blank_${i}` });
  const columns = (parsed.meta.fields || []).filter((f) => f && !f.startsWith("__blank_"));
  if (!columns.includes("id")) throw new Error('This sheet has no "id" column. Is it the Meta leads sheet?');
  const leads = [];
  const seen = new Set();
  for (const row of parsed.data) {
    const l = toLead(row);
    if (l && !seen.has(l.meta_id)) { seen.add(l.meta_id); leads.push(l); }
  }
  return { leads, columns };
}

/**
 * Sync every active sheet (or just one with `sheetId`).
 * Sheets are downloaded in parallel; DB writes happen in one transaction.
 * A lead that appears in two sheets is kept once, under the sheet that brought it in first.
 */
export async function runSync({ actorId = null, sheetId = null } = {}) {
  await ensureSchema();
  const startedAt = new Date().toISOString();
  const sheets = sheetId
    ? await sql`select * from sheets where id = ${sheetId}`
    : await sql`select * from sheets where active order by id`;

  if (!sheets.length) {
    const info = { at: startedAt, ok: false, error: "No lead sheets added yet. Add one in Settings → Lead sheets.", sheets: [] };
    if (!sheetId) await setSetting("last_sync", info);
    return info;
  }

  const fetched = await Promise.all(sheets.map(async (sheet) => {
    try { return { sheet, ...(await fetchSheet(sheet.url)) }; }
    catch (e) { return { sheet, error: e.message }; }
  }));

  let results;
  const alerts = []; // { lead_id, to_user } for push notifications, sent after the transaction commits
  try {
    results = await sql.begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(918273)`; // one sync at a time
      const out = [];
      const moved = sheetId ? new Map() : await moveCutPastedLeads(tx, fetched, actorId, alerts);
      for (const f of fetched) {
        const { sheet } = f;
        if (f.error) { out.push({ id: sheet.id, name: sheet.name, ok: false, error: f.error }); continue; }
        const inserted = [];
        for (let i = 0; i < f.leads.length; i += 300) {
          const chunk = f.leads.slice(i, i + 300).map((l) => ({ ...l, raw: tx.json(l.raw), sheet_id: sheet.id }));
          const rows = await tx`
            insert into leads ${tx(chunk, "meta_id", "full_name", "phone", "email", "platform", "campaign_name",
              "adset_name", "ad_name", "form_name", "lead_created_at", "raw", "sheet_id")}
            on conflict (meta_id) do update set
              raw = excluded.raw,
              sheet_id = coalesce(leads.sheet_id, excluded.sheet_id),
              full_name = coalesce(excluded.full_name, leads.full_name),
              phone = coalesce(excluded.phone, leads.phone),
              email = coalesce(excluded.email, leads.email),
              campaign_name = excluded.campaign_name, adset_name = excluded.adset_name,
              ad_name = excluded.ad_name, form_name = excluded.form_name
            where leads.sheet_id is null  -- adopt leads whose sheet was removed and re-added
               or (leads.sheet_id = excluded.sheet_id and leads.raw is distinct from excluded.raw)
            returning id, (xmax = 0) as is_new, lead_created_at`;
          inserted.push(...rows.filter((r) => r.is_new));
        }
        inserted.sort((a, b) => (a.lead_created_at || 0) - (b.lead_created_at || 0));

        let assigned = 0;
        let warning = null;
        if (inserted.length && sheet.assign_mode !== "manual") {
          const ids = await sheetTargetIds(sheet, tx);
          if (ids.length) {
            assigned = await assignLeads({
              leadIds: inserted.map((r) => r.id), userIds: ids, actorId, tx,
              roundRobin: true, rrKey: `rr_sheet_${sheet.id}`, collect: alerts,
            });
          } else warning = "No active people to give these leads to, so they were left unassigned";
        }
        const mv = moved.get(sheet.id) || { moved: 0, assigned: 0 };
        out.push({ id: sheet.id, name: sheet.name, ok: true, rows: f.leads.length, added: inserted.length,
          moved: mv.moved, assigned: assigned + mv.assigned, warning, columns: f.columns });
      }
      return out;
    });
  } catch (e) {
    console.error(e);
    const info = { at: startedAt, ok: false, error: "Database error while saving leads. Try again.", sheets: [] };
    if (!sheetId) await setSetting("last_sync", info);
    return info;
  }

  // Save each sheet's status (and its column order, used to show form answers in sheet order)
  await Promise.all(results.map((r) => {
    const status = { at: startedAt, ok: r.ok, rows: r.rows, added: r.added, assigned: r.assigned, error: r.error, warning: r.warning };
    return r.columns
      ? sql`update sheets set last_sync = ${sql.json(status)}, columns = ${sql.json(r.columns)} where id = ${r.id}`
      : sql`update sheets set last_sync = ${sql.json(status)} where id = ${r.id}`;
  }));

  await notifyAssigned(alerts, { actorId });

  const failed = results.filter((r) => !r.ok);
  const info = {
    at: startedAt,
    ok: failed.length === 0,
    rows: results.reduce((s, r) => s + (r.rows || 0), 0),
    added: results.reduce((s, r) => s + (r.added || 0), 0),
    assigned: results.reduce((s, r) => s + (r.assigned || 0), 0),
    moved: results.reduce((s, r) => s + (r.moved || 0), 0),
    error: failed.length ? failed.map((r) => `${r.name}: ${r.error}`).join(" · ") : undefined,
    sheets: results.map(({ columns, ...r }) => r),
  };
  if (!sheetId) await setSetting("last_sync", info);
  return info;
}

/**
 * Leads that were cut from one sheet and pasted into another.
 * Only judged on a full sync, and only between sheets that downloaded fine: a lead moves to sheet X when
 * it's no longer in the sheet that owns it but IS in sheet X. It keeps its status, remarks and history,
 * and is handed out by sheet X's "who gets these leads" rule (unless X is manual).
 * Returns Map(sheetId -> { moved, assigned }).
 */
async function moveCutPastedLeads(tx, fetched, actorId, alerts) {
  const result = new Map();
  const ok = fetched.filter((f) => !f.error);
  if (ok.length < 2) return result;
  const idsBySheet = new Map(ok.map((f) => [f.sheet.id, new Set(f.leads.map((l) => l.meta_id))]));
  const owned = await tx`select id, meta_id, sheet_id from leads where sheet_id in ${tx([...idsBySheet.keys()])}`;

  const toMove = new Map(); // target sheet id -> [lead]
  for (const lead of owned) {
    if (idsBySheet.get(lead.sheet_id).has(lead.meta_id)) continue; // still in its own sheet
    const target = ok.find((f) => f.sheet.id !== lead.sheet_id && idsBySheet.get(f.sheet.id).has(lead.meta_id));
    if (!target) continue; // just deleted from the sheet: keep it where it is
    if (!toMove.has(target.sheet.id)) toMove.set(target.sheet.id, []);
    toMove.get(target.sheet.id).push(lead);
  }

  const names = new Map(ok.map((f) => [f.sheet.id, f.sheet.name]));
  for (const [targetId, leads] of toMove) {
    const ids = leads.map((l) => l.id);
    await tx`update leads set sheet_id = ${targetId}, updated_at = now() where id in ${tx(ids)}`;
    const notes = leads.map((l) => ({ lead_id: l.id, user_id: actorId, type: "moved",
      data: tx.json({ from: names.get(l.sheet_id), to: names.get(targetId) }) }));
    await tx`insert into activities ${tx(notes, "lead_id", "user_id", "type", "data")}`;

    let assigned = 0;
    const sheet = ok.find((f) => f.sheet.id === targetId).sheet;
    if (sheet.assign_mode !== "manual") {
      const userIds = await sheetTargetIds(sheet, tx);
      if (userIds.length) {
        assigned = await assignLeads({ leadIds: ids, userIds, actorId, tx, roundRobin: true, rrKey: `rr_sheet_${targetId}`, collect: alerts });
      }
    }
    result.set(targetId, { moved: ids.length, assigned });
  }
  return result;
}

/** Sync only if the last one is older than `minAgeMs` (used for automatic background refresh). */
export async function maybeSync(minAgeMs = 60_000) {
  const last = await getSetting("last_sync");
  if (last?.at && Date.now() - new Date(last.at).getTime() < minAgeMs) return { skipped: true, ...last };
  return runSync();
}
