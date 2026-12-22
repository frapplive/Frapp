#!/usr/bin/env node

// Watch a new API revision after it takes traffic, and move traffic back to
// the last proven revision by itself when it fails (#7641).
//
// ── Why ─────────────────────────────────────────────────────────────────────
// The deploy checks a new revision before traffic moves (deploy-cloud-run.mjs:
// `candidate.<API host>` must serve the commit) and once just after (the
// served-commit and client checks). Neither sees a build that comes up and
// then fails: a route that 500s once a pool warms, a crash loop a minute in.
// The backend is going to deploy to members on every merge with no person in
// between, so the deploy itself has to notice and put the previous build back.
// Undoing a Cloud Run deploy is a traffic write, seconds, no rebuild. The
// console's release script is the model: it checks its own health after a
// switch and switches back by itself (scripts/gcp/console/console-release.mjs).
//
// ── The signal, at one chapter's traffic ────────────────────────────────────
// A rate over ten minutes of one chapter's requests is noise, so the watch
// makes its own traffic. Every round (a minute) it asks, through the public
// API host as every check here does (the service takes only the balancer's
// traffic):
//   - /health/ready: ready, and serving the watched commit
//     (verify-served-commit.mjs, with a short budget);
//   - the client checks of smoke-deployed-api.mjs that the API answers itself:
//     the two CORS preflights and GET /v1/client-policy per platform. The
//     attachment-copy check is left out: it asks a Supabase Edge Function,
//     which a traffic move can't change, so its failure would roll back a
//     build that isn't at fault.
// Two failed rounds in a row roll back: one failed round can be a blip of the
// balancer or the database that the old build would have hit too.
//
// And, when it can read it, Sentry: the `frapp-api` project's release for the
// commit (the API reports `release` = its commit, sentry-options.ts), whose
// `newGroups` counts issues first seen on that release. A count above the one
// read when the watch began rolls back: an error this release introduced. It
// is read with SENTRY_AUTH_TOKEN, the org:ci token the builds upload with.
// Whether that token reads this endpoint could not be checked where this was
// written (sentry.io is outside the agent sandbox), so any answer it can't
// judge is `unverifiable`, logged, and never rolls back. The count is this
// environment's: staging and production run the same commits and report to one
// project, and an error only staging hit must not roll production back. No
// release in the answer is one with no event in this environment yet: zero.
//
// What it cannot see, by construction: member routes the probes don't call
// (only real traffic reaching Sentry covers them), reminders, pushes and
// nightly jobs that don't run in the window, realtime (Supabase's, not the
// API's), a wrong answer with a 200, and issues first seen between the traffic
// move and the watch's first Sentry read. An issue staging saw first isn't new
// when production hits it (until staging is retired, #7643). A refactor
// that moves an old error to a new grouping is a new issue to Sentry.
//
// ── Rollback, and never fighting anyone ─────────────────────────────────────
// It rolls back to the revision tagged `known-good` (deploy-cloud-run.mjs),
// the newest one that finished a clean watch; a clean watch moves the tag to
// the revision it watched. A watch cut short leaves the tag where it was, so a
// bad build followed quickly by another never rolls back onto an unproven one.
//
// The rollback writes traffic only (`updateMask=traffic`) with the etag read
// in the same round, so it is refused if anything changed the service since:
// a newer deploy, or a person. Every round reads the service first. Once the
// watched revision no longer takes all traffic, the watch ends `superseded`
// (another revision took it: a newer deploy, which gets its own watch) or
// `moved-by-hand` (it went back to `known-good`), rolls nothing back, and
// passes. After a rollback the run fails and its workflow raises one alert;
// nothing is redeployed, and the next merge deploys as usual.
//
// The tag moves only while no `candidate` tag is on the service: a deploy
// between its first write and its traffic move holds an etag this write would
// invalidate, failing that deploy. It waits up to TAG_MOVE_WAIT_MS for one to
// finish, then leaves the tag on the older proven revision and says so. A
// deploy that has read the service but not yet written it can't be seen; its
// first write retries once when the etag is refused (deploy-cloud-run.mjs).
//
// The rollback takes a traffic list, so a wider dial later (the owner's
// chapter first, then 10% / 50% / everyone) passes its own steps; none are
// built here.
//
// ── Known limits, stated rather than solved ─────────────────────────────────
// A rollback moves code, not data: rows a bad build wrote stay. The deploy
// boots the rollback target on the migrated database before applying
// (live-api-image.mjs lists it), but that boot is a floor: readiness and the
// client checks, not every route, so a migration that breaks a member route
// the old build reads still passes it. The rollback target also keeps the
// secret versions pinned when it was deployed, so a credential revoked since
// reaches it at its cold start. A rollback moves the API only; a web build
// that shipped with it stays.
//
// ── Verdicts (the `verdict` output: one word, nothing else) ─────────────────
//   clean            — every round passed; `known-good` moved to it
//   rolled-back      — failed; traffic moved back to `known-good`
//   not-rolled-back  — failed, and the rollback was refused, or there was no
//                      proven revision to go back to: a person decides
//   superseded       — another revision took the traffic during the watch
//   moved-by-hand    — traffic went back to `known-good` during the watch
//   nothing-to-watch — the service doesn't serve this run's commit (the deploy
//                      didn't move the API), or it is already proven
//   error            — the watch itself broke (it couldn't read the service)
// The output carries one word because the Infisical injection masks values
// and the runner drops an output holding one (verify-sentry-sourcemaps.mjs).
//
// Env inputs: TARGET_ENVIRONMENT, DEPLOY_SHA (the commit the deploy shipped;
// staging passes DEPLOY_TITLE, Deploy staging's run title, instead),
// GCP_PROJECT_ID, GCP_REGION, CLOUD_RUN_SERVICE, CLOUD_RUN_DEPLOYER,
// CLOUD_RUN_PROVIDER, API_HEALTHCHECK_URL, API_WATCH_MINUTES, TRUSTED_SHA (for
// the client checks). Optional: WATCH_REVISION (production passes the revision
// its deploy step made; staging finds it by commit), SENTRY_AUTH_TOKEN,
// SENTRY_URL, SERVICE_LABEL, GITHUB_OUTPUT, GITHUB_STEP_SUMMARY.
//
// Exits 0 on clean, superseded, moved-by-hand and nothing-to-watch; 1 otherwise.
// Unit tests: `scripts/ci/__tests__/api-watch.test.mjs`.

