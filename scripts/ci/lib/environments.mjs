// Environment identity, read from `.github/environments.json`.
//
// Before this existed, "which Supabase project is production?" was answered by
// whatever `SUPABASE_PROJECT_REF` happened to hold in the job's environment —
// which is to say, by an Infisical folder and a workflow's `env-slug:` line,
// neither of which the repo could check. `run-migration.mjs` took an `--env`
// argument, validated it, printed it, and then ignored it entirely: `--env
// staging` and `--env production` were the same program, and a misconfigured
// ref would have applied to the wrong database under the right label.
//
// So the ref belongs somewhere the repo can assert against. A project ref is
// not a secret — it is already published in frapp-internal/database/backups.mdx,
// CLOUD_SANDBOX.md and the live-verification skill, and on its own it grants
// nothing without `SUPABASE_ACCESS_TOKEN`. Naming it here costs no secrecy and
// buys the fence in `run-migration.mjs`.
//
// Resolution is from THIS FILE's location, not `process.cwd()`, so a script
// invoked from a subdirectory reads the same config as one invoked from the
// repo root.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const CONFIG_PATH = fileURLToPath(new URL("../../../.github/environments.json", import.meta.url));

/** Environment names this repo deploys. Order is deliberate: staging first. */
export const ENVIRONMENTS = ["staging", "production"];

/**
 * The environments a deploy migrates, whose applied migrations the gates read.
 * Staging is in the config only until its database is deleted (#7643): nothing
 * deploys to it, so what it holds says nothing about a new migration.
 */
export const MIGRATED_ENVIRONMENTS = ["production"];

/**
 * The same shape the Supabase Management API and the CLI both accept. Matching
 * `run-migration.mjs`'s historical pattern exactly, so tightening the fence
 * cannot start rejecting a ref that used to be accepted.
 */
export const SUPABASE_PROJECT_REF_PATTERN = /^[a-z0-9]{15,20}$/;

/**
 * Parse and validate the config.
 *
 * Fails LOUDLY rather than falling back to a built-in default. A default would
 * make a missing or truncated config file read as "staging is whatever the
 * environment says", which is precisely the unverifiable state this module was
 * added to remove — and it would do so silently, on the one code path that
 * writes to a production database.
 */
export function parseEnvironments(text, { source = CONFIG_PATH } = {}) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new Error(`${source} is not valid JSON: ${error.message}`);
  }

  const environments = parsed?.environments;
  if (!environments || typeof environments !== "object") {
    throw new Error(`${source} has no "environments" object.`);
  }

  const resolved = {};
  for (const name of ENVIRONMENTS) {
    const entry = environments[name];
    if (!entry) throw new Error(`${source} does not define the "${name}" environment.`);

    const ref = entry.supabaseProjectRef;
    if (typeof ref !== "string" || !SUPABASE_PROJECT_REF_PATTERN.test(ref)) {
      throw new Error(
        `${source}: "${name}".supabaseProjectRef must be 15-20 lowercase alphanumeric ` +
          `characters (got ${JSON.stringify(ref)}).`,
      );
    }
    resolved[name] = {
      name,
      supabaseProjectRef: ref,
      supabaseProjectName: entry.supabaseProjectName ?? name,
      infisicalEnvSlug: entry.infisicalEnvSlug ?? null,
      // Opt-out for `check-migration-order.mjs`, which otherwise reads an empty
      // migration history as "unreadable" rather than "clean" — both real
      // projects permanently hold `00000000000000_initial_schema`, so empty is
      // a wrong ref or a mis-scoped token, not a fresh database. A genuinely new
      // project sets this until its first migration lands.
      allowEmptyMigrationHistory: entry.allowEmptyMigrationHistory === true,
    };
  }

  // Two environments pointing at one database would make the fence in
  // `run-migration.mjs` assert nothing while looking like it asserted
  // something — the worst of the available failures, since it reads green.
  const refs = new Set(ENVIRONMENTS.map((n) => resolved[n].supabaseProjectRef));
  if (refs.size !== ENVIRONMENTS.length) {
    throw new Error(
      `${source}: two environments share a supabaseProjectRef. Each environment must name a ` +
        `distinct project, or the environment fence asserts nothing.`,
    );
  }

  return resolved;
}

