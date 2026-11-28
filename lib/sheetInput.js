import { HttpError } from "./auth";
import { sheetCsvUrl } from "./sync";

const MODES = ["manual", "team", "people", "manager"];

/** Validate the editable fields of a sheet. `partial` = only check fields that are present. */
export function readSheetInput(body, { partial = false } = {}) {
  const out = {};
  if (!partial || body.name !== undefined) {
    out.name = String(body.name || "").trim().slice(0, 80);
    if (!out.name) throw new HttpError(400, "Give the sheet a name, e.g. \"Aakash – Pune campaign\"");
  }
  if (!partial || body.url !== undefined) {
    out.url = String(body.url || "").trim();
    if (!sheetCsvUrl(out.url)) throw new HttpError(400, "Paste the full Google Sheets link (https://docs.google.com/spreadsheets/…)");
  }
  if (!partial || body.assign_mode !== undefined) {
    out.assign_mode = MODES.includes(body.assign_mode) ? body.assign_mode : "manual";
  }
  if (!partial || body.assignees !== undefined) {
    out.assignees = Array.isArray(body.assignees) ? [...new Set(body.assignees.map(Number).filter(Number.isInteger))] : [];
  }
  if (out.assign_mode === "manager" && out.assignees && out.assignees.length !== 1)
    throw new HttpError(400, "Pick the manager whose team gets this sheet's leads");
  if (out.assign_mode === "people" && out.assignees && !out.assignees.length)
    throw new HttpError(400, "Pick at least one person to receive this sheet's leads");
  if (body.active !== undefined) out.active = Boolean(body.active);
  return out;
}
