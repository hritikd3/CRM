import { sql } from "./db";

/**
 * What part of the lead list a user may see and hand out.
 * - admin:   everything
 * - manager: their own leads + leads of people who report to them
 * - sales:   only their own leads
 */
export async function scopeFor(user) {
  if (user.role === "admin") return { all: true, ids: null, teamIds: [] };
  if (user.role === "manager") {
    const rows = await sql`select id from users where manager_id = ${user.id} order by id`;
    const teamIds = rows.map((r) => r.id);
    return { all: false, ids: [user.id, ...teamIds], teamIds };
  }
  return { all: false, ids: [user.id], teamIds: [] };
}

export const canAssign = (user) => user.role === "admin" || user.role === "manager";
export const inScope = (scope, userId) => scope.all || (userId != null && scope.ids.includes(userId));