import { appendFileSync } from "node:fs";

import {
  CANDIDATE_TAG,
  KNOWN_GOOD_TAG,
  REVISION,
  getRevision,
  getService,
  servingTargets,
  taggedRevision,
  writeService,
} from "./deploy-cloud-run.mjs";
import { requireEnv } from "./lib/env.mjs";
import { deployerAccessToken } from "./lib/gcp.mjs";
import { fetchWithRetry } from "./lib/http.mjs";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";
import { createClock } from "./lib/polling.mjs";
import { stagingRunSha } from "./lib/staging-run-title.mjs";
import { SMOKE_RETRY_METHODS, runSmokeChecks } from "./smoke-deployed-api.mjs";
import { DEFAULT_SENTRY_URL, SENTRY_ORG } from "./verify-sentry-sourcemaps.mjs";
import { verifyServedCommit } from "./verify-served-commit.mjs";

export const WATCH_INTERVAL_MS = 60 * 1000;
export const FAILED_ROUNDS_TO_ROLL_BACK = 2;
export const TAG_MOVE_WAIT_MS = 5 * 60 * 1000;
export const TAG_MOVE_POLL_MS = 20 * 1000;
export const SENTRY_PROJECT = "frapp-api";
/** Reads of the service that may fail in a row before the watch gives up (`error`). */
export const READ_FAILURES_TO_STOP = 3;

