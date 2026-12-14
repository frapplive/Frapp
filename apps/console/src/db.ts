import pg from "pg";

/** The little of a Postgres client the console uses, so a test can stand in an in-process database. */
export interface Db {
  query<R = Record<string, unknown>>(text: string, params?: readonly unknown[]): Promise<{ rows: R[] }>;
  /** Runs a script of several statements, with no parameters. */
  exec(sql: string): Promise<void>;
  /** Runs `work` in one transaction on one connection. */
  transaction<T>(work: (tx: Db) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

function clientDb(client: pg.ClientBase): Db {
  return {
    async query<R>(text: string, params?: readonly unknown[]) {
      const result = await client.query(text, params as unknown[] | undefined);
      return { rows: result.rows as R[] };
    },
    async exec(sql) {
      await client.query(sql);
    },
    transaction() {
      throw new Error("A transaction is already open on this connection.");
    },
    async close() {},
  };
}

/**
 * How the connection is encrypted. Supabase's pooler presents a certificate
 * from Supabase's own authority, so the connection is verified only when a
 * build ships that authority's certificate (`supabase-ca.crt`); without it
 * the connection is still encrypted but the server's identity is not checked,
 * and the health route says so. A database on this machine needs neither.
 */
export function tlsOptions(databaseUrl: string, ca: string | null): pg.PoolConfig["ssl"] {
  if (isLocalDatabase(databaseUrl)) return false;
  return ca ? { ca, rejectUnauthorized: true } : { rejectUnauthorized: false };
}

/**
 * What to do about a boot that failed for a reason seen before, or null.
 * The one so far is the first install's: this machine has no IPv6, and
 * Supabase's direct database host has nothing else on the free plan.
 */
export function bootHint(reason: string): string | null {
  return /ENETUNREACH [0-9a-f:]*:[0-9a-f:]+:\d+/i.test(reason)
    ? "DATABASE_URL names an IPv6-only host. Store Supabase's session pooler connection string instead (docs/guides/developer-console.md, Secrets)."
    : null;
}

/** True for a database on this machine, which a developer or a test uses. */
export function isLocalDatabase(databaseUrl: string): boolean {
  let host: string;
  try {
    host = new URL(databaseUrl).hostname;
  } catch {
    return false;
  }
  return host === "localhost" || host === "127.0.0.1" || host === "[::1]";
}

/**
 * The connection string without its TLS settings. `pg` lets a `sslmode` in
 * the string replace the `ssl` option given beside it, so a stored URL ending
 * `?sslmode=require` would quietly undo `tlsOptions`, and against Supabase's
 * own authority fail every connection. TLS is decided in one place, above.
 */
export function withoutTlsSettings(databaseUrl: string): string {
  let url: URL;
  try {
    url = new URL(databaseUrl);
  } catch {
    return databaseUrl;
  }
  for (const name of ["sslmode", "ssl", "sslcert", "sslkey", "sslrootcert", "uselibpqcompat"]) url.searchParams.delete(name);
  return url.toString();
}

/** A statement as the egress meter names it (db-egress.ts): its first words, spaces folded, worked out once per statement. */
export const labelOf = (text: string): string => text.slice(0, 400).replace(/\s+/g, " ").trim().slice(0, 80);

/** The socket a `pg` client reads from, once connected (TLS included): `pg` keeps it as `connection.stream`. */
export const socketOf = (client: pg.ClientBase): NodeJS.EventEmitter | null => {
  const stream = (client as unknown as { connection?: { stream?: unknown } }).connection?.stream;
  return stream && typeof (stream as NodeJS.EventEmitter).on === "function" ? (stream as NodeJS.EventEmitter) : null;
};

/**
 * `waited` hears how long each query waited for a free connection (main.ts hands it timing.ts `poolWaited`, #7665):
 * given here rather than imported, so this file and timing.ts, which names `Db`, do not import each other.
 * `received` hears every chunk a connection reads from the database, with the statement it was running then
 * (db-egress.ts, #7776): the console's own count of its egress.
 */
export function connect(
  databaseUrl: string,
  { ca = null, waited = () => {}, received }: { ca?: string | null; waited?: (ms: number) => void; received?: (bytes: number, statement: string | null) => void } = {},
): Db {
  const pool = new pg.Pool({
    connectionString: withoutTlsSettings(databaseUrl),
    ssl: tlsOptions(databaseUrl, ca),
    // One small machine and a free database. Five was too few once a dozen agents' calls, the pages and the background
    // jobs shared them (#7665: live calls spent ~250 ms a query, most of it queued for a connection). Supabase's session
    // pooler gives the free plan's database 15; ten leaves room for a second client on the same string (a laptop's console, a script). Speed's "Wait for a database
    // connection" says whether they still queue.
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    statement_timeout: 15_000,
  });
  // An idle connection the pooler drops must not take the process down.
  pool.on("error", (error) => console.error(`database connection lost: ${error.message}`));
  // The statement each connection is running, so the bytes it reads are counted against it (#7776).
  const running = new WeakMap<pg.ClientBase, string>();
  if (received) {
    pool.on("connect", (client) => {
      socketOf(client)?.on("data", (chunk: Buffer) => received(chunk.length, running.get(client) ?? null));
    });
  }
  /** A free connection, and how long it took to get one, or to be refused one (`waited`). */
  const acquire = async () => {
    const asked = performance.now();
    try {
      return await pool.connect();
    } finally {
      waited(performance.now() - asked);
    }
  };
  /**
   * `work` on a connection of its own, as `pool.query` runs a statement. While a connection is checked out the pool no
   * longer listens for its errors, and a connection that drops with nobody listening takes the process down, so one is
   * listened for here until it goes back. A connection whose work failed is let go, never handed out again, as
   * `pool.query` does.
   */
  const onConnection = async <T>(work: (client: pg.PoolClient) => Promise<T>, statement: string | null = null): Promise<T> => {
    const client = await acquire();
    if (statement !== null && received) running.set(client, labelOf(statement));
    else running.delete(client);
    let lost: Error | undefined;
    const heard = (error: Error) => {
      lost = error;
    };
    client.on("error", heard);
    try {
      const result = await work(client);
      client.off("error", heard);
      client.release(lost);
      return result;
    } catch (error) {
      client.off("error", heard);
      client.release(lost ?? (error as Error));
      throw error;
    }
  };
  return {
    async query<R>(text: string, params?: readonly unknown[]) {
      // As `pool.query` does, with the wait for a free connection timed (#7665).
      const result = await onConnection((client) => client.query(text, params as unknown[] | undefined), text);
      return { rows: result.rows as R[] };
    },
    async exec(sql) {
      await onConnection((client) => client.query(sql), sql);
    },
    transaction<T>(work: (tx: Db) => Promise<T>) {
      return onConnection(async (client) => {
        await client.query("begin");
        try {
          const result = await work(clientDb(client));
          await client.query("commit");
          return result;
        } catch (error) {
          await client.query("rollback").catch(() => {});
          throw error;
        }
      }, "(a transaction)");
    },
    async close() {
      await pool.end();
    },
  };
}

/** Deletes a kept-for-a-while table's rows older than `before`, by its `at` column; the hourly job runs it. Returns how many went. */
export async function pruneBefore(db: Db, table: "uptime_checks" | "speed_windows" | "api_speed_minutes" | "api_speed_hours" | "api_speed_callers" | "api_load_minutes" | "api_load_hours" | "db_top_queries" | "db_query_totals", before: Date): Promise<number> {
  const { rows } = await db.query<{ n: string | number }>(`with gone as (delete from console.${table} where at < $1 returning 1) select count(*) as n from gone`, [before]);
  return Number(rows[0]?.n ?? 0);
}
