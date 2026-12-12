import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  WALK_ACCOUNTS,
  WALK_CHANNEL_ID,
  WALK_CHAPTER_ID,
  WALK_OFFICERS_CHANNEL_ID,
  runDeployWalk,
} from "../deploy-walk.mjs";
import { decodeJwtPayload } from "../lib/jwt.mjs";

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
  new Response(body === undefined ? null : JSON.stringify(body), { status });
const slotFor = (email) =>
  Object.keys(WALK_ACCOUNTS).find((s) => WALK_ACCOUNTS[s] === email);

/**
 * A fake Supabase and API. `overrides` maps a "METHOD path" pattern to a
 * function that answers instead of the happy path (or returns nothing to fall
 * through); every call is recorded with its body. `accounts` is what
 * `deploy_walk_accounts()` holds at the start, each an existing GoTrue user.
 */
function fakeWorld(overrides = {}, { accounts = { ...IDS } } = {}) {
  const calls = [];
  const users = new Map(
    Object.entries(accounts).map(([slot, id]) => [
      id,
      { email: WALK_ACCOUNTS[slot], password: null },
    ]),
  );
  const stored = { ...accounts };
  const posted = [];
  let created = 0;
  const fetchImpl = async (url, init = {}) => {
    const method = init.method ?? "GET";
    const { origin, pathname } = new URL(url);
    const body = init.body ? JSON.parse(init.body) : undefined;
    const headers = init.headers ?? {};
    calls.push({ method, origin, path: pathname, body, headers });
    const key = `${method} ${pathname}`;
    for (const [pattern, handler] of Object.entries(overrides)) {
      if (new RegExp(`^${pattern}$`).test(key)) {
        const result = await handler({ body, headers, calls, stored });
        if (result) return result;
      }
    }
    const slotOf = (auth) =>
      auth?.startsWith("Bearer h.")
        ? (decodeJwtPayload(auth.slice(7))?.slot ?? null)
        : null;
    if (origin === SUPABASE) {
      if (key === "POST /rest/v1/rpc/deploy_walk_reset")
        return answer(200, { deleted: 2, refused: [] });
      if (key === "POST /rest/v1/rpc/deploy_walk_accounts")
        return answer(200, { ...stored });
      if (key === "POST /rest/v1/rpc/deploy_walk_enroll") {
        stored.officer = body.p_officer;
        stored.member = body.p_member;
        return answer(200, { officer: body.p_officer, member: body.p_member });
      }
      if (key === "POST /auth/v1/admin/users") {
        if ([...users.values()].some((u) => u.email === body.email)) {
          return answer(422, {
            error_code: "email_exists",
            msg: "A user with this email address has already been registered",
          });
        }
        created += 1;
        const id = `00000000-0000-4000-8000-0000000000b${created}`;
        users.set(id, { email: body.email, password: body.password });
        return answer(201, { id, email: body.email });
      }
      const put = pathname.match(/^\/auth\/v1\/admin\/users\/(.+)$/);
      if (method === "PUT" && put) {
        const user = users.get(put[1]);
        if (!user) return answer(404, { error_code: "user_not_found" });
        user.password = body.password;
        return answer(200, { id: put[1] });
      }
      if (key === "POST /auth/v1/token") {
        const user = [...users.values()].find((u) => u.email === body.email);
        if (!user || user.password !== body.password)
          return answer(400, { error: "invalid_grant" });
        return answer(200, {
          access_token: jwt({
            active_chapter_id: WALK_CHAPTER_ID,
            slot: slotFor(body.email),
          }),
        });
      }
      if (key === "POST /auth/v1/logout")
        return slotOf(headers.Authorization) ? answer(204) : answer(401, {});
    }
    if (origin === API) {
      const who = slotOf(headers.Authorization);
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
      if (key === "GET /v1/channels/access-options") {
        return who === "officer"
          ? answer(200, {})
          : answer(403, { message: "Forbidden" });
      }
      if (key === `GET /v1/channels/${WALK_OFFICERS_CHANNEL_ID}/messages`)
        return answer(who === "officer" ? 200 : 403, []);
    }
    return answer(599, { unexpected: key });
  };
  return { fetchImpl, calls, users, stored };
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
const puts = (calls) => calls.filter((c) => c.method === "PUT");
const signOuts = (calls) =>
  calls.filter((c) => c.path === "/auth/v1/logout").length;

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
    // A reset before and after; two passwords set and two scrambled; both signed out.
    assert.equal(world.calls[0].path, "/rest/v1/rpc/deploy_walk_reset");
    assert.equal(resets(world.calls), 2);
    assert.equal(puts(world.calls).length, 4);
    assert.equal(signOuts(world.calls), 2);
    assert.ok(lines.some((l) => /Removed the 2 rows/.test(l)));
  });

  it("creates its accounts confirmed when it has none, and records them", async () => {
    const world = fakeWorld({}, { accounts: {} });
    assert.deepEqual(await run(world).promise, { status: "success" });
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
    const enroll = world.calls.find(
      (c) => c.path === "/rest/v1/rpc/deploy_walk_enroll",
    );
    assert.deepEqual(Object.keys(enroll.body).sort(), [
      "p_member",
      "p_officer",
    ]);
    assert.notEqual(enroll.body.p_officer, enroll.body.p_member);
  });

  it("makes a new account when the one it recorded is gone", async () => {
    const world = fakeWorld();
    world.users.delete(IDS.member);
    assert.deepEqual(await run(world).promise, { status: "success" });
    assert.equal(
      world.calls.filter((c) => c.path === "/auth/v1/admin/users").length,
      1,
    );
    assert.notEqual(world.stored.member, IDS.member);
  });

  it("never adopts an account it didn't make", async () => {
    const world = fakeWorld({}, { accounts: {} });
    // Someone signed up with the walk's address first.
    world.users.set("00000000-0000-4000-8000-0000000000ff", {
      email: WALK_ACCOUNTS.officer,
      password: "theirs",
    });
    await assert.rejects(
      run(world).promise,
      /exists that the walk didn't make.*deletes that account/,
    );
    assert.equal(
      world.calls.some((c) => c.path === "/rest/v1/rpc/deploy_walk_enroll"),
      false,
    );
    assert.equal(
      world.calls.some(
        (c) => c.method === "PUT" && c.path.endsWith("0000000000ff"),
      ),
      false,
    );
  });

  it("skips, with a warning, when the database has no walk yet", async () => {
    const world = fakeWorld({
      "POST /rest/v1/rpc/deploy_walk_reset": () =>
        answer(404, {
          code: "PGRST202",
          message: "Could not find the function public.deploy_walk_reset",
        }),
    });
    const { promise, lines } = run(world);
    assert.deepEqual(await promise, { status: "skipped" });
    assert.ok(
      lines.some(
        (l) =>
          l.startsWith("::warning::") && /migration 20261212010159/.test(l),
      ),
    );
    assert.equal(world.calls.length, 1);
  });

  it("fails on any other 404 from the reset", async () => {
    const world = fakeWorld({
      "POST /rest/v1/rpc/deploy_walk_reset": () =>
        answer(404, { message: "Not found" }),
    });
    await assert.rejects(
      run(world).promise,
      /deploy_walk_reset\(\): expected HTTP 200, got 404/,
    );
  });

  it("never logs a password or a token, and leaves each account on a password nobody holds", async () => {
    const world = fakeWorld();
    const { promise, lines } = run(world);
    await promise;
    const passwords = puts(world.calls).map((c) => c.body.password);
    for (const password of passwords) assert.ok(password.length >= 40);
    assert.equal(new Set(passwords).size, 4);
    const text = lines.join("\n");
    for (const secret of [...passwords, KEY, "h.ey"])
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
      "the member can read the officers' channel",
      {
        [`GET /v1/channels/${WALK_OFFICERS_CHANNEL_ID}/messages`]: () =>
          answer(200, []),
      },
      /the officers' channel as the member: expected HTTP 403 or 404, got 200/,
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
      // The closing reset always runs.
      assert.equal(resets(world.calls), 2);
    });
  }

  it("fails a walk that passed when its closing reset can't empty a table", async () => {
    let n = 0;
    const world = fakeWorld({
      "POST /rest/v1/rpc/deploy_walk_reset": () => {
        n += 1;
        return n === 1
          ? answer(200, { deleted: 0, refused: [] })
          : answer(200, { deleted: 1, refused: ["new_table"] });
      },
    });
    await assert.rejects(
      run(world).promise,
      /the walk passed, but its clean-up didn't: .*could not empty: new_table/,
    );
  });

  it("fails when the sign-in's token names another chapter, and signs that person out", async () => {
    const world = fakeWorld({
      "POST /auth/v1/token": ({ body }) =>
        answer(200, {
          access_token: jwt({
            active_chapter_id: "11111111-0000-4000-8000-000000000000",
            slot: slotFor(body.email),
          }),
        }),
    });
    await assert.rejects(
      run(world).promise,
      /names chapter 11111111-.*not the walk chapter/,
    );
    assert.equal(resets(world.calls), 2);
    assert.equal(signOuts(world.calls), 1);
  });

  it("fails rather than hang when a request never answers", async () => {
    const world = fakeWorld({
      "GET /v1/bootstrap": () => {
        const error = new Error("The operation was aborted due to timeout");
        error.name = "TimeoutError";
        throw error;
      },
    });
    await assert.rejects(
      run(world).promise,
      /GET \/bootstrap as the member: no answer \(timed out\)/,
    );
  });

  it("still cleans up, on its own budget, after the walk runs out of time", async () => {
    let clock = 0;
    let jumped = false;
    const world = fakeWorld({
      // The post lands, then the clock jumps past the walk's 2 minutes.
      [`POST /v1/channels/${WALK_CHANNEL_ID}/messages`]: () => {
        if (!jumped) {
          jumped = true;
          clock += 200_000;
        }
      },
    });
    const { promise, lines } = run(world, { now: () => clock });
    await assert.rejects(promise, /The walk ran out of time before/);
    // The closing reset, both sign-outs and both scrambles still went out.
    assert.equal(resets(world.calls), 2);
    assert.equal(signOuts(world.calls), 2);
    assert.equal(puts(world.calls).length, 4);
    assert.ok(!lines.some((l) => /clean-up ran out of time/.test(l)));
  });
});