export const VERDICTS = Object.freeze([
  "clean",
  "rolled-back",
  "not-rolled-back",
  "superseded",
  "moved-by-hand",
  "nothing-to-watch",
  "error",
]);
export const PASSING_VERDICTS = new Set(["clean", "superseded", "moved-by-hand", "nothing-to-watch"]);

const COMMIT = /^[0-9a-f]{40}$/;

/** Does `revision` take all of the service's traffic? */
export function servesAll(service, revision) {
  return servingTargets(service).some((t) => t.revision === revision && t.percent === 100);
}

/**
 * Traffic for a rollback: all of it to `knownGood`, which keeps its tag, and
 * nothing else. A `candidate` tag (a newer deploy between its first write and
 * its traffic move) is dropped too: that deploy's etag-guarded writes are
 * refused after this one, including the one that would drop its tag, so
 * keeping it would leave an unproven revision, which holds every secret,
 * answering on the public candidate host. That deploy then fails for a person.
 */
export function rollbackTraffic(knownGood) {
  return [{ type: REVISION, revision: knownGood, percent: 100, tag: KNOWN_GOOD_TAG }];
}

/**
 * The service's traffic as written (`traffic`, not the observed statuses),
 * with `tag` moved onto `revision`: off wherever it was (a target left with no
 * traffic and no tag is dropped), onto the revision's own untagged target, or
 * a new 0% one.
 */
export function retagTraffic(service, tag, revision) {
  const targets = [];
  for (const target of service?.traffic ?? []) {
    if (target.tag !== tag) {
      targets.push(target);
      continue;
    }
    const { tag: _moved, ...rest } = target;
    if ((rest.percent ?? 0) > 0) targets.push(rest);
  }
  const own = targets.findIndex((t) => t.type === REVISION && t.revision === revision && !t.tag);
  if (own >= 0) targets[own] = { ...targets[own], tag };
  else targets.push({ type: REVISION, revision, percent: 0, tag });
  return targets;
}

// ── Sentry ───────────────────────────────────────────────────────────────────

/** The release list, filtered to one: Sentry's own page for a release ignores `environment`. */
export function sentryReleaseUrl({ baseUrl = DEFAULT_SENTRY_URL, org = SENTRY_ORG, project = SENTRY_PROJECT, release, environment }) {
  const query = new URLSearchParams({ projectSlug: project, environment, query: release });
  return `${baseUrl.replace(/\/+$/, "")}/api/0/organizations/${encodeURIComponent(org)}/releases/?${query}`;
}

/**
 * Issues first seen on the release in `environment`: `{ count }`, or `{ count: null, note }`
 * when there is no answer to judge. Never throws.
 */
