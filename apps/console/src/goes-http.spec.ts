import { afterEach, describe, expect, it } from "vitest";

import type { RoadmapData, WorkData, WorkRow } from "../web/routes.js";
import { recordGo } from "./goes.js";
import { storeItems } from "./github-copy.js";
import { newOnce } from "./once.js";
import { setAtATime } from "./settings.js";
import { startAllWords } from "./http/start-http.js";
import { PROMPT_VERSION, sealKey, type Fire } from "./starts.js";
import { issue } from "./testing/fake-github.js";
import { OWNER, start, STRANGER, testDatabase, type Running } from "./testing/harness.js";

/**
 * Fewer plan approvals (#7017), as the pages press them: Start all over Work's Needs you, Hold on a step started on an
 * epic's go, and Revoke on the Roadmap. The go's own rules, through post_plan, are goes.spec.ts.
 */

const NOON = new Date("2026-12-10T17:00:00Z");
const URL_A = "https://api.anthropic.com/v1/claude_code/routines/trig_01ABCDEFGHJKLMNOPQRSTUVW/fire";
const TOKEN = "sk-ant-oat01-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const KEY = sealKey("a secret only the machine holds");

let running: Running | undefined;
afterEach(async () => {
  await running?.stop();
  running = undefined;
});

const BUILD_FIRST = [
  { label: "Build it", effect: "Starts the build.", recommended: true, builds: true },
  { label: "Hold", effect: "Starts nothing.", recommended: false, builds: false },
];
const HOLD_FIRST = [
  { label: "Build it", effect: "Starts the build.", recommended: false, builds: true },
  { label: "Hold", effect: "Starts nothing.", recommended: true, builds: false },
];

/** Issues 1 to 5 (5 parked), with 6 an epic over 7; one account that can be started, and one slot, so a second build waits. */
async function desk() {
  const db = await testDatabase();
  await storeItems(db, [issue(1), issue(2), issue(3), issue(4), issue(5, { labelled: ["parked"] }), issue(6), issue(7, { parent: 6 })], NOON);
  await db.query("update console.github_sync set last_read_at = $1", [NOON]);
  await db.query(
    "insert into console.agent_connections (github_id, github_login, label, client_id, client_name, last_used_at) values ($1, $2, 'Account A', 'frapp-console', 'Claude', $3)",
    [OWNER.id, OWNER.login, NOON],
  );
  let made = 0;
  const fire: Fire = () => {
    made += 1;
    return Promise.resolve({ ok: true, sessionId: `session_0${made}`, sessionUrl: `https://claude.ai/code/session_0${made}` });
  };
  running = await start({ db, now: () => NOON, allowlist: [OWNER, STRANGER], fire, startKey: () => KEY });
  await setAtATime(db, { githubId: OWNER.id, login: OWNER.login, owner: true }, 1, NOON);
  const signedIn = async (account: typeof OWNER) => {
    const browser = (running as Running).browser();
    await browser.signIn(account);
    const csrf = await browser.csrf();
    const origin = (running as Running).origin;
    return {
      work: async () => (await (await browser.get("/work.json")).json()) as WorkData,
      roadmap: async () => (await (await browser.get("/roadmap.json")).json()) as RoadmapData,
      form: (path: string, fields: Record<string, string> = {}) => browser.post(path, { csrf, once: newOnce(), ...fields }),
      write: async (path: string, fields: Record<string, string> = {}) => {
        const response = await browser.post(path, { csrf, once: newOnce(), ...fields }, { Origin: origin, Accept: "application/json" });
        return { status: response.status, body: (await response.json()) as Record<string, unknown> };
      },
    };
  };
  const owner = await signedIn(OWNER);
  await owner.form("/settings/accounts/address", { label: "Account A", url: URL_A, token: TOKEN });
  await db.query("update console.agent_start_addresses set prompt_seen_at = $2, prompt_version = $3 where label = $1", ["Account A", NOON, PROMPT_VERSION]);

  /** A plan on `issue` waiting for a yes, with its build's row in line and its card. */
  const planned = async (number: number, options = BUILD_FIRST) => {
    const { rows } = await db.query<{ id: string | number }>(
      "insert into console.agent_plans (issue, body, by_github_id, by_login, by_label, by_session, posted_at) values ($1, 'The plan.', $2, $3, 'Account A', 'planner', $4) returning id",
      [number, OWNER.id, OWNER.login, NOON],
    );
    const plan = Number(rows[0]?.id);
    await db.query("insert into console.agent_queue (kind, issue, plan_id, by_github_id, by_login, position, state, reason) values ('build', $1, $2, $3, $4, $5, 'needs_yes', 'Needs your yes.')", [
      number,
      plan,
      OWNER.id,
      OWNER.login,
      number,
    ]);
    const { rows: carded } = await db.query<{ id: string | number }>(
      "insert into console.agent_cards (issue, by_github_id, by_login, by_label, plan_id, question, options, reason, created_at) values ($1, $2, $3, 'Account A', $4, 'Build it?', $5::jsonb, 'Why.', $6) returning id",
      [number, OWNER.id, OWNER.login, plan, JSON.stringify(options), NOON],
    );
    return { plan, card: Number(carded[0]?.id) };
  };
  const card = async (id: number) =>
    (await db.query<{ state: string; answer_option: number | null; answered_by_login: string | null; go_id: string | null }>("select state, answer_option, answered_by_login, go_id from console.agent_cards where id = $1", [id])).rows[0];
  return { db, owner, signedIn, planned, card };
}

