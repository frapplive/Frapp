import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  WALK_ACCOUNTS,
  WALK_CHANNEL_ID,
  WALK_CHAPTER_ID,
  WALK_OFFICERS_CHANNEL_ID,
  jwtClaims,
  runDeployWalk,
} from "../deploy-walk.mjs";

const SUPABASE = "https://ref.supabase.co";
const API = "https://candidate.api-staging.frapp.live";
const KEY = "service-role-key-for-tests";
const IDS = {
  officer: "00000000-0000-4000-8000-0000000000a1",
  member: "00000000-0000-4000-8000-0000000000a2",
};

const jwt = (claims) =>
  `h.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.s`;
const answer = (status, body) =>
  new Response(body === undefined ? "" : JSON.stringify(body), { status });

/**
 * A fake Supabase and API. `overrides` maps "METHOD path" to a function that
 * answers instead of the happy path; every call is recorded with its body.
 */
function fakeWorld(overrides = {}) {
  const calls = [];
  const passwords = new Map();
  const posted = [];
  const fetchImpl = async (url, init = {}) => {
    const method = init.method ?? "GET";
    const { origin, pathname } = new URL(url);
    const body = init.body ? JSON.parse(init.body) : undefined;
    const headers = init.headers ?? {};
    calls.push({ method, origin, path: pathname, body, headers });
    const key = `${method} ${pathname}`;
    for (const [pattern, handler] of Object.entries(overrides)) {
      if (new RegExp(`^${pattern}$`).test(key)) {
        const result = await handler({ body, headers, calls });
        if (result) return result;
      }
    }
    const slot = (auth) =>
      auth?.startsWith("Bearer ")
        ? (jwtClaims(auth.slice(7)).slot ?? null)
        : null;
    if (origin === SUPABASE) {
      if (key === "POST /rest/v1/rpc/deploy_walk_reset")
        return answer(200, { deleted: 2, refused: [] });
      if (key === "POST /rest/v1/rpc/deploy_walk_enroll")
        return answer(200, IDS);
      if (key === "POST /auth/v1/admin/users")
        return answer(422, {
          error_code: "email_exists",
          msg: "A user with this email address has already been registered",
        });
      const put = pathname.match(/^\/auth\/v1\/admin\/users\/(.+)$/);
      if (method === "PUT" && put) {
        passwords.set(put[1], body.password);
        return answer(200, { id: put[1] });
      }
      if (key === "POST /auth/v1/token") {
        const s = Object.entries(WALK_ACCOUNTS).find(
          ([, email]) => email === body.email,
        )?.[0];
        if (!s || passwords.get(IDS[s]) !== body.password)
          return answer(400, { error: "invalid_grant" });
        return answer(200, {
          access_token: jwt({ active_chapter_id: WALK_CHAPTER_ID, slot: s }),
        });
      }
    }
    if (origin === API) {
      const who = slot(headers.Authorization);
      if (!who || headers["x-chapter-id"] !== WALK_CHAPTER_ID)
        return answer(401, { message: "Unauthorized" });
      if (key === "GET /v1/bootstrap")
        return answer(200, {
          user: { id: "u" },
          permissions: [],
          channels: [],
        });
      if (key === "GET /v1/channels") {
        const list = [{ id: WALK_CHANNEL_ID }];
        if (who === "officer") list.push({ id: WALK_OFFICERS_CHANNEL_ID });
        return answer(200, list);
      }
      if (key === `GET /v1/channels/${WALK_CHANNEL_ID}/messages`)
        return answer(200, posted);
      if (key === `POST /v1/channels/${WALK_CHANNEL_ID}/messages`) {
        const message = { id: "m1", content: body.content };
        posted.push(message);
        return answer(201, { message, deduplicated: false });
      }
      if (key === "DELETE /v1/channels/messages/m1")
        return answer(200, { success: true });
      if (key === "GET /v1/channels/access-options")
        return who === "officer"
          ? answer(200, {})
          : answer(403, { message: "Forbidden" });
      if (key === `GET /v1/channels/${WALK_OFFICERS_CHANNEL_ID}/messages`)
        return answer(who === "officer" ? 200 : 403, []);
    }
    return answer(599, { unexpected: key });
  };
  return { fetchImpl, calls, passwords };
}

function run(world, extra = {}) {
  const lines = [];
  const logger = { log: (line) => lines.push(line) };
  const promise = runDeployWalk({
    apiOrigin: API,
    supabaseUrl: SUPABASE,
    serviceRoleKey: KEY,
    fetchImpl: world.fetchImpl,
    logger,
    ...extra,
  });
  return { promise, lines };
}

const resets = (calls) =>
  calls.filter((c) => c.path === "/rest/v1/rpc/deploy_walk_reset").length;
const scrambles = (calls) => calls.filter((c) => c.method === "PUT").length;

