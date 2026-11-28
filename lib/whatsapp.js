/** WhatsApp message templates: shared by the server (defaults) and the browser (filling in). */

export const TEMPLATE_VARS = [
  { key: "first_name", label: "Lead's first name", sample: "Ronak" },
  { key: "name", label: "Lead's full name", sample: "Ronak Patel" },
  { key: "my_name", label: "Your name (the rep)", sample: "Rahul" },
  { key: "my_phone", label: "Your phone", sample: "+91 98765 43210" },
  { key: "company", label: "Company name", sample: "Your Company" },
];

export const DEFAULT_TEMPLATES = [
  {
    id: "first",
    name: "First message",
    body: "Hi {first_name} 👋\n\nThis is {my_name} from {company}. Thank you for your enquiry!\n\nWhen would be a good time for a quick call to understand your requirement?",
  },
  {
    id: "missed",
    name: "Didn't pick up",
    body: "Hi {first_name}, this is {my_name} from {company}. I just tried calling you about your enquiry but couldn't reach you.\n\nPlease let me know a convenient time and I'll call you back.",
  },
  {
    id: "followup",
    name: "Follow-up",
    body: "Hi {first_name}, just following up on our conversation. Do you have any questions? I'm happy to help.\n\n– {my_name}, {company}",
  },
  {
    id: "details",
    name: "Share details",
    body: "Hi {first_name}, as discussed, here are the details:\n\n• \n• \n\nFeel free to reply here with any questions.\n\nRegards,\n{my_name}\n{company}",
  },
];

/** "RONAK patel" -> "Ronak". Falls back to "there" ("Hi there") for missing / junk names. */
export function firstName(full) {
  const w = String(full || "").trim().split(/\s+/)[0] || "";
  if (!w || w.length < 2 || /\d|<|@/.test(w)) return "there";
  return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
}

function titleCase(full) {
  const s = String(full || "").trim();
  if (!s) return "there";
  return s.split(/\s+/).map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(" ");
}

/** Replace {first_name}, {name}, {my_name}, {my_phone}, {company}. Unknown {tags} are left as they are. */
export function fillTemplate(body, { lead, user, company }) {
  const values = {
    first_name: firstName(lead?.full_name),
    name: titleCase(lead?.full_name),
    my_name: String(user?.name || "").trim().split(/\s+/)[0] || "",
    my_phone: user?.phone || "",
    company: company || "our team",
  };
  return String(body || "")
    .replace(/\{(\w+)\}/g, (m, k) => (k in values ? values[k] : m))
    .replace(/[ \t]+\n/g, "\n")
    .trim();
}

/** Digits for wa.me. Indian 10-digit numbers get 91 in front. */
export function waNumber(phone) {
  let d = String(phone || "").replace(/\D/g, "");
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  if (d.length === 10) d = "91" + d;
  return d;
}

export function waLink(phone, text) {
  const n = waNumber(phone);
  return `https://wa.me/${n}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}