const needsYou = (data: WorkData): readonly WorkRow[] => data.sections.find((one) => one.key === "needs_you")?.rows ?? [];
const rowOf = (data: WorkData, number: number) => data.sections.flatMap((one) => one.rows).find((row) => row.number === number);

describe("Start all (#7017)", () => {
  it("answers every plan whose recommended option builds, as the presser's pick, and leaves a Hold-recommended card alone", async () => {
    const { owner, signedIn, planned, card } = await desk();
    const two = await planned(2);
    const three = await planned(3);
    const held = await planned(4, HOLD_FIRST);

    const before = await owner.work();
    expect(needsYou(before)).toHaveLength(3);
    expect(before.startAll).toEqual({ count: 2, cards: [two.card, three.card], label: "Start 2 builds", note: null });
    // Someone who may answer none of them is offered nothing.
    expect((await (await signedIn(STRANGER)).work()).startAll).toBeNull();

    // One slot: the first starts, the second waits in line, and each card is answered with its recommended option by the presser.
    expect(await owner.write("/queue/build-all", { cards: `${two.card},${three.card}` })).toEqual({ status: 200, body: { ok: true, notice: "Started 1, 1 waits in line." } });
    expect(await card(two.card)).toMatchObject({ state: "answered", answer_option: 0, answered_by_login: OWNER.login, go_id: null });
    expect(await card(three.card)).toMatchObject({ state: "answered", answer_option: 0, answered_by_login: OWNER.login });
    expect(await card(held.card)).toMatchObject({ state: "open", answer_option: null });
    const after = await owner.work();
    // One plan left in Needs you: its own Review is enough, so there is no Start all.
    expect(needsYou(after).map((row) => row.number)).toEqual([4]);
    expect(after.startAll).toBeNull();
  });

  it("says which did not start and why, and still starts the rest", async () => {
    const { owner, planned, card } = await desk();
    const two = await planned(2);
    const parked = await planned(5);
    expect((await owner.work()).startAll?.count).toBe(2);
    expect(await owner.write("/queue/build-all", { cards: `${two.card},${parked.card}` })).toEqual({
      status: 200,
      body: { ok: true, notice: "Started 1, 1 not started: #5 is on hold: held on GitHub." },
    });
    expect(await card(parked.card)).toMatchObject({ state: "open" });
    // A press naming only cards already answered starts nothing, and says so.
    expect(await owner.write("/queue/build-all", { cards: String(two.card) })).toEqual({
      status: 200,
      body: { ok: true, bad: true, notice: "Nothing started, 1 not started: #2 no longer waits for a yes you can give here." },
    });
    expect((await owner.write("/queue/build-all", { cards: "" })).status).toBe(400);
  });

  it("words what came of each, in one line", () => {
    expect(startAllWords([{ issue: 1, state: "started" }, { issue: 2, state: "started" }, { issue: 3, state: "waiting" }, { issue: 4, state: "waiting" }])).toBe("Started 2, 2 wait in line.");
    expect(startAllWords([{ issue: 3, state: "waiting" }])).toBe("1 waits in line.");
  });
});

