import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { backUpIfDue, restoreDatabase, storeFor } from "./backup.js";
import { loadConfig } from "./config.js";
import { connect, isLocalDatabase } from "./db.js";
import { createGithub } from "./github.js";
import { createApp } from "./http/server.js";
import { migrate, readMigrations } from "./migrate.js";
import { loadSecrets } from "./secrets.js";
import { sweepSessions } from "./sessions.js";

/**
 * Boot: read the build's config, fetch the two secrets, bring the database
 * up to date, then listen on this machine only. The front door (Caddy) is
 * the one thing that reaches this port.
 */
async function main(env: NodeJS.ProcessEnv = process.env) {
  const here = dirname(fileURLToPath(import.meta.url));
  const config = loadConfig(env.CONSOLE_CONFIG ?? join(here, "config.json"), env);
  const secrets = await loadSecrets({ projectId: config.gcpProjectId, env });
  const caPath = join(here, "supabase-ca.crt");
  const ca = existsSync(caPath) ? readFileSync(caPath, "utf8") : null;
  const db = connect(secrets.databaseUrl, { ca });

  const applied = await migrate(db, readMigrations(env.CONSOLE_MIGRATIONS ?? join(here, "migrations")));
  console.log(JSON.stringify({ event: "migrated", applied }));

  const store = storeFor({ bucket: config.backupsBucket, directory: env.CONSOLE_BACKUP_DIR });
  // A restore is a run of its own: fill the empty database from one backup, say so, and stop.
  if (env.CONSOLE_RESTORE) {
    if (!store) throw new Error("CONSOLE_RESTORE names a backup, but this run has nowhere to read backups from.");
    const restored = await restoreDatabase(db, await store.get(env.CONSOLE_RESTORE));
    console.log(JSON.stringify({ event: "restored", object: env.CONSOLE_RESTORE, ...restored }));
    await db.close();
    return;
  }

  const databaseVerified = ca !== null || isLocalDatabase(secrets.databaseUrl);
  const fontPath = join(here, "assets", "figtree.woff2");
  const font = existsSync(fontPath) ? readFileSync(fontPath) : null;
  const github = createGithub();
  const server = createServer(createApp({ config, secrets, db, databaseVerified, font, github, backups: store !== null }));
  // A slow or silent client must not hold a connection open for long.
  server.requestTimeout = 30_000;
  server.headersTimeout = 15_000;
  server.listen(config.port, "127.0.0.1", () => {
    console.log(JSON.stringify({ event: "listening", port: config.port, release: config.release }));
    // Read GitHub once now, so the first person to open Work or Health does not wait for it.
    void github.warm();
  });

  // Every hour: clear ended sessions, and make today's backup if there is
  // none yet. It is also what touches the database when nobody is signed in,
  // and a free Supabase project that sees no activity for a week is paused.
  const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));
  const hourly = async () => {
    await sweepSessions(db).catch((error: unknown) => console.error(JSON.stringify({ event: "sweep_failed", reason: reason(error) })));
    if (!store) return;
    try {
      const object = await backUpIfDue(db, store);
      if (object) console.log(JSON.stringify({ event: "backed_up", object }));
    } catch (error) {
      console.error(JSON.stringify({ event: "backup_failed", reason: reason(error) }));
    }
  };
  setTimeout(() => void hourly(), 60_000).unref();
  setInterval(() => void hourly(), 3_600_000).unref();

  const stop = (signal: string) => {
    console.log(JSON.stringify({ event: "stopping", signal }));
    server.close(() => {
      db.close().finally(() => process.exit(0));
    });
    // Whatever is still open after ten seconds is cut off.
    setTimeout(() => process.exit(0), 10_000).unref();
  };
  process.on("SIGTERM", () => stop("SIGTERM"));
  process.on("SIGINT", () => stop("SIGINT"));
}

main().catch((error: unknown) => {
  // The message only: a connection error can carry the connection string.
  const reason = error instanceof Error ? error.message : String(error);
  // The one failure of the first install: this machine has no IPv6, and
  // Supabase's direct database host has nothing else on the free plan.
  const hint = /ENETUNREACH [0-9a-f:]*:[0-9a-f:]+:\d+/i.test(reason)
    ? { hint: "DATABASE_URL names an IPv6-only host. Store Supabase's session pooler connection string instead (docs/guides/developer-console.md, Secrets)." }
    : {};
  console.error(JSON.stringify({ event: "boot_failed", reason, ...hint }));
  process.exit(1);
});
