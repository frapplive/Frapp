// What every two-connection harness in this folder needs: its own connections to
// one database, and whether a call is really waiting on a lock.

import pg from "pg";

/** `DATABASE_URL` picks the database; the default is local Supabase. */
const DATABASE_URL =
  process.env.DATABASE_URL ??
  "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
// How long a call has to show up as waiting on the held transaction.
const BLOCK_WAIT_MS = 5_000;

export const connect = async () => {
  const c = new pg.Client({ connectionString: DATABASE_URL });
  await c.connect();
  // A lock wait this long is a hang, not a slow machine.
  await c.query(`set lock_timeout = '10s'; set statement_timeout = '20s'`);
  return c;
};

export const pidOf = async (c) =>
  (await c.query(`select pg_backend_pid() as pid`)).rows[0].pid;

/**
 * Resolves true once `waiterPid` is blocked by one of `holderPids`, false if
 * `call` settles first (it didn't wait) or the wait never shows within
 * BLOCK_WAIT_MS. `admin` is a connection of its own, to look from.
 */
export async function waitsOn(admin, waiterPid, holderPids, call) {
  let settled = false;
  call.then(
    () => (settled = true),
    () => (settled = true),
  );
  const deadline = Date.now() + BLOCK_WAIT_MS;
  while (Date.now() < deadline) {
    const { rows } = await admin.query(
      `select $2::int[] && pg_blocking_pids($1) as blocked`,
      [waiterPid, holderPids],
    );
    if (rows[0].blocked) return true;
    if (settled) return false;
    await new Promise((r) => setTimeout(r, 25));
  }
  return false;
}