describe("a step started on a go, on Work and the Roadmap (#7017)", () => {
  /** The epic's go from the owner, and step 7's plan answered on it, as post_plan would (goes.spec.ts proves that path). */
  async function onGo(desked: Awaited<ReturnType<typeof desk>>, giver: typeof OWNER = OWNER) {
    const { db, planned } = desked;
    const epic = await planned(6);
    const go = await recordGo(db, { issue: 6, card: epic.card, plan: epic.plan, by: { githubId: giver.id, login: giver.login } }, NOON);
    const step = await planned(7);
    return { go: Number(go), step };
  }

  it("draws the quiet row with Hold for the go's giver, and Hold puts a waiting step back to a yes", async () => {
    const desked = await desk();
    const { db, owner, card } = desked;
    const { go, step } = await onGo(desked);
    // The step's yes was given on the go and its build waits in line (the line is not run here).
    await db.query("update console.agent_cards set state = 'answered', answer_option = 0, answered_by_github_id = $2, answered_by_login = $3, answered_at = $4, go_id = $5 where id = $1", [step.card, OWNER.id, OWNER.login, NOON, go]);
    await db.query("update console.agent_queue set state = 'waiting', reason = null where plan_id = $1", [step.plan]);

    const row = rowOf(await owner.work(), 7);
    expect(row?.go).toEqual({ words: `Started on ${OWNER.login}'s go of #6`, card: step.card, hold: true });
    // Someone who neither gave the go nor owns the console sees the line, not the button, and is refused.
    const stranger = await desked.signedIn(STRANGER);
    expect(rowOf(await stranger.work(), 7)?.go).toMatchObject({ hold: false });
    expect(await stranger.write(`/goes/card/${step.card}/hold`)).toEqual({ status: 403, body: { problem: "Only whoever gave the go, or the owner, holds a build started on it." } });

    expect(await owner.write(`/goes/card/${step.card}/hold`)).toEqual({ status: 200, body: { ok: true, notice: "Held #7: its plan waits for a yes again." } });
    expect(await card(step.card)).toMatchObject({ state: "open", go_id: null });
    expect(rowOf(await owner.work(), 7)).toMatchObject({ go: null, button: { kind: "review" } });
    // A second press finds nothing on the go.
    expect((await owner.write(`/goes/card/${step.card}/hold`)).status).toBe(409);
  });

  it("Hold on a started step frees its slot, opens its card again and tells its session to stop; not once it has a pull request", async () => {
    const desked = await desk();
    const { db, owner, card } = desked;
    const { go, step } = await onGo(desked);
    // Answered on the go as post_plan does it: the one slot is free, so its build starts.
    await db.query("update console.agent_cards set state = 'open' where id = $1", [step.card]);
    const { rows: started } = await db.query<{ id: string }>("select id from console.agent_queue where plan_id = $1", [step.plan]);
    expect((await owner.write(`/queue/${started[0]?.id}/build`)).status).toBe(200);
    await db.query("update console.agent_cards set go_id = $2 where id = $1", [step.card, go]);
    const { rows: plan } = await db.query<{ build_start_id: string }>("select build_start_id from console.agent_plans where id = $1", [step.plan]);
    const startId = Number(plan[0]?.build_start_id);
    expect(startId).toBeGreaterThan(0);

    // With an open pull request that closes the step, Hold is not offered: it is reviewed as usual.
    await storeItems(db, [issue(70, { title: "Step 7", body: "Fixes #7", pull_request: { merged_at: null } })], NOON);
    expect(rowOf(await owner.work(), 7)?.go).toMatchObject({ hold: false });
    expect(await owner.write(`/goes/card/${step.card}/hold`)).toEqual({ status: 409, body: { problem: "That build has opened its pull request, so it is reviewed as usual instead of held." } });
    await db.query("update console.github_items set state = 'closed' where number = 70");

    expect(await owner.write(`/goes/card/${step.card}/hold`)).toMatchObject({ status: 200, body: { ok: true, notice: expect.stringMatching(/^Held #7: its slot is free/) } });
    expect(await card(step.card)).toMatchObject({ state: "open", go_id: null });
    const { rows: released } = await db.query<{ released_by_login: string }>("select released_by_login from console.agent_starts where id = $1", [startId]);
    expect(released[0]?.released_by_login).toBe(OWNER.login);
    const { rows: waiting } = await db.query<{ state: string }>("select state from console.agent_plans where id = $1", [step.plan]);
    expect(waiting[0]?.state).toBe("waiting");
    const { rows: told } = await db.query<{ body: string; to_issue: number }>("select body, to_issue from console.agent_messages");
    expect(told).toEqual([{ body: expect.stringMatching(/^Held by .+: stop, push nothing/), to_issue: 7 }]);
  });

  it("shows the epic's go on the Roadmap with Revoke for its giver and the owner, and Revoke takes it back", async () => {
    const desked = await desk();
    const { db, owner } = desked;
    // A teammate's go: they and the owner may revoke it; nobody else.
    await onGo(desked, STRANGER);
    // The epic shows on the Roadmap once something under it moved this week.
    await db.query("update console.github_items set updated_at = $1 where number in (6, 7)", [NOON]);
    const epicOf = (data: RoadmapData) => [...data.active, ...data.quiet].find((one) => one.number === 6);
    const shown = epicOf(await owner.roadmap());
    expect(shown?.go).toEqual({ words: `Go by ${STRANGER.login}, December 10`, revoke: true });
    expect(epicOf(await (await desked.signedIn(STRANGER)).roadmap())?.go?.revoke).toBe(true);

    expect(await owner.write("/roadmap/6/revoke-go")).toEqual({ status: 200, body: { notice: "Revoked the go on #6: its steps' plans get cards again. Nothing already started was stopped." } });
    const { rows } = await db.query<{ revoked_by_login: string }>("select revoked_by_login from console.epic_goes where issue = 6");
    expect(rows).toEqual([{ revoked_by_login: OWNER.login }]);
    expect(epicOf(await owner.roadmap())?.go ?? null).toBeNull();
    expect(await owner.write("/roadmap/6/revoke-go")).toEqual({ status: 409, body: { problem: "#6 has no go to revoke." } });
  });
});