let cached = null;

/** The config file's text, or an error that names the file. */
function readConfig(path, readFile) {
  try {
    return readFile(path, "utf8");
  } catch (error) {
    throw new Error(`Could not read ${path}: ${error.message}`);
  }
}

/** A check that a config value is a string of the right shape; `prefix` says where in the file it sits. */
const checker = (source, prefix) => (value, pattern, what) => {
  if (typeof value !== "string" || !pattern.test(value)) {
    throw new Error(`${source}: ${prefix}${what} must match ${pattern} (got ${JSON.stringify(value)}).`);
  }
  return value;
};

/** The GitHub sign-in provider `scripts/gcp/` makes in every project a workflow deploys to. */
const workloadIdentityProvider = (projectNumber) =>
  `projects/${projectNumber}/locations/global/workloadIdentityPools/${WORKLOAD_IDENTITY_POOL}` +
  `/providers/${WORKLOAD_IDENTITY_PROVIDER}`;

/**
 * Every environment, keyed by name. Cached — the file cannot change mid-run.
 *
 * The cache is used ONLY for the no-argument call. Keying it on `path` alone
 * meant an injected `readFile` was silently ignored once anything in the
 * process had read the real config: the guard passed, the fixture reader was
 * never called, and the caller got the committed refs back. A test pointing the
 * loader at a fixture to exercise `run-migration.mjs`'s mismatch fence would
 * then have asserted against production's real ref and passed for the wrong
 * reason — a green assertion about a config nothing under test supplied, on the
 * one code path that writes to a production database.
 */
export function loadEnvironments(options = {}) {
  const { path = CONFIG_PATH, readFile = readFileSync } = options;
  const cacheable = path === CONFIG_PATH && readFile === readFileSync;
  if (cached && cacheable) return cached;
  const text = readConfig(path, readFile);
  const parsed = parseEnvironments(text, { source: path });
  if (cacheable) cached = parsed;
  return parsed;
}

// ── Provider ids (#2806) ─────────────────────────────────────────────────────
// The Google Cloud project the API runs in per environment (#5228), and the
// Vercel team and the two projects both environments deploy to (preview for
// staging, production for production). Workflows used to carry these as
// literals, in several files, with comments asking humans to keep them in
// step. They live here now, and a workflow reads them through
// `scripts/ci/provider-ids.mjs`.

/** The Google Cloud project id and number, and the Cloud Run region (#5228). */
const GCP_PROJECT_ID_PATTERN = /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/;
const GCP_PROJECT_NUMBER_PATTERN = /^[0-9]{6,20}$/;
const GCP_REGION_PATTERN = /^[a-z]+-[a-z]+[0-9]$/;
/**
 * What `scripts/gcp/bootstrap.sh` names in every project. The deploy derives
 * each one from the project here rather than carrying a second copy of it.
 * The pool and provider names are also `GITHUB_POOL_ID` and
 * `GITHUB_PROVIDER_ID` in `scripts/gcp/lib.sh`, which every project's setup
 * script uses; `gcp-console-bootstrap.test.mjs` holds the two copies equal.
 */
const CLOUD_RUN_SERVICE = "frapp-api";
/** The longest API watch the workflows' time limits hold (#7641). */
export const MAX_WATCH_MINUTES = 12;
const ARTIFACT_REPOSITORY = "frapp";
const WORKLOAD_IDENTITY_POOL = "github";
const WORKLOAD_IDENTITY_PROVIDER = "frapplive-frapp";

/**
 * One environment's `cloudRun` block, checked, with the names the setup script
 * gives each project filled in. Required: the API runs nowhere else.
 */