export async function readNewIssues({ token, sha, environment, baseUrl = DEFAULT_SENTRY_URL, fetchImpl = fetch }) {
  if (!token) return { count: null, note: "not asked: this job has no SENTRY_AUTH_TOKEN" };
  if (!environment) return { count: null, note: "unverifiable: no environment to ask about" };
  let response;
  try {
    response = await fetchWithRetry(
      sentryReleaseUrl({ baseUrl, release: sha, environment }),
      { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" } },
      { fetchImpl, attempts: 2, timeoutMs: 10_000 },
    );
  } catch (error) {
    return { count: null, note: `unverifiable: no answer (${error?.message ?? error})` };
  }
  const body = await response.json().catch(() => null);
  if (!response.ok) return { count: null, note: `unverifiable: HTTP ${response.status}` };
  if (!Array.isArray(body)) return { count: null, note: "unverifiable: the answer is not a list of releases" };
  const release = body.find((entry) => entry?.version === sha);
  if (!release) return { count: 0, note: "no release yet, so no issue first seen on it" };
  const count = release.projects?.find((entry) => entry?.slug === SENTRY_PROJECT)?.newGroups;
  if (!Number.isInteger(count)) return { count: null, note: "unverifiable: the answer has no newGroups count" };
  return { count };
}

// ── One round's verdict ──────────────────────────────────────────────────────

/**
 * Whether this round rolls back, and why. `failedRounds` is how many rounds in
 * a row have failed their probes, this one included.
 */
export function judgeRound({ probe, sentry, baseline, failedRounds }) {
  const failed = probe.ok ? 0 : failedRounds + 1;
  if (failed >= FAILED_ROUNDS_TO_ROLL_BACK) {
    return { failedRounds: failed, rollBackBecause: `${failed} probe rounds in a row failed: ${probe.failures.join("; ")}` };
  }
  if (baseline?.count != null && sentry?.count != null && sentry.count > baseline.count) {
    const rise = sentry.count - baseline.count;
    return {
      failedRounds: failed,
      rollBackBecause: `Sentry saw ${rise} new issue${rise === 1 ? "" : "s"} first seen on this release during the watch (${baseline.count} → ${sentry.count})`,
    };
  }
  return { failedRounds: failed, rollBackBecause: null };
}

/** How the watched revision lost its traffic. */
function lostTraffic(service, revision) {
  const knownGood = taggedRevision(service, KNOWN_GOOD_TAG);
  const serving = servingTargets(service);
  const now = serving.map((t) => `${t.revision} ${t.percent}%`).join(", ") || "nothing";
  if (serving.length === 1 && serving[0].revision === knownGood && knownGood !== revision) {
    return { verdict: "moved-by-hand", reason: `traffic went back to ${knownGood} (${KNOWN_GOOD_TAG}) during the watch; nothing rolled back` };
  }
  return {
    verdict: "superseded",
    reason: `${revision} no longer takes all traffic (now: ${now}): a newer deploy, whose revision gets its own watch, or a person`,
  };
}

// ── The watch ────────────────────────────────────────────────────────────────

/**
 * Watch `revision` for `minutes`. Every dependency is injected:
 *   readService()          → the Cloud Run service resource
 *   probe()                → { ok, failures: [string] }
 *   readSentry()           → { count, note? }
 *   writeTraffic({ traffic, etag, what }) → resolves, or throws when refused
 */
export async function watchRevision({
  revision,
  minutes,
  intervalMs = WATCH_INTERVAL_MS,
  readService,
  probe,
  readSentry,
  writeTraffic,
  clock = createClock(),
  logger = console,
  tagMoveWaitMs = TAG_MOVE_WAIT_MS,
  tagMovePollMs = TAG_MOVE_POLL_MS,
}) {
  const startedAt = clock.now();
  const deadline = startedAt + minutes * 60 * 1000;
  const rounds = [];
  const baseline = await readSentry();
  let latestSentry = baseline;
  let failedRounds = 0;
  let readFailures = 0;
  const done = (fields) => ({ revision, minutes, startedAt, endedAt: clock.now(), rounds, baseline, latestSentry, ...fields });

  for (;;) {
    let service;
    try {
      service = await readService();
      readFailures = 0;
    } catch (error) {
      // Says nothing about the API, so it judges nothing; only a run of them
      // ends the watch, which then can neither see nor undo anything.
      readFailures += 1;
      logger.log?.(`::warning::[watch] Could not read the service (${error.message}).`);
      if (readFailures >= READ_FAILURES_TO_STOP) {
        return done({ verdict: "error", reason: `the service could not be read ${readFailures} times in a row (${error.message}); the watch stopped and rolled nothing back` });
      }
      // Never a reason to end the watch: a round whose read failed probed
      // nothing, so the watch goes on until a round does, or the reads stop.
      await clock.sleep(intervalMs);
      continue;
    }
    if (!servesAll(service, revision)) return done(lostTraffic(service, revision));

    const probed = await probe();
    latestSentry = await readSentry();
    const judged = judgeRound({ probe: probed, sentry: latestSentry, baseline, failedRounds });
    failedRounds = judged.failedRounds;
    rounds.push({ at: clock.now() - startedAt, ok: probed.ok, failures: probed.failures, sentry: latestSentry });
    logger.log?.(
      `[watch] round ${rounds.length}: ${probed.ok ? "probes passed" : `probes failed (${probed.failures.join("; ")})`}; ` +
        `Sentry ${latestSentry.count ?? latestSentry.note}.`,
    );

    if (judged.rollBackBecause) {
      return done(await rollBack({ service, revision, because: judged.rollBackBecause, readService, writeTraffic, logger }));
    }
    // A failed last round isn't a pass: one more round settles it, either way.
    if (clock.now() + intervalMs > deadline && failedRounds === 0) break;
    await clock.sleep(intervalMs);
  }

  if (rounds.length === 0) {
    return done({ verdict: "error", reason: "no round could read the service, so nothing was judged and nothing rolled back" });
  }

  const moved = await moveKnownGood({ revision, readService, writeTraffic, clock, logger, tagMoveWaitMs, tagMovePollMs });
  return done({ verdict: "clean", reason: `every round passed for ${minutes} minutes; ${moved}` });
}

async function rollBack({ service, revision, because, readService, writeTraffic, logger }) {
  const knownGood = taggedRevision(service, KNOWN_GOOD_TAG);
  if (!knownGood || knownGood === revision) {
    return {
      verdict: "not-rolled-back",
      reason: `${because}. There is no proven revision to move back to (no ${KNOWN_GOOD_TAG} tag on another revision), so traffic stays on ${revision} for a person to decide`,
    };
  }
  logger.log?.(`[watch] ${because}. Moving all traffic back to ${knownGood}.`);
  try {
    await writeTraffic({ traffic: rollbackTraffic(knownGood), etag: service.etag, what: `Moving traffic back to ${knownGood}` });
  } catch (error) {
    // Refused, most likely by the etag: something changed the service since
    // this round read it. If the watched revision lost its traffic, that is
    // what changed, and it's no longer this watch's to undo.
    const now = await readService().catch(() => null);
    if (now && !servesAll(now, revision)) {
      const lost = lostTraffic(now, revision);
      return { ...lost, reason: `${because}, but before the rollback landed ${lost.reason}` };
    }
    return {
      verdict: "not-rolled-back",
      reason: `${because}. The rollback to ${knownGood} was refused (${error.message}): the service changed under the watch, so traffic was left for a person`,
    };
  }
  return { verdict: "rolled-back", reason: `${because}. All traffic is back on ${knownGood}, the last revision that finished a clean watch`, rolledBackTo: knownGood };
}

async function moveKnownGood({ revision, readService, writeTraffic, clock, logger, tagMoveWaitMs, tagMovePollMs }) {
  const giveUpAt = clock.now() + tagMoveWaitMs;
  let last = "";
  for (;;) {
    let service = null;
    try {
      service = await readService();
    } catch (error) {
      last = `could not read the service (${error.message})`;
    }
    if (service) {
      if (taggedRevision(service, KNOWN_GOOD_TAG) === revision) return `${KNOWN_GOOD_TAG} is already on ${revision}`;
      const deploying = taggedRevision(service, CANDIDATE_TAG);
      if (deploying) {
        last = `a deploy is checking ${deploying} (${CANDIDATE_TAG}), and moving the tag now would refuse its traffic move`;
      } else {
        try {
          await writeTraffic({ traffic: retagTraffic(service, KNOWN_GOOD_TAG, revision), etag: service.etag, what: `Moving ${KNOWN_GOOD_TAG} to ${revision}` });
          return `${KNOWN_GOOD_TAG} moved to ${revision}`;
        } catch (error) {
          last = `the tag write was refused (${error.message})`;
        }
      }
    }
    if (clock.now() + tagMovePollMs > giveUpAt) break;
    logger.log?.(`[watch] Not moving ${KNOWN_GOOD_TAG} yet: ${last}.`);
    await clock.sleep(tagMovePollMs);
  }
  logger.log?.(`::warning::[watch] ${KNOWN_GOOD_TAG} was not moved to ${revision}: ${last}. It stays on the older proven revision.`);
  return `${KNOWN_GOOD_TAG} was NOT moved (${last}); it stays on the older proven revision`;
}

// ── Finding what to watch ────────────────────────────────────────────────────

/** A revision's commit label, read from Cloud Run. */
export async function revisionCommit({ name, revision, token, fetchImpl = fetch }) {
  const body = await getRevision({ name, revision, token, fetchImpl });
  return (body?.labels?.commit ?? "").toLowerCase();
}

/**
 * The revision to watch for `sha`: the one taking all traffic, when it runs
 * that commit and isn't already proven. Otherwise `{ revision: null, reason }`.
 */
export async function findWatchTarget({ service, sha, readCommit }) {
  const serving = servingTargets(service);
  if (serving.length !== 1 || serving[0].percent !== 100) {
    const now = serving.map((t) => `${t.revision} ${t.percent}%`).join(", ") || "nothing";
    return { revision: null, reason: `no single revision takes all traffic (now: ${now})` };
  }
  const { revision } = serving[0];
  const commit = await readCommit(revision);
  if (commit !== sha.toLowerCase()) {
    return { revision: null, reason: `${revision} serves ${commit || "an unlabelled commit"}, not ${sha}: this run moved no API traffic, or a newer deploy already has` };
  }
  if (taggedRevision(service, KNOWN_GOOD_TAG) === revision) {
    return { revision: null, reason: `${revision} already finished a clean watch (it carries ${KNOWN_GOOD_TAG})` };
  }
  return { revision };
}

// ── Report ───────────────────────────────────────────────────────────────────

function minutesSeconds(ms) {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}m${String(s % 60).padStart(2, "0")}s`;
}

const sentryText = (s) => (s?.count != null ? `${s.count}${s.note ? ` (${s.note})` : ""}` : (s?.note ?? "not read"));

/** The step summary: what was watched, for how long, and why it did or didn't roll back. */
export function summarize(result, { label = "API" } = {}) {
  const lines = [
    `### ${label}: API watch — \`${result.verdict}\``,
    "",
    result.revision ? `Watched **${result.revision}**${result.minutes ? ` for up to ${result.minutes} minutes` : ""}.` : "Watched nothing.",
    "",
    `**Verdict:** ${result.reason}.`,
  ];
  if (result.startedAt != null && result.endedAt != null) {
    lines.push("", `From ${new Date(result.startedAt).toISOString()} to ${new Date(result.endedAt).toISOString()} (${minutesSeconds(result.endedAt - result.startedAt)}).`);
  }
  if (result.baseline || result.latestSentry) {
    lines.push("", `Sentry issues first seen on this release (\`${SENTRY_PROJECT}\`): ${sentryText(result.baseline)} at the start, ${sentryText(result.latestSentry)} at the end.`);
  }
  if (result.rounds?.length) {
    lines.push("", "| Round | At | Probes | Sentry |", "|---|---|---|---|");
    result.rounds.forEach((r, i) => {
      const probes = r.ok ? "passed" : `failed: ${r.failures.join("; ").replaceAll("|", "\\|")}`;
      lines.push(`| ${i + 1} | ${minutesSeconds(r.at)} | ${probes} | ${sentryText(r.sentry).replaceAll("|", "\\|")} |`);
    });
  }
  lines.push(
    "",
    "What it can't see: member routes the probes don't call (only real traffic reaching Sentry covers them), reminders, pushes and nightly jobs, realtime, and a wrong answer with a 200.",
  );
  return `${lines.join("\n")}\n`;
}

