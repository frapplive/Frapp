import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { sweepDoor } from "./agent-door.js";
import { sweepTalk } from "./agent-talk.js";
import { backUpIfDue, restoreDatabase, storeFor } from "./backup.js";
import { closeIncluded } from "./close-included.js";
import { closeOnMerge } from "./close-on-merge.js";
import { sweepHolds } from "./holds.js";
import { loadConfig } from "./config.js";
import { bootHint, connect, isLocalDatabase } from "./db.js";
import { pruneApiSpeed } from "./api-speed.js";
import { cloudRunPass, LOAD_EVERY_MS, membersPass, pruneApiLoad } from "./api-load.js";
import { createDbStatsReader, databasePass } from "./db-load.js";
import { createEgressMeter, pruneEgress } from "./db-egress.js";
import { createActs, type Acts } from "./github-act.js";
import { createGithubApp, type GithubApp } from "./github-app.js";
import { backfillJourneys, keepJourneys } from "./journeys.js";
import { createGithubCopy, fillTextBlockers, sweepDeliveries, type GithubCopy } from "./github-copy.js";
import { BOOT_WAIT_MS, createGithubLink } from "./github-link.js";
import { drainable } from "./drain.js";
import { sweepKeys } from "./tool-keys.js";
import { createGithub, REPOSITORY } from "./github.js";
import { readWebAssets } from "./http/app-shell.js";
import { createApp } from "./http/server.js";
import { announce, areasForCopy } from "./changes.js";
import { createLive } from "./live.js";
import { migrate, readMigrations } from "./migrate.js";
import { loadGithubSecrets, loadManagerKey, loadProductionReadUrl, loadSecrets, loadSentrySecrets, loadStagingReadUrl, loadSupabaseLogsToken, loadVercelToken } from "./secrets.js";
import { createTeamReads } from "./team-reads.js";
import { createStagingReader, type StagingReader } from "./staging-read.js";
import { createSentry, type Sentry, type SentrySecrets } from "./sentry.js";
import { giveBack, readAccounts, sealKey, sweepStarts } from "./starts.js";
import { cliFromEnv } from "./claude-cli.js";
import { METER_EVERY_MS, readMeters, sameReads, type MeterRead } from "./meter.js";
import { poolWaited } from "./timing.js";
import { connectionKey, createConnections, sentryLookup, vercelLookup, type KeySource, type SentrySource } from "./connections.js";
import { sweepSessions } from "./sessions.js";
import { oneAtATime, pruneSpeed, speedPass, WINDOW_MS } from "./speed.js";
import { sweepStalls } from "./stalls.js";
import { probePass, pruneUptime } from "./uptime.js";

/**
 * Boot: read the build's config, fetch the two secrets it cannot run without, bring the database
 * up to date, then listen on this machine only. The front door (Caddy) is
 * the one thing that reaches this port.
 */
