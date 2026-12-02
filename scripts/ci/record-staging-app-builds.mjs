#!/usr/bin/env node
// Record the Frapp Staging binaries a tester can now install (#6487).
//
// A staging binary takes OTA updates only while its runtime is the one `main`
// publishes for, so a native change strands every older binary on week-old
// code, and nothing told its member. The staging API now blocks a build below
// the oldest installable build of the newest runtime (`stagingFloor` in
// `apps/api/src/domain/utils/staging-floor.ts`), read from
// `staging_app_builds`. This script writes that table: one row per binary the
// Staging app workflow's `confirm` job saw finish uploading, for each platform
// where a finished upload is something a tester can install.
//
// WHICH PLATFORMS COUNT. A row must never name a build the update screen's link
// doesn't offer, or a member is sent to install a build they can't get:
//   * Android: the Play internal track serves a bundle to its testers once the
//     upload finishes, so a finished upload is installable.
//   * iOS: not yet. A new build reaches the TestFlight external group (the
//     public link) only once someone adds it there in App Store Connect
//     (docs/ops/deployment/mobile.md § 6.8), which CI can't see. How it will
//     learn is Paul's decision, #6622; until then iOS keeps its hand-set
//     minimum and this script records no iOS row.
//
// The write goes to staging's own Supabase project only: the URL must be the
// project `.github/environments.json` names for staging.
//
// Env:
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY — injected from Infisical `staging`
//   RUNTIME, SHA                            — the plan's runtime and commit
//   IOS_UPLOADED, ANDROID_UPLOADED          — `true` when `confirm` saw the upload finish
//   IOS_VERSION, IOS_BUILD                  — what the build job read from eas-cli's log
//   ANDROID_VERSION, ANDROID_BUILD
//   GITHUB_STEP_SUMMARY
//
// Unit tests: `scripts/ci/__tests__/record-staging-app-builds.test.mjs`.

import { appendFileSync } from "node:fs";
import { getEnvironment } from "./lib/environments.mjs";
import { fetchWithRetry } from "./lib/http.mjs";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";
import { RUNTIME } from "./plan-staging-app.mjs";

export const PLATFORMS = ["ios", "android"];

/** Whether a finished upload is installable by a tester; see the header. */
export const INSTALLABLE_ON_UPLOAD = Object.freeze({ ios: false, android: true });

const VERSION = /^\d{1,9}\.\d{1,9}\.\d{1,9}$/;
const BUILD = /^[1-9]\d{0,8}$/;
const SHA = /^[0-9a-f]{40}$/;
const LABEL = { ios: "iOS", android: "Android" };

/**
 * The rows to write and a line per platform saying what happened to it.
 * `problems` are inputs that should have been there and weren't.
 */
export function rowsFor(env) {
  const rows = [];
  const lines = [];
  const problems = [];
  const runtime = (env.RUNTIME ?? "").trim();
  const sha = (env.SHA ?? "").trim();
  for (const platform of PLATFORMS) {
    const key = platform.toUpperCase();
    if (env[`${key}_UPLOADED`] !== "true") {
      lines.push(`${LABEL[platform]}: nothing to record, no upload finished in this run.`);
      continue;
    }
    if (!INSTALLABLE_ON_UPLOAD[platform]) {
      lines.push(
        `${LABEL[platform]}: not recorded. A new build reaches the TestFlight link only once it is added to the external group, which CI can't see yet (#6622), so the staging minimum for iOS stays hand-set.`,
      );
      continue;
    }
    const version = (env[`${key}_VERSION`] ?? "").trim();
    const build = (env[`${key}_BUILD`] ?? "").trim();
    if (!VERSION.test(version) || !BUILD.test(build) || !RUNTIME.test(runtime) || !SHA.test(sha)) {
      problems.push(
        `${LABEL[platform]}: the upload finished, but version '${version}', build '${build}', runtime '${runtime}' or commit '${sha}' isn't usable, so the staging update check won't know about it.`,
      );
      continue;
    }
    rows.push({ platform, build: Number(build), version, runtime, sha });
    lines.push(`${LABEL[platform]}: recorded ${version} (${build}), runtime \`${runtime}\`.`);
  }
  return { rows, lines, problems };
}

/** Throws unless `url` is staging's own Supabase project. */
export function assertStagingSupabase(url, stagingRef = getEnvironment("staging").supabaseProjectRef) {
  let host = "";
  try {
    host = new URL(url).host;
  } catch {
    // Reported below.
  }
  if (host !== `${stagingRef}.supabase.co`) {
    throw new Error(`SUPABASE_URL is not staging's Supabase project (${stagingRef}); refusing to write.`);
  }
}

/** Upserts `rows` on (platform, build). Throws on a refused write. */
export async function writeRows({ url, key, rows, fetchImpl = fetch, sleep }) {
  const endpoint = `${url.replace(/\/+$/, "")}/rest/v1/staging_app_builds?on_conflict=platform,build`;
  const res = await fetchWithRetry(
    endpoint,
    {
      method: "POST",
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates,return=minimal",
      },
      body: JSON.stringify(rows),
    },
    { fetchImpl, sleep },
  );
  if (!res.ok) {
    // PostgREST's error body names the table or constraint, never a value.
    const text = (await res.text().catch(() => "")).slice(0, 300);
    throw new Error(`Supabase answered ${res.status} to the write: ${text}`);
  }
}

export async function main({ env, fetchImpl = fetch, sleep, write = appendFileSync, log = console.log, stagingRef }) {
  const { rows, lines, problems } = rowsFor(env);
  let failed = problems.length > 0;
  for (const problem of problems) log(`::error::${problem}`);
  if (rows.length > 0) {
    try {
      assertStagingSupabase(env.SUPABASE_URL ?? "", stagingRef);
      if (!env.SUPABASE_SERVICE_ROLE_KEY) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set.");
      await writeRows({ url: env.SUPABASE_URL, key: env.SUPABASE_SERVICE_ROLE_KEY, rows, fetchImpl, sleep });
    } catch (error) {
      log(`::error::Couldn't record the installable builds: ${error.message}`);
      lines.push(`Not written: ${error.message}`);
      failed = true;
    }
  }
  const summary = ["### Staging update check", "", ...lines.map((line) => `- ${line}`), ""].join("\n");
  if (env.GITHUB_STEP_SUMMARY) write(env.GITHUB_STEP_SUMMARY, `${summary}\n`);
  else log(summary);
  return failed ? 1 : 0;
}

if (isInvokedDirectly(import.meta.url)) {
  process.exitCode = await main({ env: process.env });
}
