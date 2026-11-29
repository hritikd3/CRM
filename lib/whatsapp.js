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
    body: `Hi {first_name}, Greetings from Growth Winners Solution! 🙏

Thank you for your enquiry about growing your business on Google. I'm {my_name}, and I'll be helping you.

We help businesses rank their website on Google, and in AI search like ChatGPT, for the keywords their customers actually search. That means more enquiries, not just traffic.

Could you please share:
1. Your website link
2. The main services you want more enquiries for
3. Your city / area of service

I'll do a quick free check of your website and call you with what's holding your rankings back. What's a good time to talk today?`,
  },
  {
    id: "missed",
    name: "Didn't pick up",
    body: `Hi {first_name}, Greetings from Growth Winners Solution!

This is {my_name}. I just tried calling you about your SEO enquiry but couldn't reach you.

Please let me know a convenient time for a quick 5-minute call. Or simply reply here with your website link and I'll share a free review. 😊`,
  },
  {
    id: "followup",
    name: "Follow-up",
    body: `Hi {first_name}, Greetings from Growth Winners Solution!

Just following up on our conversation about improving your website's Google ranking. Did you get a chance to think it over?

If you have any questions about the plan, pricing or timelines, I'm happy to help. When would be a good time to connect?

– {my_name}`,
  },
  {
    id: "details",
    name: "Share plan details",
    body: `Hi {first_name}, Greetings from Growth Winners Solution!

As discussed, here's how we'll grow your website:

✅ Keyword research for the services your customers search
✅ On-page SEO fixes (speed, content, structure)
✅ Google Business Profile optimisation for local searches
✅ Quality backlinks to build authority
✅ Visibility in AI search (ChatGPT, Google AI answers)
✅ Monthly report of your rankings and enquiries

Plan: ₹15,000 per month

Shall we get started? You can reach me directly on {my_phone}.

– {my_name}`,
  },
  {
    id: "close",
    name: "Not interested (polite close)",
    body: `Hi {first_name}, Greetings from Growth Winners Solution!

Thank you for your time today. No problem at all. Whenever you're ready to get more enquiries from Google, we're just a message away.

Wishing you great success with your business! 🙏
– {my_name}`,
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