// ── CLI entry ───────────────────────────────────────────────────────────────

/** One attempt, a 10 s ceiling, one retry: a round must not take minutes when the API is down. */
export function quickFetch(url, init) {
  return fetchWithRetry(url, init, { retryMethods: SMOKE_RETRY_METHODS, attempts: 2, timeoutMs: 10_000, backoffMs: [1000] });
}

/** The probes one round makes: ready on the commit, and the client checks the API answers itself. */
export function makeProbe({ healthUrl, sha, env, label, fetchImpl = quickFetch, logger = { log() {} } }) {
  return async () => {
    const failures = [];
    const served = await verifyServedCommit({
      healthUrl,
      sha,
      label,
      fetchImpl,
      pollIntervalMs: 5_000,
      overallTimeoutMs: 20_000,
      logger,
    });
    if (served.status !== "success") failures.push(`served commit: ${served.message}`);
    const results = await runSmokeChecks({ env: { ...env, API_HEALTHCHECK_URL: healthUrl }, fetchImpl, copyFunction: false });
    for (const r of results) if (r.verdict === "fail") failures.push(`${r.check}: ${r.message}`);
    return { ok: failures.length === 0, failures };
  };
}

function writeOutputs(result, label) {
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `verdict=${result.verdict}\n`);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summarize(result, { label }));
}