function cloudRunIds(block, name, source) {
  if (!block || typeof block !== "object") {
    throw new Error(`${source}: "${name}" has no cloudRun block, and the API runs on Cloud Run (#5228).`);
  }
  const check = checker(source, `"${name}".cloudRun.`);
  const projectId = check(block.projectId, GCP_PROJECT_ID_PATTERN, "projectId");
  const projectNumber = check(block.projectNumber, GCP_PROJECT_NUMBER_PATTERN, "projectNumber");
  const region = check(block.region, GCP_REGION_PATTERN, "region");
  const { minInstances, maxInstances } = block;
  if (!Number.isInteger(minInstances) || !Number.isInteger(maxInstances) || minInstances < 0 || maxInstances < 1) {
    throw new Error(`${source}: "${name}".cloudRun needs whole minInstances (0 or more) and maxInstances (1 or more).`);
  }
  if (minInstances > maxInstances) {
    throw new Error(`${source}: "${name}".cloudRun.minInstances is above maxInstances.`);
  }
  // How long api-watch.mjs watches a new revision once it takes traffic
  // (#7641), or 0 for a service nothing watches, whose deploys then keep no
  // `known-good` revision (deploy-cloud-run.mjs). Only production's deploy has
  // a watch step, so 0 there would fail that step rather than skip it.
  // At most MAX_WATCH_MINUTES: the watch step's `timeout-minutes` (20,
  // _deploy.yml) is sized for it, plus a settling round and the 5-minute wait
  // to move the tag. Raise that with it.
  const { watchMinutes } = block;
  if (!Number.isInteger(watchMinutes) || watchMinutes < 0 || watchMinutes > MAX_WATCH_MINUTES) {
    throw new Error(`${source}: "${name}".cloudRun.watchMinutes must be a whole number of minutes from 0 (not watched) to ${MAX_WATCH_MINUTES}.`);
  }
  return {
    gcpProjectId: projectId,
    gcpRegion: region,
    cloudRunService: CLOUD_RUN_SERVICE,
    cloudRunImage: `${region}-docker.pkg.dev/${projectId}/${ARTIFACT_REPOSITORY}/api`,
    cloudRunDeployer: `frapp-deployer@${projectId}.iam.gserviceaccount.com`,
    cloudRunRuntime: `frapp-api-runtime@${projectId}.iam.gserviceaccount.com`,
    cloudRunProvider: workloadIdentityProvider(projectNumber),
    cloudRunMinInstances: String(minInstances),
    cloudRunMaxInstances: String(maxInstances),
    apiWatchMinutes: String(watchMinutes),
  };
}

export const VERCEL_TEAM_ID_PATTERN = /^team_[A-Za-z0-9]+$/;
export const VERCEL_PROJECT_ID_PATTERN = /^prj_[A-Za-z0-9]+$/;

/**
 * One environment's provider ids, from the config's text. Throws on anything
 * missing or malformed: a wrong id deploys to, or asserts against, some other
 * service, so there is no default. The Supabase half is `parseEnvironments`.
 */
export function parseProviderIds(text, name, { source = CONFIG_PATH } = {}) {
  const all = parseEnvironments(text, { source });
  if (!Object.hasOwn(all, name)) {
    throw new Error(`Unknown environment "${name}". Known: ${ENVIRONMENTS.join(", ")}.`);
  }
  const parsed = JSON.parse(text);
  const check = checker(source, "");
  const cloudRun = cloudRunIds(parsed.environments[name].cloudRun, name, source);
  // Two environments in one project would let a staging deploy replace
  // production's service.
  const projects = ENVIRONMENTS.map((env) => parsed.environments[env].cloudRun?.projectId);
  if (new Set(projects).size !== projects.length) {
    throw new Error(`${source}: two environments share a cloudRun.projectId.`);
  }
  const vercel = parsed.vercel ?? {};
  const web = check(vercel.webProjectId, VERCEL_PROJECT_ID_PATTERN, "vercel.webProjectId");
  const landing = check(vercel.landingProjectId, VERCEL_PROJECT_ID_PATTERN, "vercel.landingProjectId");
  if (web === landing) throw new Error(`${source}: vercel.webProjectId and vercel.landingProjectId are the same project.`);
  return {
    environment: name,
    ...cloudRun,
    vercelTeamId: check(vercel.teamId, VERCEL_TEAM_ID_PATTERN, "vercel.teamId"),
    vercelWebProjectId: web,
    vercelLandingProjectId: landing,
  };
}

