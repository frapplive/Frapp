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
// 1. `deploy_walk_reset()`: clear anything a run that died midway left. A
//    database without the function (the deployed commit predates the
//    migration, while the walk runs from the trusted ref) skips the walk with
//    a warning rather than fail a deploy the walk can't judge.
// 2. Read the walk's accounts (`deploy_walk_accounts()`); set each one's
//    password, or create it (GoTrue admin API, confirmed, no mail) when its
//    slot is empty or its account is gone. An address someone else already
//    holds fails the walk: it never adopts an account it didn't make.
//    `deploy_walk_enroll()` then records them and gives each its profile and
//    one membership.
// 3. Sign each in with a password grant, so the real access-token hook runs,
//    and check the token names the walk chapter.
// 4. As the member: the app open (`/v1/bootstrap`), the channel list, a
//    channel's messages; post a message, read it back, delete it.
// 5. Permissions: the officer reads an officer-only route (200); the member
//    is refused it (403) and can't read the officers' channel.
// 6. Always, pass or fail, on a budget of its own: reset again, sign both
//    people out everywhere, and scramble both passwords. A walk that passed
//    but couldn't clean up fails: it would leave rows behind.
//
// Every request has its own timeout and the whole walk is bounded, so a
// candidate that hangs fails here rather than holding the deploy.
//
// ── Why it makes its own accounts ───────────────────────────────────────────
// Staging's nightly conformance check signed in with an account someone had to
// make by hand. Nobody did (#893, #2106), so that step skipped on every run
// until the check was removed (#7643). This walk has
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
import { decodeJwtPayload } from "./lib/jwt.mjs";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";

export const WALK_CHAPTER_ID = "d0e9a1c0-0000-4000-8000-000000000001";
export const WALK_CHANNEL_ID = "d0e9a1c0-0000-4000-8000-000000000004";
export const WALK_OFFICERS_CHANNEL_ID = "d0e9a1c0-0000-4000-8000-000000000005";
export const WALK_ACCOUNTS = Object.freeze({
  officer: "deploy-walk-officer@frapp.invalid",
  member: "deploy-walk-member@frapp.invalid",
});
const SLOTS = ["officer", "member"];
/** Sections an app open can't do without (apps/api/src/application/services/bootstrap.service.ts). */
export const BOOTSTRAP_REQUIRED = Object.freeze([
  "user",
  "permissions",
  "channels",
]);
export const REQUEST_TIMEOUT_MS = 20_000;
export const WALK_TIMEOUT_MS = 2 * 60 * 1000;
/** The clean-up's own budget, so a walk that ran out of time still cleans up. */
export const CLEANUP_TIMEOUT_MS = 60 * 1000;

/** A password nobody holds: 32 random bytes, used for one run. */
export function randomPassword() {
  return randomBytes(32).toString("base64url");
}

/** A step's own verdict, as against a bug in the walk. */
class WalkFailure extends Error {}

/**
 * The walk's HTTP: one request with its own timeout and no retry (a retried
 * write could double it), answering status and parsed body. Never logs a
 * request body or a header, which carry passwords and tokens.
 */
