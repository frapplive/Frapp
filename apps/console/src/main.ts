import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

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

  const databaseVerified = ca !== null || isLocalDatabase(secrets.databaseUrl);
  const fontPath = join(here, "assets", "figtree.woff2");
  const font = existsSync(fontPath) ? readFileSync(fontPath) : null;
  const github = createGithub();
  const server = createServer(createApp({ config, secrets, db, databaseVerified, font, github }));
  // A slow or silent client must not hold a connection open for long.
  server.requestTimeout = 30_000;
  server.headersTimeout = 15_000;
  server.listen(config.port, "127.0.0.1", () => {
    console.log(JSON.stringify({ event: "listening", port: config.port, release: config.release }));
    // Read GitHub once now, so the first person to open Work or Health does not wait for it.
    void github.warm();
  });

  // Ended sessions are cleared every hour. It is also the one thing that
  // touches the database when nobody is signed in, and a free Supabase
  // project that sees no activity for a week is paused.
  const sweep = setInterval(() => {
    sweepSessions(db).catch((error: unknown) => {
      console.error(JSON.stringify({ event: "sweep_failed", reason: error instanceof Error ? error.message : String(error) }));
    });
  }, 3_600_000);
  sweep.unref();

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
  console.error(JSON.stringify({ event: "boot_failed", reason: error instanceof Error ? error.message : String(error) }));
  process.exit(1);
});
