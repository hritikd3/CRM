import { sql } from "./db";

/**
 * Assign leads to users in ONE database round trip (plus 2 small ones for round-robin).
 * One user id: all leads go to that user. Several ids: leads are spread round-robin,
 * continuing from where the last round-robin stopped.
 * Returns the number of leads whose owner actually changed.
 */
export async function assignLeads({ leadIds, userIds, actorId = null, tx = sql, roundRobin = false, rrKey = "rr_last_user", collect = null }) {
  if (!leadIds.length || !userIds.length) return 0;
  let start = 0;
  if (roundRobin && userIds.length > 1) {
    const r = await tx`select value from settings where key = ${rrKey}`;
    const idx = userIds.indexOf(r[0]?.value);
    start = idx >= 0 ? idx + 1 : 0;
  }
  const pairs = leadIds.map((lead_id, i) => ({ lead_id, user_id: userIds[(start + i) % userIds.length] }));

  // All CTEs see the same snapshot, so `prev` holds the owner from BEFORE the update.
  const rows = await tx`
    with p as (
      select * from jsonb_to_recordset(${tx.json(pairs)}::jsonb) as x(lead_id int, user_id int)
    ),
    prev as (
      select l.id, l.assigned_to from leads l join p on p.lead_id = l.id
      where l.assigned_to is distinct from p.user_id
    ),
    upd as (
      update leads l set assigned_to = p.user_id, assigned_at = now(), updated_at = now()
      from p join prev on prev.id = p.lead_id
      where l.id = p.lead_id
      returning l.id, prev.assigned_to as from_user, p.user_id as to_user
    ),
    ins as (
      insert into activities (lead_id, user_id, type, data)
      select id, ${actorId}, 'assign', jsonb_build_object('from', from_user, 'to', to_user) from upd
      returning lead_id
    )
    select id as lead_id, to_user from upd`;

  if (roundRobin && userIds.length > 1) {
    const lastUser = pairs[pairs.length - 1].user_id;
    await tx`insert into settings (key, value) values (${rrKey}, ${tx.json(lastUser)})
      on conflict (key) do update set value = excluded.value`;
  }
  if (collect) collect.push(...rows.map((r) => ({ lead_id: r.lead_id, to_user: r.to_user })));
  return rows.length;
}

export async function activeSalesIds(tx = sql) {
  const rows = await tx`select id from users where status = 'active' and role = 'sales' order by id`;
  return rows.map((r) => r.id);
}

/** Who a sheet's new leads should go to, based on its "Who gets these leads" setting. */
export async function sheetTargetIds(sheet, tx = sql) {
  if (sheet.assign_mode === "team") return activeSalesIds(tx);
  if (sheet.assign_mode === "manager") {
    const mid = Number((sheet.assignees || [])[0]);
    if (!mid) return [];
    const team = await tx`select id from users where status = 'active' and manager_id = ${mid} order by id`;
    if (team.length) return team.map((r) => r.id);
    const self = await tx`select id from users where id = ${mid} and status = 'active'`; // no team yet: give to the manager
    return self.map((r) => r.id);
  }
  if (sheet.assign_mode === "people") {
    const ids = (sheet.assignees || []).map(Number).filter(Number.isInteger);
    if (!ids.length) return [];
    const rows = await tx`select id from users where status = 'active' and id in ${tx(ids)} order by id`;
    return rows.map((r) => r.id);
  }
  return [];
}