/** One environment's provider ids from the committed config (or an injected one). */
export function providerIdsFor(name, { path = CONFIG_PATH, readFile = readFileSync } = {}) {
  const text = readConfig(path, readFile);
  return parseProviderIds(text, name, { source: path });
}

// ── The developer console (#6608) ────────────────────────────────────────────
// Not an environment: it serves staging and production, so it lives in
// neither, in a Google Cloud project and a Supabase project of its own. The
// account, bucket and environment names are the ones
// `scripts/gcp/console-bootstrap.sh` gives that project.

const CONSOLE_HOST_PATTERN = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;
/** The GitHub environment a console deploy runs in; Google admits only that one, and only on `main`. */
export const CONSOLE_GITHUB_ENVIRONMENT = "console";

/** The console's ids, from the config's text. Throws on anything missing, malformed or shared with the app. */
export function parseConsoleIds(text, { source = CONFIG_PATH } = {}) {
  const environments = parseEnvironments(text, { source });
  const parsed = JSON.parse(text);
  const block = parsed.console;
  if (!block || typeof block !== "object") throw new Error(`${source} has no "console" object.`);
  const check = checker(source, "console.");
  const projectId = check(block.projectId, GCP_PROJECT_ID_PATTERN, "projectId");
  const projectNumber = check(block.projectNumber, GCP_PROJECT_NUMBER_PATTERN, "projectNumber");
  const host = check(block.host, CONSOLE_HOST_PATTERN, "host");
  const supabaseProjectRef = check(block.supabaseProjectRef, SUPABASE_PROJECT_REF_PATTERN, "supabaseProjectRef");
  // The console must never sit beside member data: sharing a project or a
  // database with staging or production is the mistake this refuses.
  for (const name of ENVIRONMENTS) {
    if (parsed.environments[name].cloudRun?.projectId === projectId) {
      throw new Error(`${source}: console.projectId is "${name}"'s Google Cloud project.`);
    }
    if (environments[name].supabaseProjectRef === supabaseProjectRef) {
      throw new Error(`${source}: console.supabaseProjectRef is "${name}"'s Supabase project.`);
    }
  }
  return {
    consoleProjectId: projectId,
    consoleProjectNumber: projectNumber,
    consoleHost: host,
    consoleSupabaseProjectRef: supabaseProjectRef,
    consoleSupabaseUrl: `https://${supabaseProjectRef}.supabase.co`,
    consoleDeployer: `console-deployer@${projectId}.iam.gserviceaccount.com`,
    consoleReleasesBucket: `${projectId}-releases`,
    consoleProvider: workloadIdentityProvider(projectNumber),
  };
}

/** The console's ids from the committed config (or an injected one). */
export function consoleIds({ path = CONFIG_PATH, readFile = readFileSync } = {}) {
  const text = readConfig(path, readFile);
  return parseConsoleIds(text, { source: path });
}

/**
 * The Supabase Management API token for one environment.
 *
 * Each Infisical environment holds a token that reads only its own project
 * (#2583). A job that reads both projects injects both environments, and the
 * second injection overwrites the first, so it keeps each token under its own
 * name first: `SUPABASE_ACCESS_TOKEN_STAGING`, `SUPABASE_ACCESS_TOKEN_PRODUCTION`.
 * `SUPABASE_ACCESS_TOKEN` is the fallback, for one token that reads every
 * project, such as a person's own when running a script by hand.
 */
export function supabaseAccessTokenFor(name, env = process.env) {
  return env[`SUPABASE_ACCESS_TOKEN_${name.toUpperCase()}`] || env.SUPABASE_ACCESS_TOKEN || "";
}

/** One environment by name. Throws on an unknown name rather than returning undefined. */
export function getEnvironment(name, options = {}) {
  const all = loadEnvironments(options);
  const found = all[name];
  if (!found) {
    throw new Error(
      `Unknown environment "${name}". Known: ${Object.keys(all).join(", ")}.`,
    );
  }
  return found;
}