async function main(env: NodeJS.ProcessEnv = process.env) {
  const here = dirname(fileURLToPath(import.meta.url));
  const config = loadConfig(env.CONSOLE_CONFIG ?? join(here, "config.json"), env);
  const secrets = await loadSecrets({ projectId: config.gcpProjectId, env });
  const caPath = join(here, "supabase-ca.crt");
  const ca = existsSync(caPath) ? readFileSync(caPath, "utf8") : null;
  // What the console reads from its database, counted here (#7776): Health shows it against the free plan's allowance.
  const egress = createEgressMeter();
  const db = connect(secrets.databaseUrl, { ca, waited: poolWaited, received: egress.received });

  const applied = await migrate(db, readMigrations(env.CONSOLE_MIGRATIONS ?? join(here, "migrations")));
  console.log(JSON.stringify({ event: "migrated", applied }));
  // What blocks each issue, worked out once for rows stored before the copy kept it (#7776); readers read the body until then.
  const filled = await fillTextBlockers(db).catch((error: unknown) => {
    console.error(JSON.stringify({ event: "text_blockers_failed", reason: error instanceof Error ? error.message : String(error) }));
    return 0;
  });
  if (filled) console.log(JSON.stringify({ event: "text_blockers_filled", filled }));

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
  // The React pages' bundle, built beside the font (scripts/build.mjs).
  const web = readWebAssets(join(here, "assets"));
  const live = createLive({ log: (line) => console.error(line) });
  // A read of Health lands behind the page that was shown the one before it, so the page is told.
  const github = createGithub({ loaded: () => announce(live, ["health"]) });
  // The console's copy of GitHub, once its App's three values are stored.
  // Until then the console runs without it, and looks again every few
  // minutes, so storing them needs no restart (github-link.ts).
  const link = createGithubLink({
    load: () => loadGithubSecrets({ projectId: config.gcpProjectId, env }),
    // Throws for a private key Node cannot read.
    make: (found) => {
      const app = createGithubApp({ secrets: found, repository: REPOSITORY });
      // What the copy stores reaches the open pages that show it (changes.ts).
      const changed = ({ items, numbers }: { items: boolean; numbers?: readonly number[] }) => {
        // The items a delivery read again are named too, so a read of one alone is dropped (#7186).
        announce(live, areasForCopy(items), numbers ?? null);
        // A pull request that merged may have left its issue open, and the pull requests it included open.
        if (items) {
          void closeMerged();
          void closeIncludedPulls();
          void holdSweep();
        }
      };
      acts = createActs({ db, app, log: (line) => console.error(line) });
      startKey = sealKey(found.privateKey);
      providerKey = connectionKey(found.privateKey);
      // A Sentry key kept on Health could not be opened before this: look for it again at the next tick.
      sentryLookedAt = -Infinity;
      return { webhookSecret: found.webhookSecret, copy: createGithubCopy({ db, app, changed }), app };
    },
    log: (line) => (line.includes("blocked") ? console.error(line) : console.log(line)),
  });
  const copyNow = (): { webhookSecret: string; copy: GithubCopy; app: GithubApp } | null => link.current();
  // What the console does to GitHub by itself: closing an issue its merged pull request did not (close-on-merge.ts).
  let acts: Acts | null = null;
  // The key start tokens are sealed with (starts.ts), made from the App's private key once that is stored.
  let startKey: Buffer | null = null;
  // The key provider keys connected on Health are sealed with (connections.ts), made from the same private key for its own use.
  let providerKey: Buffer | null = null;
  let closing = false;
  const closeMerged = async () => {
    if (!acts || closing) return;
    closing = true;
    try {
      const closed = await closeOnMerge({ db, acts, now: new Date(), log: (line) => console.error(line) });
      if (closed.length) {
        console.log(JSON.stringify({ event: "closed_on_merge", issues: closed }));
        announce(live, ["issues", "agents", "pulls"]);
      }
    } catch (error) {
      console.error(JSON.stringify({ event: "close_on_merge_failed", reason: error instanceof Error ? error.message : String(error) }));
    } finally {
      closing = false;
    }
  };
  // The owner's holds (holds.ts, #7035): a label set or taken off on GitHub is recorded, and each new hold is told to the
  // agents on it. A change that arrives while a sweep runs is swept straight after it, not left for the next change.
  let holding = false;
  let holdAgain = false;
  const holdSweep = async () => {
    if (holding) {
      holdAgain = true;
      return;
    }
    holding = true;
    try {
      do {
        holdAgain = false;
        // Each pass's failure is its own: a change that came in while it ran is still swept after it.
        try {
          const swept = await sweepHolds({ db, now: new Date(), log: (line) => console.error(line) });
          if (swept.found.length || swept.released.length || swept.told.length) {
            console.log(JSON.stringify({ event: "holds_swept", ...swept }));
            announce(live, ["issues", "agents"]);
          }
        } catch (error) {
          console.error(JSON.stringify({ event: "hold_sweep_failed", reason: error instanceof Error ? error.message : String(error) }));
        }
      } while (holdAgain);
    } finally {
      holding = false;
    }
  };
  // What the console closes by itself after a merge: the open pull requests the merge already included (close-included.ts).
  // A merge that arrives while a sweep runs is swept straight after it, not left for the next change.
  let sweeping = false;
  let sweepAgain = false;
  const closeIncludedPulls = async () => {
    const copy = copyNow();
    if (!acts || !copy) return;
    if (sweeping) {
      sweepAgain = true;
      return;
    }
    sweeping = true;
    try {
      do {
        sweepAgain = false;
        const swept = await closeIncluded({ db, app: copy.app, acts, now: new Date(), log: (line) => console.error(line) });
        if (swept.length) {
          for (const { merged, closed } of swept) console.log(JSON.stringify({ event: "closed_included", merged, pulls: closed }));
          announce(live, ["pulls", "issues", "agents"]);
        }
      } while (sweepAgain);
    } catch (error) {
      console.error(JSON.stringify({ event: "close_included_failed", reason: error instanceof Error ? error.message : String(error) }));
    } finally {
      sweeping = false;
    }
  };
  // Claims nobody works on any more are flagged, then given back to the board (stalls.ts). Without GitHub it only flags.
  const stalls = async () => {
    try {
      const app = copyNow()?.app ?? null;
      const pushedAt = app
        ? async (branch: string) => {
            const { body } = await app.get<{ commit?: { commit?: { committer?: { date?: string } } } }>(`/branches/${encodeURIComponent(branch)}`);
            const date = body.commit?.commit?.committer?.date;
            return date ? new Date(date) : null;
          }
        : null;
      const pass = await sweepStalls({ db, acts, now: new Date(), pushedAt, log: (line) => console.error(line) });
      if (pass.flagged.length || pass.released.length) {
        console.log(JSON.stringify({ event: "stalls_swept", flagged: pass.flagged, released: pass.released }));
        announce(live, ["stalls", "issues", "agents"]);
      }
    } catch (error) {
      console.error(JSON.stringify({ event: "stall_sweep_failed", reason: error instanceof Error ? error.message : String(error) }));
    }
  };
  // The manager's Anthropic key (#6877), held in memory only; null keeps the manager off. Its first use is step 2.
  let managerKey: string | null = null;
  let managerBlocked: string | null = null;
  // The reader of staging for `staging_query` (#7764), once its connection string is stored, and the string it was
  // made from, so a changed string makes a new pool and a removed one closes it.
  let staging: StagingReader | null = null;
  let stagingUrl: string | null = null;
  // The reader of Sentry (sentry.ts), once its token is stored, and why it could not be read when that failed.
  let sentry: Sentry | null = null;
  let sentryBlocked: string | null = null;
  // Where its token came from: connected on Health, or Infisical's fallback (#7072).
  let sentrySource: SentrySource = null;
  let sentryLookedAt = -Infinity;
  // Where the speed reader's Vercel token came from (#7401), and a pass started now, once `keepSpeed` exists below.
  let vercelSource: KeySource = null;
  let speedNow: () => void = () => {};
  // Sentry's and Vercel's keys connected on Health are read before Infisical's.
  const providerKeys = createConnections({ db, key: () => providerKey });
  // The official Claude CLI on this machine, which holds each account's sign-in and reads its meter (#7467).
  const cli = cliFromEnv();
  const server = createServer(
    createApp({
      cli,
      config,
      secrets,
      db,
      databaseVerified,
      font,
      web,
      github,
      backups: store !== null,
      copy: copyNow,
      copyBlocked: () => link.blocked(),
      githubState: () => link.state(),
      startKey: () => startKey,
      manager: () => ({ on: managerKey !== null, blocked: managerBlocked }),
      live,
      sentry: () => sentry,
      sentryBlocked: () => sentryBlocked,
      runQueue: true,
      sentrySource: () => sentrySource,
      sentryToken: () => speedSentryToken,
      vercelSource: () => vercelSource,
      staging: () => staging,
      // Beta Watch's reads (#7943): staging's string as held for staging_query, production's and the log token looked up on each use.
      team: createTeamReads({
        url: async (where) => (where === "staging" ? stagingUrl : await loadProductionReadUrl({ projectId: config.gcpProjectId, env })),
        logsToken: () => loadSupabaseLogsToken({ projectId: config.gcpProjectId, env }),
        fetch,
        ca,
      }),
      egress,
      connectionKey: () => providerKey,
      // A key kept or removed on Health is taken at the next minute's tick, not in five. A Vercel token also starts a
      // speed pass now, so it shows "read just now" without waiting for the five-minute mark. Only Vercel's: a pass
      // started on a Sentry change would still hold the token from before it until that minute's tick.
      connectionsChanged: (provider) => {
        sentryLookedAt = -Infinity;
        if (provider === "vercel") speedNow();
      },
    }),
  );
  const stopping = drainable(server);
  // A slow or silent client must not hold a connection open for long.
  server.requestTimeout = 30_000;
  server.headersTimeout = 15_000;
  // Ready means able to write: until the App is connected (or found not to be
  // stored), nothing listens, and Caddy holds the requests that arrive.
  await link.connectWithin(BOOT_WAIT_MS);
  server.listen(config.port, "127.0.0.1", () => {
    console.log(JSON.stringify({ event: "listening", port: config.port, release: config.release }));
    // Read GitHub once now, so the first person to open Health does not wait for it.
    void github.warm();
  });

  // Every hour: clear ended sessions, and make today's backup if there is
  // none yet. It is also what touches the database when nobody is signed in,
  // and a free Supabase project that sees no activity for a week is paused.
  const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));
  const hourly = async () => {
    await sweepSessions(db).catch((error: unknown) => console.error(JSON.stringify({ event: "sweep_failed", reason: reason(error) })));
    await sweepDeliveries(db).catch((error: unknown) => console.error(JSON.stringify({ event: "sweep_failed", reason: reason(error) })));
    await sweepDoor(db).catch((error: unknown) => console.error(JSON.stringify({ event: "sweep_failed", reason: reason(error) })));
    await sweepStarts(db).catch((error: unknown) => console.error(JSON.stringify({ event: "sweep_failed", reason: reason(error) })));
    await sweepTalk(db).catch((error: unknown) => console.error(JSON.stringify({ event: "sweep_failed", reason: reason(error) })));
    await sweepKeys(db).catch((error: unknown) => console.error(JSON.stringify({ event: "sweep_failed", reason: reason(error) })));
    await pruneUptime(db).catch((error: unknown) => console.error(JSON.stringify({ event: "sweep_failed", reason: reason(error) })));
    await pruneSpeed(db).catch((error: unknown) => console.error(JSON.stringify({ event: "sweep_failed", reason: reason(error) })));
    await pruneApiSpeed(db).catch((error: unknown) => console.error(JSON.stringify({ event: "sweep_failed", reason: reason(error) })));
    await pruneApiLoad(db).catch((error: unknown) => console.error(JSON.stringify({ event: "sweep_failed", reason: reason(error) })));
    await pruneEgress(db, new Date()).catch((error: unknown) => console.error(JSON.stringify({ event: "sweep_failed", reason: reason(error) })));
    await stalls();
    if (!store) return;
    try {
      const object = await backUpIfDue(db, store);
      if (object) console.log(JSON.stringify({ event: "backed_up", object }));
    } catch (error) {
      console.error(JSON.stringify({ event: "backup_failed", reason: reason(error) }));
    }
  };
  setTimeout(() => void hourly(), 60_000).unref();
  // Every minute: add what was read from the database into today's count (db-egress.ts, #7776).
  setInterval(
    () => void egress.flush(db, new Date()).catch((error: unknown) => console.error(JSON.stringify({ event: "egress_flush_failed", reason: reason(error) }))),
    60_000,
  ).unref();
  setInterval(() => void hourly(), 3_600_000).unref();
  // A build that never checked in gives its plan back within a few minutes of GIVE_BACK_MINUTES (#7087), not at the next hour.
  const giveBackNow = () =>
    void giveBack(db)
      .then((given) => {
        if (!given.length) return;
        console.log(JSON.stringify({ event: "starts_given_back", starts: given.map((one) => one.start) }));
        // A plan waits again and its card is open again: open pages and the sidebar's counts draw it.
        announce(live, ["cards", "plans", "agents", "issues"]);
      })
      .catch((error: unknown) => console.error(JSON.stringify({ event: "give_back_failed", reason: reason(error) })));
  setInterval(giveBackNow, 300_000).unref();
  // Every minute: each signed-in account's own usage meter says whether it has room for a new start (#7467).
  // One round at a time; a change in what the meters say is drawn on the open pages, and the start queue reads it on its next pass.
  let lastReads: MeterRead[] = [];
  const meters = oneAtATime(async () => {
    try {
      const read = await readMeters(db, cli, await readAccounts(db, new Date()), new Date());
      if (!read.length) return;
      console.log(JSON.stringify({ event: "meters_read", read }));
      if (!sameReads(read, lastReads)) announce(live, ["agents"]);
      lastReads = read;
    } catch (error) {
      console.error(JSON.stringify({ event: "meter_failed", reason: reason(error) }));
    }
  });
  setTimeout(() => void meters.tick(), 30_000).unref();
  setInterval(() => void meters.tick(), METER_EVERY_MS).unref();
  // Every plan's journey (#7178): the plans without one are worked out at boot, back to the first; a change reworks its
  // issue's journeys, and every five minutes the ones that can still change are worked out again, for what no change carried.
  const journeys = keepJourneys({ db, live, log: (line) => console.error(line) });
  void backfillJourneys(db)
    .then((written) => written && console.log(JSON.stringify({ event: "journeys_backfilled", written })))
    .catch((error: unknown) => console.error(JSON.stringify({ event: "journeys_failed", reason: reason(error) })));
  setInterval(() => void journeys.sweep(), 300_000).unref();

  // Every five minutes: connect to GitHub if that has become possible, then
  // bring the copy up to date. Deliveries from GitHub do the same within
  // seconds; this is for the ones that never arrived.
  const keepCopy = async () => {
    await link.connect();
    const connected = link.current();
    if (!connected) return;
    try {
      await connected.copy.refresh();
    } catch (error) {
      // Already written to the journal and to Health by the copy itself.
      console.error(JSON.stringify({ event: "github_copy_waiting", reason: reason(error) }));
    }
  };
  setTimeout(() => void keepCopy(), 5_000).unref();
  setInterval(() => void keepCopy(), 300_000).unref();

  // The manager's key is looked for every five minutes too, on a timer of its
  // own so a long copy of GitHub never holds it up: storing or removing it
  // needs no restart. A refused read keeps the key held before, and Health
  // shows the refusal beside the spend.
  const keepManagerKey = async () => {
    try {
      const found = await loadManagerKey({ projectId: config.gcpProjectId, env });
      if ((found !== null) !== (managerKey !== null)) console.log(JSON.stringify({ event: found ? "manager_key_stored" : "manager_key_removed" }));
      managerKey = found;
      managerBlocked = null;
    } catch (error) {
      // The reason names the secret and the refusal, never a value.
      managerBlocked = reason(error).slice(0, 300);
      console.error(JSON.stringify({ event: "manager_key_blocked", reason: managerBlocked }));
    }
  };
  setTimeout(() => void keepManagerKey(), 5_000).unref();
  setInterval(() => void keepManagerKey(), 300_000).unref();
  // Staging's read string, looked for every five minutes as the manager's key is: storing, changing or removing it
  // needs no restart. A refused read keeps the reader held before.
  const keepStaging = async () => {
    try {
      const found = await loadStagingReadUrl({ projectId: config.gcpProjectId, env });
      if (found === stagingUrl) return;
      const before = staging;
      staging = found ? createStagingReader(found, { ca }) : null;
      stagingUrl = found;
      console.log(JSON.stringify({ event: found ? "staging_read_stored" : "staging_read_removed" }));
      await before?.close().catch(() => {});
    } catch (error) {
      console.error(JSON.stringify({ event: "staging_read_blocked", reason: reason(error).slice(0, 300) }));
    }
  };
  setTimeout(() => void keepStaging(), 5_000).unref();
  setInterval(() => void keepStaging(), 300_000).unref();
  // Sentry: look for its token every five minutes until it is stored, so storing it needs no restart; once
  // connected, read every minute (every five where it sends a webhook, which is checked here every minute too).
  let sentrySecrets: SentrySecrets | null = null;
  // The token speed data reads the API with (speed.ts): what the last good look found, so a deleted token is let go
  // at once, while the New errors reader keeps the one it holds as before.
  let speedSentryToken: string | null = null;
  const keepSentry = async () => {
    // Looked for again every five minutes even once connected, so a client secret stored after the token, or a
    // rotated value, is taken without a restart.
    if (Date.now() - sentryLookedAt >= 300_000) {
      sentryLookedAt = Date.now();
      try {
        // The key connected on Health first; Infisical's (env or Secret Manager) is the fallback (connections.ts `sentryLookup`).
        const next = await sentryLookup(providerKeys, () => loadSentrySecrets({ projectId: config.gcpProjectId, env }), sentrySource);
        if ("use" in next) {
          sentryBlocked = null;
          sentrySource = next.source;
          const found = next.use;
          speedSentryToken = found.apiToken;
          const same = sentrySecrets && found.apiToken === sentrySecrets.apiToken && found.clientSecret === sentrySecrets.clientSecret;
          if (!same) {
            sentrySecrets = found;
            sentry = createSentry({ db, secrets: found, changed: () => announce(live, ["errors", "health"]), log: (line) => console.error(line) });
            console.log(JSON.stringify({ event: "sentry_configured", webhook: found.clientSecret !== null, source: sentrySource }));
          }
        } else if ("keep" in next) {
          // Infisical could not be read; the reader already on Infisical's token keeps it.
          sentryBlocked = next.blocked;
          console.error(JSON.stringify({ event: "sentry_blocked", reason: sentryBlocked }));
        } else {
          // Nothing kept and nothing (readable) in Infisical: stop, so a Disconnect is never undone by a failed read.
          sentryBlocked = next.blocked;
          sentrySource = null;
          speedSentryToken = null;
          if (next.blocked) console.error(JSON.stringify({ event: "sentry_blocked", reason: next.blocked }));
          if (sentry) {
            sentrySecrets = null;
            sentry = null;
            console.log(JSON.stringify({ event: "sentry_removed" }));
            announce(live, ["errors", "health"]);
          }
        }
      } catch (error) {
        // Reading the kept key failed (the database); the reader keeps what it had. The reason never holds a value.
        sentryBlocked = reason(error).slice(0, 300);
        console.error(JSON.stringify({ event: "sentry_blocked", reason: sentryBlocked }));
      }
    }
    await sentry?.tick().catch((error: unknown) => console.error(JSON.stringify({ event: "sentry_read_failed", reason: reason(error) })));
  };
  setTimeout(() => void keepSentry(), 10_000).unref();
  setInterval(() => void keepSentry(), 60_000).unref();

  // Every minute: check each domain due (uptime.ts TARGETS, #7071, #7183): production and the console every minute,
  // the staging API's Cloud Run state every 5 and the staging sites every 15. A changed state reaches an open Health page.
  const lastUp = new Map<string, boolean>();
  const keepUptime = async () => {
    try {
      let changed = false;
      for (const check of await probePass(db)) {
        if (lastUp.get(check.target) !== check.up) changed = true;
        lastUp.set(check.target, check.up);
      }
      if (changed) announce(live, ["health"]);
    } catch (error) {
      console.error(JSON.stringify({ event: "uptime_failed", reason: reason(error) }));
    }
  };
  // On the minute, so a 15-minute target falls on its quarter hour: each pass sets the next for the next minute's
  // start, so the timer never drifts across a minute (`dueAt` takes the nearest minute for the same reason).
  // A timer that fired just before the minute has already done that minute's pass, so the next waits for the one after.
  const untilNextMinute = () => {
    const wait = 60_000 - (Date.now() % 60_000);
    return wait < 1_000 ? wait + 60_000 : wait;
  };
  const nextUptime = () =>
    setTimeout(() => {
      nextUptime();
      void keepUptime();
    }, untilNextMinute()).unref();
  nextUptime();

  // Speed data (speed.ts, #7111): every five minutes on the five-minute mark, read how fast the API (Sentry, with
  // the token `keepSentry` holds) and the web app (Vercel) answer. The Vercel token is looked for on each pass: the
  // one connected on Health first, then Infisical's `VERCEL_READ_TOKEN` (connections.ts `vercelLookup`), so storing
  // either needs no restart. A refused look of Infisical keeps a token read from it before; one kept on Health and
  // disconnected is let go. A pass still running skips the next.
  let vercelToken: string | null = null;
  let vercelBlocked: string | null = null;
  const speedOnce = async (): Promise<void> => {
    try {
      try {
        const next = await vercelLookup(providerKeys, () => loadVercelToken({ projectId: config.gcpProjectId, env }), vercelSource);
        if ("use" in next) {
          // Logged by where it came from, never a value.
          if (vercelToken === null || next.source !== vercelSource) console.log(JSON.stringify({ event: "vercel_token_stored", source: next.source }));
          vercelToken = next.use;
          vercelSource = next.source;
          vercelBlocked = null;
        } else if ("keep" in next) {
          // Infisical could not be read; the token read from it before is kept.
          vercelBlocked = next.blocked.slice(0, 200);
          console.error(JSON.stringify({ event: "vercel_token_blocked", reason: vercelBlocked }));
        } else {
          if (vercelToken !== null) console.log(JSON.stringify({ event: "vercel_token_removed" }));
          vercelToken = null;
          vercelSource = null;
          vercelBlocked = next.blocked?.slice(0, 200) ?? null;
          if (vercelBlocked) console.error(JSON.stringify({ event: "vercel_token_blocked", reason: vercelBlocked }));
        }
      } catch (error) {
        // Reading the kept token failed (the database); the token held before is kept. The reason never holds a value.
        vercelBlocked = reason(error).slice(0, 200);
        console.error(JSON.stringify({ event: "vercel_token_blocked", reason: vercelBlocked }));
      }
      const keys = { sentry: speedSentryToken, vercel: vercelToken, blocked: { api: sentryBlocked?.slice(0, 200) ?? null, web: vercelBlocked } };
      const changed = await speedPass(db, keys, { log: (line) => console.error(line) });
      if (changed) announce(live, ["health"]);
    } catch (error) {
      console.error(JSON.stringify({ event: "speed_failed", reason: reason(error) }));
    }
  };
  // The five-minute mark skips a pass while one runs; a Vercel key change asked for meanwhile runs once it ends.
  const speedPasses = oneAtATime(speedOnce);
  const keepSpeed = speedPasses.tick;
  speedNow = speedPasses.now;
  // A little after the mark, so the window that just closed has reached the providers.
  const untilNextWindow = () => WINDOW_MS - (Date.now() % WINDOW_MS) + 30_000;
  const nextSpeed = () =>
    setTimeout(() => {
      nextSpeed();
      void keepSpeed();
    }, untilNextWindow()).unref();
  nextSpeed();

  // Load beside speed (#7513): the API's Cloud Run figures every 10 minutes (api-load.ts), and every hour the members
  // active in PostHog and each database's costliest statements (db-load.ts). Each says on Speed › API when it may not
  // read yet, and none throws into its timer. A pass still running skips the next.
  const loadPasses = oneAtATime(async () => {
    await cloudRunPass(db, { log: (line) => console.error(line) });
    announce(live, ["health"]);
  });
  setTimeout(() => void loadPasses.tick(), 90_000).unref();
  setInterval(() => void loadPasses.tick(), LOAD_EVERY_MS).unref();
  const loadHourly = oneAtATime(async () => {
    const posthog = await providerKeys.read("posthog").catch(() => null);
    await membersPass(db, posthog?.host ? { key: posthog.key, host: posthog.host } : null, { log: (line) => console.error(line) });
    // A reader of one connection for each database, made for the pass and closed after it: nothing is held between hours.
    // A refused look of Secret Manager is said as that on the page, never as a string not stored.
    const productionUrl = await loadProductionReadUrl({ projectId: config.gcpProjectId, env }).catch((error: unknown) => {
      console.error(JSON.stringify({ event: "production_read_blocked", reason: reason(error).slice(0, 300) }));
      return new Error(`Secret Manager could not be read for PRODUCTION_READ_DATABASE_URL: ${reason(error).slice(0, 200)}`);
    });
    const staging = stagingUrl ? createDbStatsReader(stagingUrl, { ca }) : null;
    const production = typeof productionUrl === "string" ? createDbStatsReader(productionUrl, { ca }) : productionUrl;
    try {
      await databasePass(db, { staging, production }, { log: (line) => console.error(line) });
    } finally {
      await Promise.all([staging?.close(), production instanceof Error ? undefined : production?.close()].map((closing) => closing?.catch(() => {})));
    }
    announce(live, ["health"]);
  });
  setTimeout(() => void loadHourly.tick(), 120_000).unref();
  setInterval(() => void loadHourly.tick(), 3_600_000).unref();

  const stop = (signal: string) => {
    console.log(JSON.stringify({ event: "stopping", signal }));
    // Calls in flight are answered; new ones wait at Caddy for the next process (drain.ts).
    stopping.drain({ before: () => live.close(), after: () => egress.flush(db, new Date()).catch(() => {}).then(() => db.close()), exit: (code) => process.exit(code) });
  };
  process.on("SIGTERM", () => stop("SIGTERM"));
  process.on("SIGINT", () => stop("SIGINT"));
}

main().catch((error: unknown) => {
  // The message only: a connection error can carry the connection string.
  const reason = error instanceof Error ? error.message : String(error);
  const hint = bootHint(reason);
  console.error(JSON.stringify({ event: "boot_failed", reason, ...(hint ? { hint } : {}) }));
  process.exit(1);
});