describe("runDeployWalk", () => {
  it("resets, signs both in, opens, posts, reads back, deletes, checks both permissions, then cleans up", async () => {
    const world = fakeWorld();
    const { promise, lines } = run(world);
    assert.deepEqual(await promise, { status: "success" });
    const api = world.calls
      .filter((c) => c.origin === API)
      .map((c) => `${c.method} ${c.path}`);
    assert.deepEqual(api, [
      "GET /v1/bootstrap",
      "GET /v1/channels",
      `GET /v1/channels/${WALK_CHANNEL_ID}/messages`,
      `POST /v1/channels/${WALK_CHANNEL_ID}/messages`,
      `GET /v1/channels/${WALK_CHANNEL_ID}/messages`,
      "DELETE /v1/channels/messages/m1",
      "GET /v1/channels/access-options",
      "GET /v1/channels/access-options",
      `GET /v1/channels/${WALK_OFFICERS_CHANNEL_ID}/messages`,
    ]);
    // One reset before, one after; two passwords set, two scrambled after.
    assert.equal(resets(world.calls), 2);
    assert.equal(scrambles(world.calls), 4);
    assert.equal(world.calls[0].path, "/rest/v1/rpc/deploy_walk_reset");
    assert.ok(lines.some((l) => /Removed the 2 rows/.test(l)));
  });

  it("creates a missing account confirmed, so no mail is sent", async () => {
    const world = fakeWorld({
      "POST /auth/v1/admin/users": () => answer(200, { id: "new" }),
    });
    await run(world).promise;
    const creates = world.calls.filter(
      (c) => c.path === "/auth/v1/admin/users",
    );
    assert.deepEqual(
      creates.map((c) => [c.body.email, c.body.email_confirm]),
      [
        [WALK_ACCOUNTS.officer, true],
        [WALK_ACCOUNTS.member, true],
      ],
    );
  });

  it("never logs a password or a token, and leaves each account on a password nobody holds", async () => {
    const world = fakeWorld();
    const { promise, lines } = run(world);
    await promise;
    const puts = world.calls.filter((c) => c.method === "PUT");
    const used = puts.slice(0, 2).map((c) => c.body.password);
    const left = puts.slice(2).map((c) => c.body.password);
    for (const password of [...used, ...left]) assert.ok(password.length >= 40);
    assert.equal(new Set([...used, ...left]).size, 4);
    const text = lines.join("\n");
    for (const secret of [...used, ...left, KEY, "h.ey"])
      assert.ok(!text.includes(secret));
  });

  for (const [what, overrides, message] of [
    [
      "the app open fails",
      { "GET /v1/bootstrap": () => answer(500, { message: "boom" }) },
      /GET \/bootstrap as the member: expected HTTP 200, got 500/,
    ],
    [
      "a bootstrap section's read failed",
      {
        "GET /v1/bootstrap": () =>
          answer(200, { user: {}, permissions: [], channels: null }),
      },
      /these sections failed: channels/,
    ],
    [
      "the member sees the officers' channel",
      {
        "GET /v1/channels": () =>
          answer(200, [
            { id: WALK_CHANNEL_ID },
            { id: WALK_OFFICERS_CHANNEL_ID },
          ]),
      },
      /shows the officers' channel/,
    ],
    [
      "the message isn't read back",
      {
        [`GET /v1/channels/${WALK_CHANNEL_ID}/messages`]: () => answer(200, []),
      },
      /isn't in the channel's messages/,
    ],
    [
      "the member reaches an officer-only route",
      { "GET /v1/channels/access-options": () => answer(200, {}) },
      /officer-only read as the member: expected HTTP 403, got 200/,
    ],
    [
      "the officer is refused an officer-only route",
      { "GET /v1/channels/access-options": () => answer(403, {}) },
      /officer-only read as the officer: expected HTTP 200, got 403/,
    ],
    [
      "a reset can't empty a table",
      {
        "POST /rest/v1/rpc/deploy_walk_reset": () =>
          answer(200, { deleted: 0, refused: ["chat_messages"] }),
      },
      /could not empty: chat_messages/,
    ],
    [
      "enroll fails",
      {
        "POST /rest/v1/rpc/deploy_walk_enroll": () =>
          answer(500, { message: "no" }),
      },
      /deploy_walk_enroll\(\): expected HTTP 200, got 500/,
    ],
  ]) {
    it(`fails, and still cleans up, when ${what}`, async () => {
      const world = fakeWorld(overrides);
      await assert.rejects(run(world).promise, message);
      // The closing reset always runs; a run that enrolled scrambles too.
      assert.ok(resets(world.calls) >= 1);
      assert.equal(
        world.calls.at(-1).method === "PUT" ||
          world.calls.at(-1).path.endsWith("deploy_walk_reset"),
        true,
      );
    });
  }

  it("fails when the sign-in's token names another chapter", async () => {
    const world = fakeWorld();
    const inner = world.fetchImpl;
    world.fetchImpl = async (url, init) => {
      const response = await inner(url, init);
      if (
        new URL(url).pathname === "/auth/v1/token" &&
        response.status === 200
      ) {
        return answer(200, {
          access_token: jwt({
            active_chapter_id: "11111111-0000-4000-8000-000000000000",
          }),
        });
      }
      return response;
    };
    await assert.rejects(
      run(world).promise,
      /names chapter 11111111-.*not the walk chapter/,
    );
    assert.equal(resets(world.calls), 2);
  });

  it("fails rather than hang when a request never answers", async () => {
    let t = 0;
    const world = fakeWorld({
      "GET /v1/bootstrap": () => {
        const error = new Error("The operation was aborted due to timeout");
        error.name = "TimeoutError";
        throw error;
      },
    });
    await assert.rejects(
      run(world, { now: () => (t += 1) }).promise,
      /GET \/bootstrap as the member: no answer \(timed out\)/,
    );
  });

  it("stops at the walk's deadline", async () => {
    let t = 0;
    const world = fakeWorld();
    // Each read of the clock moves it 15 seconds: the 2-minute bound ends it.
    await assert.rejects(
      run(world, { now: () => (t += 15_000) }).promise,
      /ran out of time/,
    );
  });
});

describe("jwtClaims", () => {
  it("reads a token's claims", () => {
    assert.deepEqual(jwtClaims(jwt({ active_chapter_id: WALK_CHAPTER_ID })), {
      active_chapter_id: WALK_CHAPTER_ID,
    });
  });
  it("refuses something that isn't a token", () => {
    assert.throws(() => jwtClaims(undefined), /no access token/);
  });
});