function watchMinutes() {
  const minutes = Number(requireEnv("API_WATCH_MINUTES"));
  if (!Number.isInteger(minutes) || minutes < 1) throw new Error("API_WATCH_MINUTES must be a whole number of minutes, 1 or more.");
  return minutes;
}

async function main() {
  const label = process.env.SERVICE_LABEL ?? "API";
  // Production passes its commit; staging passes Deploy staging's run title,
  // read by the one parser of it (lib/staging-run-title.mjs).
  const sha = (process.env.DEPLOY_SHA || stagingRunSha({ display_title: process.env.DEPLOY_TITLE }) || "").toLowerCase();
  if (!COMMIT.test(sha)) throw new Error(`Neither DEPLOY_SHA nor DEPLOY_TITLE names a full commit SHA (got "${sha}").`);
  const environment = requireEnv("TARGET_ENVIRONMENT");
  const minutes = watchMinutes();
  const healthUrl = requireEnv("API_HEALTHCHECK_URL");
  requireEnv("TRUSTED_SHA");
  const name = `projects/${requireEnv("GCP_PROJECT_ID")}/locations/${requireEnv("GCP_REGION")}/services/${requireEnv("CLOUD_RUN_SERVICE")}`;
  const token = await deployerAccessToken({ provider: requireEnv("CLOUD_RUN_PROVIDER"), serviceAccount: requireEnv("CLOUD_RUN_DEPLOYER") });
  console.log(`::add-mask::${token}`);
  const readService = async () => {
    const service = await getService({ name, token, fetchImpl: fetch });
    if (!service) throw new Error(`Cloud Run has no service ${name}.`);
    return service;
  };

  let result;
  try {
    let revision = process.env.WATCH_REVISION || null;
    if (!revision) {
      const target = await findWatchTarget({
        service: await readService(),
        sha,
        readCommit: (rev) => revisionCommit({ name, revision: rev, token }),
      });
      if (!target.revision) result = { verdict: "nothing-to-watch", reason: target.reason };
      revision = target.revision;
    }
    if (revision) {
      console.log(`[${label}] Watching ${revision} (${environment}, commit ${sha}) for ${minutes} minutes.`);
      result = await watchRevision({
        revision,
        minutes,
        readService,
        probe: makeProbe({ healthUrl, sha, env: { ...process.env, TARGET_ENVIRONMENT: environment }, label }),
        readSentry: () => readNewIssues({ token: process.env.SENTRY_AUTH_TOKEN, sha, environment, baseUrl: process.env.SENTRY_URL || DEFAULT_SENTRY_URL }),
        writeTraffic: ({ traffic, etag, what }) =>
          writeService({ name, body: { traffic, etag }, token, what, updateMask: "traffic", fetchImpl: fetch, clock: createClock(), logger: console }),
      });
    }
  } catch (error) {
    result = { verdict: "error", reason: `the watch itself failed: ${error.message}` };
  }

  writeOutputs(result, label);
  const line = `[${label}] API watch: ${result.verdict}. ${result.reason}.`;
  if (PASSING_VERDICTS.has(result.verdict)) {
    console.log(`✅ ${line}`);
    return;
  }
  console.error(`::error::${line}`);
  process.exit(1);
}

if (isInvokedDirectly(import.meta.url)) {
  main().catch((error) => {
    console.error(`::error::${error.message}`);
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, "verdict=error\n");
    process.exit(1);
  });
}
