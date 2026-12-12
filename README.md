# Lead Desk: a simple CRM for Meta leads

A small, fast CRM for a sales team. Meta lead-form leads that land in your Google Sheets (as many sheets as you like) are pulled in automatically. Sales reps call, WhatsApp, log remarks, and set follow-ups. The admin sees who has which leads and what they did with them.

**Stack:** Next.js 16 (App Router) · Tailwind CSS · Postgres (Neon, free tier) · deploys to Vercel (free tier).
There are no paid services and no Google API keys. The sheet is read through its public CSV export.

---

## What it does

**Sales team**
- Sign up, then wait for admin approval. Until approved they see nothing.
- "My leads" shows only leads assigned to them, with quick views: *Not called yet*, *Follow-ups today*, *Overdue*, *New today*.
- Open a lead to see every form answer from the sheet, website as a clickable link, ad, campaign, and platform.
- One-tap **Call** (`tel:`) and **WhatsApp** (`wa.me`) buttons. Each tap is logged automatically.
- One "Save update" box: status, next follow-up (with quick picks like *Tomorrow* or *Next week*), and a remark (with quick phrases like *Didn't pick up*).
- Full history timeline per lead.
- Works well on a phone.

**Admin**
- **Dashboard:** totals, new leads, unassigned, not called yet, overdue follow-ups, converted. A per-member table shows allocated leads, untouched leads, calls, remarks, interested, converted, overdue, and last active, for *Today / 7 days / 30 days / All time*. Also a live feed of remarks and calls, and a breakdown by campaign.
- **Leads:** see everything, filter by member or status, select leads and assign them to one person or split them evenly.
- **Lead sheets** (Settings): add any number of Meta lead sheets. For each sheet, choose who gets its new leads: *specific people*, *the whole sales team*, or *manual*. New leads are handed out round-robin as they arrive.
- **Team:** approve or reject sign-ups, disable members (optionally unassigning their open leads), and promote someone to admin.
- **Settings:** add, edit, pause or remove sheets, sync any sheet now, see each sheet's last sync result, and assign a sheet's waiting leads in one click.

**Lead statuses:** New, Contacted, Not reachable, Follow-up, Interested, Converted, Not interested, Junk/Invalid.

### How the Google Sheet sync works
- Add each sheet in **Settings → + Add sheet** (name + link + who gets its leads). The link is checked and its leads are imported straight away.
- The CRM reads each sheet's CSV export (sheets must be shared as **Anyone with the link → Viewer**).
- It syncs automatically every 60 seconds while anyone has the CRM open. Admins also have a **Sync now** button.
- Leads are matched by the Meta lead `id` column, so nothing is duplicated, even across sheets (a lead stays with the sheet that brought it in first). Meta's `<test lead>` rows are skipped.
- Every lead shows which sheet it came from. Filter by sheet on the Leads page; the dashboard has a per-sheet breakdown.
- Pausing a sheet stops syncing it. Removing a sheet keeps its leads, statuses and remarks.
- Statuses, remarks and assignments live in the CRM database. Editing or deleting rows in the sheet never wipes CRM work.
- Your old manual columns (*Follow up date, Total phone call, What They Said, Follow Up 1–5*) appear inside each lead as **"Earlier notes from sheet"**, so past history isn't lost.
- If Meta adds new questions to the form, they show up automatically under "Form answers". No code change needed.

---

## Deploy (about 15 minutes, all free)

### 1. Create the database (Neon)
1. Sign up at **neon.tech** and create a project (pick region *Asia Pacific (Singapore)* for India).
2. Click **Connect**, enable **Connection pooling**, and copy the connection string (it contains `-pooler`).

The tables are created automatically on first use. There are no migrations to run.

### 2. Put the code on GitHub
```bash
cd D:\CRM
git init
git add .
git commit -m "Lead Desk CRM"
```
Create an empty repo on GitHub and push to it (GitHub shows you the two commands).

### 3. Deploy on Vercel
1. On **vercel.com**, choose **Add New → Project** and import the GitHub repo. The framework is detected as Next.js.
2. Under **Environment Variables**, add the values from `.env.example`:

| Name | Value |
|---|---|
| `DATABASE_URL` | Neon pooled connection string |
| `AUTH_SECRET` | any long random string (e.g. from `openssl rand -base64 32`) |
| `ADMIN_EMAILS` | your email (this account becomes admin on sign-up) |
| `GOOGLE_SHEET_URL` | optional: your first sheet link (you can also add sheets in Settings) |
| `CRON_SECRET` | any random string |

3. Click **Deploy**, open the site, and **sign up with your admin email first**.
4. Share `https://your-app.vercel.app/signup` with the sales team (the Team page has a *Copy sign-up link* button). Approve them in **Team**.

> Render or Netlify also work: build command `npm run build`, start command `npm start` (Render), Node 20+.

### 4. Sync even when nobody is logged in (recommended)
The app already syncs whenever someone has it open. To also pull leads 24/7, so auto-assign happens at night too:

- Create a free job at **cron-job.org** that calls
  `https://your-app.vercel.app/api/sync?key=YOUR_CRON_SECRET` **every 5 minutes**.

(`vercel.json` also has a once-a-day Vercel Cron, since Vercel's free plan only allows daily crons.)

---

## Expert calls (Meetings page)

Reps open **Meetings**, pick a free slot (for example 3:00 pm), type the client's name and WhatsApp number, and press **Book & create Meet link**. The CRM:

- blocks that slot for everyone else (two reps can never book the same time, even at the same second),
- creates a **new Google Meet room for that one call**, set to **Open**, so the client joins straight away without anyone tapping "Admit",
- puts the call on the expert's Google Calendar with a 10-minute reminder and invites the rep who booked it,
- opens WhatsApp with the booking message (date, time, link) ready to send to the client.

Slots the expert has blocked in their own Google Calendar (lunch, other meetings) show as "Expert busy". If the lead was opened from the CRM, the booking shows in the lead's timeline. Hours, call length, breaks and the message are in **Settings → Expert calls**.

### One-time Google setup (about 10 minutes, free)

1. Go to [console.cloud.google.com](https://console.cloud.google.com), create a project (e.g. "Lead Manager").
2. **APIs & Services → Library**: enable **Google Meet REST API** and **Google Calendar API**.
3. **Google Auth Platform** (OAuth consent screen): App name "The Lead Manager", user type **External**, your email as support/contact.
   Under **Data access** add the scopes `.../auth/meetings.space.created`, `.../auth/calendar.events` and `.../auth/calendar.freebusy`.
4. **Audience**: press **Publish app** (status "In production"). In "Testing" mode Google expires the connection every 7 days.
   You don't need Google's verification for this: only the expert connects, and they'll see an "unverified app" screen once (Advanced → Continue).
5. **Clients → Create client → Web application**. Authorised redirect URIs:
   - `https://YOUR-DOMAIN/api/google/callback`
   - `http://localhost:3000/api/google/callback` (for local testing)
6. Copy the Client ID and Client secret into Vercel → Settings → Environment Variables as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` (and into `.env.local` for local), then redeploy.
7. Log in to the CRM as admin, open **Settings → Expert calls → Connect Google**, and sign in with **the expert's** Google account. Allow all the permissions.

Notes: on a free Gmail account, Meet calls with 3 or more people (expert + rep + client) end after 60 minutes, so keep calls at 30-45 minutes. If Google ever refuses to create an open room, the CRM falls back to a normal Calendar Meet link and says so on the booking ("the expert may need to tap Admit").

## Run locally
```bash
npm install
cp .env.example .env.local   # fill in DATABASE_URL and AUTH_SECRET
npm run dev                  # http://localhost:3000
```

## Project layout
```
app/
  (app)/leads       Leads list + lead panel (sales & admin)
  (app)/dashboard   Admin dashboard
  (app)/team        Approve / manage members
  (app)/settings    Sheet link, auto-assign, sync
  api/...           JSON API (auth, leads, sync, stats, users, settings)
components/         UI (LeadsView, LeadDrawer, Dashboard, TeamView, SettingsView)
lib/
  db.js             Postgres client + auto-created schema
  auth.js           Sign-up/login with hashed passwords + signed session cookie
  sync.js           Google Sheets → leads import (all sheets)
  assign.js         Manual / round-robin assignment (per sheet)
  constants.js      Statuses and labels (edit here to rename or add statuses)
```

### Common tweaks
- **Rename or add statuses:** edit `STATUSES` in `lib/constants.js`.
- **Quick remark buttons:** edit `QUICK_NOTES` in `components/LeadDrawer.js`.
- **App name:** set `NEXT_PUBLIC_APP_NAME`.

## Security notes
- Passwords are hashed with bcrypt. Sessions are signed, httpOnly cookies.
- New sign-ups can't see any lead until an admin approves them. Disabled members are locked out immediately.
- Sales members can only open leads assigned to them (checked on the server, not just hidden in the UI).
- Anyone with the sheet link can read the sheet. That was already true before the CRM. If you'd rather keep it private, a Google service-account version can be added later.
