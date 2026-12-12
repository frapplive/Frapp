#!/usr/bin/env node

// The deploy walk (#7640): before a new API build takes traffic, sign in to it
// on its own `candidate.` address as two made-up people in a made-up chapter
// and use it the way an app open does. deploy-cloud-run.mjs runs it between
// the candidate's served-commit check and the traffic move; any failure drops
// the candidate tag and leaves traffic where it is.
//
// ── The made-up chapter ─────────────────────────────────────────────────────
// Made by migration 20261212010159_deploy_walk_chapter.sql with fixed ids,
// marked `chapters.synthetic`, and fenced out of every cross-chapter list,
// count, sweep, analytics and billing (that migration's header). Its two
// people sign in with addresses at `.invalid` (RFC 2606), so no mail reaches
// anyone. Each run sets a fresh random password on each, used once and never
// logged, and scrambles it again at the end: no stored secret, and nobody
// can sign in as them between runs.
//
// ── The walk ────────────────────────────────────────────────────────────────
// 1. `deploy_walk_reset()`: clear anything a run that died midway left.
// 2. Make sure both accounts exist (GoTrue admin API, confirmed, no mail),
//    then `deploy_walk_enroll()` gives them their profile and one membership.
// 3. Sign each in with a password grant, so the real access-token hook runs,
//    and check the token names the walk chapter.
// 4. As the member: the app open (`/v1/bootstrap`), the channel list, a
//    channel's messages; post a message, read it back, delete it.
// 5. Permissions: the officer reads an officer-only route (200); the member
//    is refused it (403) and can't read the officers' channel.
// 6. Always, pass or fail: reset again and scramble both passwords.
//
// Every request has its own timeout and the whole walk is bounded, so a
// candidate that hangs fails here rather than holding the deploy.
//
// ── Why this won't rot like the nightly conformance check ───────────────────
// That check signs in with a hand-provisioned account whose secret never
// arrived (#893, #2106), so its sign-in step has skipped. This walk has
// nothing to provision: the migration makes the chapter, the walk makes its
// accounts and passwords, and it runs on every API deploy, which it fails.
//
// Env inputs: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (the job's Infisical
// injection), and the candidate's API origin, passed by deploy-cloud-run.mjs.
// Run on its own: `DEPLOY_WALK_API=http://localhost:3001 node scripts/ci/deploy-walk.mjs`.
//
// Unit tests: `scripts/ci/__tests__/deploy-walk.test.mjs`.

import { randomBytes, randomUUID } from "node:crypto";

import { requireEnv } from "./lib/env.mjs";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";

export const WALK_CHAPTER_ID = "d0e9a1c0-0000-4000-8000-000000000001";
export const WALK_CHANNEL_ID = "d0e9a1c0-0000-4000-8000-000000000004";
export const WALK_OFFICERS_CHANNEL_ID = "d0e9a1c0-0000-4000-8000-000000000005";
export const WALK_ACCOUNTS = Object.freeze({
  officer: "deploy-walk-officer@frapp.invalid",
  member: "deploy-walk-member@frapp.invalid",
});
/** Sections an app open can't do without (apps/api/src/application/services/bootstrap.service.ts). */
export const BOOTSTRAP_REQUIRED = Object.freeze([
  "user",
  "permissions",
  "channels",
]);
export const REQUEST_TIMEOUT_MS = 20_000;
export const WALK_TIMEOUT_MS = 2 * 60 * 1000;

/** A password nobody holds: 32 random bytes, used for one run. */
export function randomPassword() {
  return randomBytes(32).toString("base64url");
}

/** The candidate's API origin from its `/health` URL. */
export function apiOriginFromHealthUrl(healthUrl) {
  return new URL(healthUrl).origin;
}

/** The claims of a JWT, unverified: only to read what the hook wrote. */
export function jwtClaims(token) {
  const part = String(token).split(".")[1];
  if (!part) throw new Error("The sign-in answered no access token.");
  return JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
}

/** A step's own verdict, as against a bug in the walk. */
class WalkFailure extends Error {}

/**
 * The walk's HTTP: one request with its own timeout and no retry (a retried
 * write could double it), answering status and parsed body. Never logs a
 * request body or a header, which carry passwords and tokens.
 */