function makeRequester({ fetchImpl, deadline, now, what: budget }) {
  return async function request(
    what,
    url,
    { method = "GET", headers = {}, body } = {},
  ) {
    const left = deadline - now();
    if (left <= 0)
      throw new WalkFailure(`The ${budget} ran out of time before: ${what}.`);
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

/** PostgREST's answer for a function the database doesn't have. */
function isMissingFunction(answer) {
  return answer.status === 404 && answer.json?.code === "PGRST202";
}

/** The Supabase calls the walk makes, all with the service role but the sign-ins and sign-outs. */
function supabaseAdmin({ request, supabaseUrl, serviceRoleKey }) {
  const headers = {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
  };
  return {
    rpc: (fn, args = {}) =>
      request(`${fn}()`, `${supabaseUrl}/rest/v1/rpc/${fn}`, {
        method: "POST",
        headers,
        body: args,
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
    signOut: (token, what) =>
      request(what, `${supabaseUrl}/auth/v1/logout?scope=global`, {
        method: "POST",
        headers: { apikey: serviceRoleKey, Authorization: `Bearer ${token}` },
      }),
  };
}

function resetVerdict(answer) {
  const result = expectStatus("deploy_walk_reset()", answer, [200]);
  const refused = result?.refused ?? [];
  if (refused.length > 0) {
    throw new WalkFailure(
      `deploy_walk_reset() could not empty: ${refused.join(", ")}. The walk chapter holds leftover rows.`,
    );
  }
  return result?.deleted ?? 0;
}

/**
 * The account in `slot`, with `password` set: the one the walk made, or a new
 * one when it has none or its account is gone. Answers its id.
 */
async function accountWithPassword(admin, slot, knownId, password) {
  if (knownId) {
    const set = await admin.setPassword(
      knownId,
      password,
      `setting the ${slot}'s password`,
    );
    if (set.status === 200) return knownId;
    if (set.status !== 404)
      expectStatus(`setting the ${slot}'s password`, set, [200]);
  }
  const email = WALK_ACCOUNTS[slot];
  const created = await admin.createUser(email, password);
  if (
    created.status === 422 &&
    /email_exists|already been registered|already registered/i.test(
      created.text,
    )
  ) {
    throw new WalkFailure(
      `An account with ${email} exists that the walk didn't make, so it won't use it. ` +
        "A person deletes that account in this project's Supabase Auth; the next deploy then makes its own.",
    );
  }
  const user = expectStatus(`creating ${email}`, created, [200, 201]);
  if (!user?.id) throw new WalkFailure(`Creating ${email} answered no id.`);
  return user.id;
}

/**
 * Walks the candidate. Resolves `{ status: "success" }`, or `{ status:
 * "skipped" }` when the database has no walk yet; throws on the first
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
  const base = supabaseUrl.replace(/\/+$/, "");
  const request = makeRequester({
    fetchImpl,
    deadline: now() + WALK_TIMEOUT_MS,
    now,
    what: "walk",
  });
  const admin = supabaseAdmin({ request, supabaseUrl: base, serviceRoleKey });
  const api = apiOrigin.replace(/\/+$/, "");
  const log = (line) => logger.log?.(`[${label}] ${line}`);
  const ids = {};
  const tokens = {};
  let walked = false;

  try {
    const first = await admin.rpc("deploy_walk_reset");
    if (isMissingFunction(first)) {
      // The trusted ref's walk, against a database migrated to an older
      // commit. Once a commit with the migration has deployed, it's there.
      logger.log?.(
        `::warning::[${label}] This database has no deploy walk yet (migration 20261212010159 isn't applied), so the walk was skipped.`,
      );
      return { status: "skipped" };
    }
    const leftover = resetVerdict(first);
    log(
      leftover > 0
        ? `Cleared ${leftover} rows a run before this one left.`
        : "Nothing left from an earlier run.",
    );

    const known =
      expectStatus(
        "deploy_walk_accounts()",
        await admin.rpc("deploy_walk_accounts"),
        [200],
      ) ?? {};
    const passwords = {};
    for (const slot of SLOTS) {
      passwords[slot] = makePassword();
      ids[slot] = await accountWithPassword(
        admin,
        slot,
        known[slot],
        passwords[slot],
      );
    }
    const enrolled = expectStatus(
      "deploy_walk_enroll()",
      await admin.rpc("deploy_walk_enroll", {
        p_officer: ids.officer,
        p_member: ids.member,
      }),
      [200],
    );
    if (enrolled?.officer !== ids.officer || enrolled?.member !== ids.member) {
      throw new WalkFailure(
        "deploy_walk_enroll() recorded other accounts than the walk's.",
      );
    }

    for (const slot of SLOTS) {
      const session = expectStatus(
        `signing in the ${slot}`,
        await admin.signIn(WALK_ACCOUNTS[slot], passwords[slot]),
        [200],
      );
      const claims = decodeJwtPayload(String(session?.access_token ?? ""));
      if (!claims)
        throw new WalkFailure(
          `The ${slot}'s sign-in answered no access token.`,
        );
      tokens[slot] = session.access_token;
      if (claims.active_chapter_id !== WALK_CHAPTER_ID) {
        throw new WalkFailure(
          `The ${slot}'s token names chapter ${claims.active_chapter_id ?? "none"}, not the walk chapter.`,
        );
      }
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

    // The app open. A section is `null` when its read failed
    // (BootstrapService), so every one must have answered, and the ones an
    // app open needs must be there at all.
    const boot = expectStatus(
      "GET /bootstrap as the member",
      await get("member", "/bootstrap"),
      [200],
    );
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
    if (channelIds.includes(WALK_OFFICERS_CHANNEL_ID)) {
      throw new WalkFailure(
        "The member's channel list shows the officers' channel.",
      );
    }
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
    walked = true;
  } catch (error) {
    const problems = await cleanUp({
      fetchImpl,
      now,
      base,
      serviceRoleKey,
      ids,
      tokens,
      log,
    });
    const also =
      problems.length > 0 ? ` Clean-up also: ${problems.join(" ")}` : "";
    throw new Error(`${label} failed: ${error.message}${also}`, {
      cause: error,
    });
  }

  const problems = await cleanUp({
    fetchImpl,
    now,
    base,
    serviceRoleKey,
    ids,
    tokens,
    log,
  });
  if (walked && problems.length > 0) {
    throw new Error(
      `${label} failed: the walk passed, but its clean-up didn't: ${problems.join(" ")}`,
    );
  }
  return { status: "success" };
}

/**
 * Runs pass or fail, on its own budget so a walk that ran out of time still
 * cleans up: reset, sign both people out everywhere, scramble both
 * passwords. Answers what it couldn't do; the next run's first reset clears
 * any rows left.
 */
async function cleanUp({
  fetchImpl,
  now,
  base,
  serviceRoleKey,
  ids,
  tokens,
  log,
}) {
  const request = makeRequester({
    fetchImpl,
    deadline: now() + CLEANUP_TIMEOUT_MS,
    now,
    what: "clean-up",
  });
  const admin = supabaseAdmin({ request, supabaseUrl: base, serviceRoleKey });
  const problems = [];
  try {
    const removed = resetVerdict(await admin.rpc("deploy_walk_reset"));
    log(`Removed the ${removed} rows this run wrote.`);
  } catch (error) {
    problems.push(`Could not clean up (${error.message})`);
  }
  for (const slot of SLOTS) {
    if (tokens[slot]) {
      try {
        const out = await admin.signOut(
          tokens[slot],
          `signing the ${slot} out`,
        );
        if (out.status !== 204 && out.status !== 200)
          problems.push(`Could not sign the ${slot} out (HTTP ${out.status}).`);
      } catch (error) {
        problems.push(`Could not sign the ${slot} out (${error.message})`);
      }
    }
    if (ids[slot]) {
      try {
        const set = await admin.setPassword(
          ids[slot],
          randomPassword(),
          `scrambling the ${slot}'s password`,
        );
        if (set.status !== 200)
          problems.push(
            `Could not scramble the ${slot}'s password (HTTP ${set.status}).`,
          );
      } catch (error) {
        problems.push(
          `Could not scramble the ${slot}'s password (${error.message})`,
        );
      }
    }
  }
  for (const problem of problems) log(problem);
  return problems;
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
