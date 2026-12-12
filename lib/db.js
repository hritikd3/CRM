import postgres from "postgres";

const globalForDb = globalThis;

function createClient() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const local = /localhost|127\.0\.0\.1/.test(url);
  return postgres(url, {
    ssl: local ? false : "require",
    max: 5,
    idle_timeout: 20,
    onnotice: () => {},
    prepare: false, // required for Neon's pooled (pgbouncer) connection string
  });
}

function client() {
  return globalForDb.__crmSql || (globalForDb.__crmSql = createClient());
}

// Lazy proxy: the connection is created on first use (not at build/import time).
export const sql = new Proxy(function () {}, {
  apply: (_t, _this, args) => client()(...args),
  get: (_t, prop) => {
    const c = client();
    const v = c[prop];
    return typeof v === "function" ? v.bind(c) : v;
  },
});

const SCHEMA = `
create table if not exists users (
  id serial primary key,
  name text not null,
  email text unique not null,
  phone text,
  password_hash text not null,
  role text not null default 'sales',
  status text not null default 'pending',
  created_at timestamptz not null default now()
);
create table if not exists leads (
  id serial primary key,
  meta_id text unique not null,
  full_name text,
  phone text,
  email text,
  platform text,
  campaign_name text,
  adset_name text,
  ad_name text,
  form_name text,
  lead_created_at timestamptz,
  raw jsonb not null default '{}'::jsonb,
  status text not null default 'new',
  assigned_to int references users(id) on delete set null,
  assigned_at timestamptz,
  follow_up_at timestamptz,
  call_count int not null default 0,
  last_activity_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists leads_assigned_idx on leads(assigned_to);
create index if not exists leads_status_idx on leads(status);
create index if not exists leads_followup_idx on leads(follow_up_at);
create index if not exists leads_created_idx on leads(lead_created_at desc);
create table if not exists activities (
  id serial primary key,
  lead_id int not null references leads(id) on delete cascade,
  user_id int references users(id) on delete set null,
  type text not null,
  note text,
  data jsonb,
  created_at timestamptz not null default now()
);
create index if not exists activities_lead_idx on activities(lead_id, created_at desc);
create index if not exists activities_user_idx on activities(user_id, created_at desc);
create table if not exists settings (
  key text primary key,
  value jsonb
);
create table if not exists sheets (
  id serial primary key,
  name text not null,
  url text not null,
  active boolean not null default true,
  assign_mode text not null default 'manual',
  assignees jsonb not null default '[]'::jsonb,
  columns jsonb,
  last_sync jsonb,
  created_at timestamptz not null default now()
);
alter table leads add column if not exists sheet_id int references sheets(id) on delete set null;
create index if not exists leads_sheet_idx on leads(sheet_id);
alter table users add column if not exists manager_id int references users(id) on delete set null;
create table if not exists push_subscriptions (
  id serial primary key,
  user_id int not null references users(id) on delete cascade,
  endpoint text unique not null,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  last_ok_at timestamptz
);
create index if not exists push_subs_user_idx on push_subscriptions(user_id);
create table if not exists user_days (
  user_id int not null references users(id) on delete cascade,
  day date not null,
  active_minutes int not null default 0,
  call_minutes int not null default 0,
  first_at timestamptz,
  last_at timestamptz,
  last_minute timestamptz,
  by_hour jsonb not null default '{}'::jsonb,
  primary key (user_id, day)
);
create table if not exists meetings (
  id serial primary key,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'booked',
  booked_by int references users(id) on delete set null,
  lead_id int references leads(id) on delete set null,
  client_name text not null,
  client_phone text not null,
  note text,
  meet_url text,
  meet_open boolean not null default false,
  meet_error text,
  calendar_event_id text,
  created_at timestamptz not null default now(),
  cancelled_at timestamptz,
  cancelled_by int references users(id) on delete set null
);
create unique index if not exists meetings_one_per_slot on meetings(starts_at) where status = 'booked';
create index if not exists meetings_booked_by_idx on meetings(booked_by, starts_at);
`;

/**
 * One-time upgrade from the single-sheet version: turn the old "sheet_url" setting
 * into the first entry in the sheets table and tag existing leads with it.
 */
async function migrateSingleSheet() {
  await sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(918274)`;
    const [{ n }] = await tx`select count(*)::int as n from sheets`;
    if (n > 0) return;
    const rows = await tx`select key, value from settings where key in ('sheet_url','auto_assign','sheet_columns','last_sync')`;
    const s = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    const url = s.sheet_url || process.env.GOOGLE_SHEET_URL;
    if (!url) return;
    const [sheet] = await tx`
      insert into sheets (name, url, assign_mode, columns, last_sync)
      values ('Main sheet', ${url}, ${s.auto_assign ? "team" : "manual"},
              ${s.sheet_columns ? tx.json(s.sheet_columns) : null}, ${s.last_sync ? tx.json(s.last_sync) : null})
      returning id`;
    await tx`update leads set sheet_id = ${sheet.id} where sheet_id is null`;
  });
}

let schemaPromise = globalForDb.__crmSchema;
export function ensureSchema() {
  if (!schemaPromise) {
    schemaPromise = sql.unsafe(SCHEMA).then(migrateSingleSheet).catch((e) => {
      schemaPromise = null;
      globalForDb.__crmSchema = null;
      throw e;
    });
    globalForDb.__crmSchema = schemaPromise;
  }
  return schemaPromise;
}

export async function getSetting(key, fallback = null) {
  await ensureSchema();
  const rows = await sql`select value from settings where key = ${key}`;
  return rows.length ? rows[0].value : fallback;
}

export async function setSetting(key, value) {
  await ensureSchema();
  await sql`insert into settings (key, value) values (${key}, ${sql.json(value)})
    on conflict (key) do update set value = excluded.value`;
}