function makeRequester({ fetchImpl, deadline, now }) {
  return async function request(
    what,
    url,
    { method = "GET", headers = {}, body } = {},
  ) {
    const left = deadline - now();
    if (left <= 0)
      throw new WalkFailure(`The walk ran out of time before: ${what}.`);
    let response;
    try {
      response = await fetchImpl(url, {
        method,
        headers: {
          Accept: "application/json",
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
          ...headers,
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(Math.min(REQUEST_TIMEOUT_MS, left)),
      });
    } catch (error) {
      throw new WalkFailure(
        `${what}: no answer (${error.name === "TimeoutError" ? "timed out" : error.message}).`,
      );
    }
    const text = await response.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    return { status: response.status, json, text };
  };
}

function expectStatus(what, answer, allowed) {
  if (!allowed.includes(answer.status)) {
    // The body's first 200 characters name the error; the API's error bodies
    // carry no secret, and a request's own body is never echoed.
    throw new WalkFailure(
      `${what}: expected HTTP ${allowed.join(" or ")}, got ${answer.status} (${answer.text.slice(0, 200)}).`,
    );
  }
  return answer.json;
}

/** Calls the walk's two database functions through PostgREST with the service role. */
function supabaseAdmin({ request, supabaseUrl, serviceRoleKey }) {
  const headers = {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
  };
  return {
    rpc: (fn) =>
      request(`${fn}()`, `${supabaseUrl}/rest/v1/rpc/${fn}`, {
        method: "POST",
        headers,
        body: {},
      }),
    createUser: (email, password) =>
      request(`creating ${email}`, `${supabaseUrl}/auth/v1/admin/users`, {
        method: "POST",
        headers,
        body: { email, password, email_confirm: true },
      }),
    setPassword: (id, password, what) =>
      request(what, `${supabaseUrl}/auth/v1/admin/users/${id}`, {
        method: "PUT",
        headers,
        body: { password },
      }),
    signIn: (email, password) =>
      request(
        `signing in ${email}`,
        `${supabaseUrl}/auth/v1/token?grant_type=password`,
        {
          method: "POST",
          headers: { apikey: serviceRoleKey },
          body: { email, password },
        },
      ),
  };
}

async function reset(admin) {
  const answer = expectStatus(
    "deploy_walk_reset()",
    await admin.rpc("deploy_walk_reset"),
    [200],
  );
  const refused = answer?.refused ?? [];
  if (refused.length > 0) {
    throw new WalkFailure(
      `deploy_walk_reset() could not empty: ${refused.join(", ")}. The walk chapter holds leftover rows.`,
    );
  }
  return answer?.deleted ?? 0;
}

/** Creates the account if it's missing. GoTrue answers 422 `email_exists` for one that exists. */
async function ensureAccount(admin, email) {
  const answer = await admin.createUser(email, randomPassword());
  if (answer.status === 200 || answer.status === 201) return;
  if (
    answer.status === 422 &&
    /email_exists|already been registered|already registered/i.test(answer.text)
  )
    return;
  expectStatus(`creating ${email}`, answer, [200, 201]);
}

/**
 * Walks the candidate. Resolves with what it did; throws on the first
 * failure, after cleaning up. `logger` gets one line per step and never a
 * password or a token.
 */
export async function runDeployWalk({
  apiOrigin,
  supabaseUrl,
  serviceRoleKey,
  fetchImpl = fetch,
  logger = console,
  now = Date.now,
  makePassword = randomPassword,
  label = "Deploy walk",
}) {
  const deadline = now() + WALK_TIMEOUT_MS;
  const request = makeRequester({ fetchImpl, deadline, now });
  const admin = supabaseAdmin({
    request,
    supabaseUrl: supabaseUrl.replace(/\/+$/, ""),
    serviceRoleKey,
  });
  const api = apiOrigin.replace(/\/+$/, "");
  const log = (line) => logger.log?.(`[${label}] ${line}`);
  let ids = null;

  try {
    const leftover = await reset(admin);
    log(
      leftover > 0
        ? `Cleared ${leftover} rows a run before this one left.`
        : "Nothing left from an earlier run.",
    );

    for (const email of Object.values(WALK_ACCOUNTS))
      await ensureAccount(admin, email);
    ids = expectStatus(
      "deploy_walk_enroll()",
      await admin.rpc("deploy_walk_enroll"),
      [200],
    );
    if (!ids?.officer || !ids?.member)
      throw new WalkFailure("deploy_walk_enroll() named no accounts.");

    const tokens = {};
    for (const slot of ["officer", "member"]) {
      const password = makePassword();
      expectStatus(
        `setting the ${slot}'s password`,
        await admin.setPassword(
          ids[slot],
          password,
          `setting the ${slot}'s password`,
        ),
        [200],
      );
      const session = expectStatus(
        `signing in the ${slot}`,
        await admin.signIn(WALK_ACCOUNTS[slot], password),
        [200],
      );
      const claims = jwtClaims(session?.access_token);
      if (claims.active_chapter_id !== WALK_CHAPTER_ID) {
        throw new WalkFailure(
          `The ${slot}'s token names chapter ${claims.active_chapter_id ?? "none"}, not the walk chapter.`,
        );
      }
      tokens[slot] = session.access_token;
    }
    log("Both people signed in; their tokens name the walk chapter.");

    const as = (slot) => ({
      Authorization: `Bearer ${tokens[slot]}`,
      "x-chapter-id": WALK_CHAPTER_ID,
    });
    const get = (slot, path) =>
      request(`GET ${path} as the ${slot}`, `${api}/v1${path}`, {
        headers: as(slot),
      });

    // The app open.
    const boot = expectStatus(
      "GET /bootstrap as the member",
      await get("member", "/bootstrap"),
      [200],
    );
    // A section is `null` when its read failed (BootstrapService), so every
    // one must have answered, and the chat ones must be there at all.
    const failed = Object.entries(boot ?? {})
      .filter(([, value]) => value === null)
      .map(([name]) => name);
    if (failed.length > 0)
      throw new WalkFailure(
        `GET /bootstrap: these sections failed: ${failed.join(", ")}.`,
      );
    for (const section of BOOTSTRAP_REQUIRED) {
      if (boot?.[section] === undefined)
        throw new WalkFailure(`GET /bootstrap answered no ${section} section.`);
    }
    const channels = expectStatus(
      "GET /channels as the member",
      await get("member", "/channels"),
      [200],
    );
    const channelIds = (
      Array.isArray(channels) ? channels : (channels?.channels ?? [])
    ).map((c) => c.id);
    if (!channelIds.includes(WALK_CHANNEL_ID))
      throw new WalkFailure(
        "The member's channel list is missing the walk channel.",
      );
    if (channelIds.includes(WALK_OFFICERS_CHANNEL_ID))
      throw new WalkFailure(
        "The member's channel list shows the officers' channel.",
      );
    expectStatus(
      "GET a channel's messages as the member",
      await get("member", `/channels/${WALK_CHANNEL_ID}/messages`),
      [200],
    );
    log(
      "The app open answered: bootstrap, the channel list, a channel's messages.",
    );

    // A message, sent, read back and removed.
    const content = `Deploy walk ${randomUUID()}`;
    const sent = expectStatus(
      "POST a message as the member",
      await request(
        "POST a message as the member",
        `${api}/v1/channels/${WALK_CHANNEL_ID}/messages`,
        {
          method: "POST",
          headers: as("member"),
          body: { client_message_id: randomUUID(), content },
        },
      ),
      [200, 201],
    );
    const messageId = sent?.message?.id ?? sent?.id;
    if (!messageId)
      throw new WalkFailure("POST a message answered no message id.");
    const after = expectStatus(
      "reading the message back",
      await get("member", `/channels/${WALK_CHANNEL_ID}/messages`),
      [200],
    );
    const list = Array.isArray(after) ? after : (after?.messages ?? []);
    if (!list.some((m) => m.id === messageId && m.content === content)) {
      throw new WalkFailure(
        "The message the member sent isn't in the channel's messages.",
      );
    }
    expectStatus(
      "DELETE the message as the member",
      await request(
        "DELETE the message as the member",
        `${api}/v1/channels/messages/${messageId}`,
        {
          method: "DELETE",
          headers: as("member"),
        },
      ),
      [200, 204],
    );
    log("A message was sent, read back and deleted.");

    // Permissions, both ways.
    expectStatus(
      "an officer-only read as the officer",
      await get("officer", "/channels/access-options"),
      [200],
    );
    expectStatus(
      "an officer-only read as the member",
      await get("member", "/channels/access-options"),
      [403],
    );
    expectStatus(
      "the officers' channel as the member",
      await get("member", `/channels/${WALK_OFFICERS_CHANNEL_ID}/messages`),
      [403, 404],
    );
    log(
      "The officer read an officer-only route; the member was refused it and the officers' channel.",
    );
    return { status: "success" };
  } catch (error) {
    throw new Error(`${label} failed: ${error.message}`, { cause: error });
  } finally {
    await cleanUp({ admin, ids, log });
  }
}

/** Always runs. A cleanup failure is logged; the next run's first reset clears what it left. */
async function cleanUp({ admin, ids, log }) {
  try {
    const removed = await reset(admin);
    log(`Removed the ${removed} rows this run wrote.`);
  } catch (error) {
    log(`Could not clean up (${error.message}); the next run clears it first.`);
  }
  if (!ids) return;
  for (const slot of ["officer", "member"]) {
    if (!ids[slot]) continue;
    try {
      const answer = await admin.setPassword(
        ids[slot],
        randomPassword(),
        `scrambling the ${slot}'s password`,
      );
      if (answer.status !== 200)
        log(
          `Could not scramble the ${slot}'s password (HTTP ${answer.status}).`,
        );
    } catch (error) {
      log(`Could not scramble the ${slot}'s password (${error.message}).`);
    }
  }
}

// ── CLI entry ───────────────────────────────────────────────────────────────

async function main() {
  await runDeployWalk({
    apiOrigin: requireEnv("DEPLOY_WALK_API"),
    supabaseUrl: requireEnv("SUPABASE_URL"),
    serviceRoleKey: requireEnv("SUPABASE_SERVICE_ROLE_KEY"),
  });
  console.log("✅ The deploy walk passed.");
}

if (isInvokedDirectly(import.meta.url)) {
  main().catch((error) => {
    console.error(`::error::${error.message}`);
    process.exit(1);
  });
}
