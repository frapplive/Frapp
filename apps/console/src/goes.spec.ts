import { afterEach, describe, expect, it } from "vitest";

import { askCard, createCards, planCard, recommendedBuild } from "./cards.js";
import type { Db } from "./db.js";
import { createActs } from "./github-act.js";
import { storeItems } from "./github-copy.js";
import { goAbove, goStarts, holdGo, revokeGo } from "./goes.js";
import { inboxCard } from "./http/inbox-data.js";
import { OPTION_LEADS_WORD } from "./facts.js";
import { createQueue } from "./queue.js";
import { createStarts, PROMPT_VERSION, sealKey, START_STEPS, type Fire } from "./starts.js";
import { fakeGithub, issue, type Stored } from "./testing/fake-github.js";
import { OWNER, signedIn, STRANGER, testDatabase } from "./testing/harness.js";
import type { ToolContext } from "./tool-kit.js";
import { toolNamed } from "./tools.js";

/**
 * An epic's go (#7017): a yes to a plan whose work is its steps lets each step's plan that raises no new decision build
 * with no card, through the card's own answer, so every refusal a press meets still holds. Anthropic is never called.
 */

const NOON = new Date("2026-12-10T17:00:00Z");
const URL_A = "https://api.anthropic.com/v1/claude_code/routines/trig_01ABCDEFGHJKLMNOPQRSTUVW/fire";
const TOKEN_A = "sk-ant-oat01-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const KEY = sealKey("a secret only the machine holds");

const open: Db[] = [];
afterEach(async () => {
  await Promise.all(open.splice(0).map((db) => db.close()));
});

const owner = { githubId: OWNER.id, login: OWNER.login };

/** Epic 10 over steps 11, 12 and 13 (13 blocked by 1), step 14 under 11, and 20 with no parent. */
const ITEMS: Stored[] = [
  issue(1),
  issue(10),
  issue(11, { parent: 10 }),
  issue(12, { parent: 10 }),
  issue(13, { parent: 10, body: "Blocked by #1" }),
  issue(14, { parent: 11 }),
  issue(20),
  // A chain six deep: 30 over 31 over … over 36.
  issue(30),
  ...[31, 32, 33, 34, 35, 36].map((number) => issue(number, { parent: number - 1 })),
];

async function desk(items: Stored[] = ITEMS) {
  const db = await testDatabase();
  open.push(db);
  await storeItems(db, items, NOON);
  await db.query("update console.github_sync set last_read_at = $1", [NOON]);
  const github = fakeGithub(items);
  const { rows } = await db.query<{ id: string | number }>(
    "insert into console.agent_connections (github_id, github_login, label, client_id, client_name, last_used_at) values ($1, $2, 'Account A', 'frapp-console', 'Claude', $3) returning id",
    [OWNER.id, OWNER.login, NOON],
  );
  const connection = Number(rows[0]?.id);
  await signedIn(db, connection);
  const { rows: mate } = await db.query<{ id: string | number }>(
    "insert into console.agent_connections (github_id, github_login, label, client_id, client_name, last_used_at) values ($1, $2, 'Teammate', 'frapp-console', 'Claude', $3) returning id",
    [STRANGER.id, STRANGER.login, NOON],
  );
  const teammate = Number(mate[0]?.id);
  await signedIn(db, teammate);
  const fire: Fire = () => Promise.resolve({ ok: true, sessionId: "session_01", sessionUrl: "https://claude.ai/code/session_01" });
  const starts = createStarts({ db, fire, key: () => KEY, now: () => NOON });
  await starts.setAddress(owner, "Account A", URL_A, TOKEN_A);
  await db.query("update console.agent_start_addresses set prompt_seen_at = $1, prompt_version = $2", [NOON, PROMPT_VERSION]);
  const queue = createQueue({ db, starts, now: () => NOON });
  const cards = createCards({ db, queue, now: () => NOON });
  const acts = createActs({ db, app: github.app, now: () => NOON });
  const context = (sessionId: string, who: "owner" | "teammate" = "owner"): ToolContext => ({
    db,
    caller: who === "owner" ? { ...owner, connectionId: connection, label: "Account A" } : { githubId: STRANGER.id, login: STRANGER.login, connectionId: teammate, label: "Teammate" },
    asker: who === "owner" ? { ...owner, name: "A person", agent: "Account A" } : { githubId: STRANGER.id, login: STRANGER.login, name: "A teammate", agent: "Teammate" },
    session: { id: sessionId, clientName: "claude", clientVersion: null, protocol: null, workingOn: null, branch: null, sessionLink: null, state: null },
    people: [OWNER, STRANGER],
    now: NOON,
    publicUrl: "https://console.example",
    acts,
    writing: () => Promise.resolve({ can: true, why: "" }),
    comments: () => Promise.resolve(null),
    commented: () => {},
    starts,
    queue,
    cards,
  });
  const post = async (args: Record<string, unknown>, who: "owner" | "teammate" = "owner") =>
    (await toolNamed("post_plan")?.run(context(who === "owner" ? "planner" : "mate-planner", who), { plan: "The plan.", ...args }))?.result as Record<string, unknown>;
  const cardOn = async (number: number) => (await cards.open()).find((card) => card.issue === number) ?? null;
  const goes = async () => (await db.query<{ issue: number; by_login: string; revoked_at: Date | null }>("select issue, by_login, revoked_at from console.epic_goes order by id")).rows;
  /** The epic's plan, answered Build by the owner: its go. */
  const epicGo = async (args: Record<string, unknown> = { files_steps: true }) => {
    await post({ issue: 10, ...args });
    const card = await cardOn(10);
    await cards.answer(card?.id ?? 0, { option: 0 }, { ...owner, owner: true });
  };
  return { db, github, cards, queue, post, cardOn, goes, epicGo };
}

describe("the option Start all and a go pick (#7017)", () => {
  it("is the recommended option only when it builds, and never on an ask card", () => {
    expect(recommendedBuild({ ...planCard(1), planId: 5 })).toBe(0);
    const holdFirst = planCard(1, {
      options: [
        { label: "Build it", effect: "Builds.", builds: true },
        { label: "Hold", effect: "Nothing.", recommended: true },
      ],
      reason: "Waits on a decision.",
    });
    expect(recommendedBuild({ ...holdFirst, planId: 5 })).toBeNull();
    expect(recommendedBuild({ ...planCard(1), planId: null })).toBeNull();
    expect(recommendedBuild({ ...askCard({ question: "Which?", options: [{ label: "A", effect: "A.", recommended: true }, { label: "B", effect: "B." }], reason: "A is smaller." }), planId: null })).toBeNull();
  });
});

describe("a go is given (#7017)", () => {
  it("by a yes to a plan that files steps, and the card says so before the press", async () => {
    const { post, cardOn, goes, epicGo, cards } = await desk();
    await post({ issue: 20, files_steps: true });
    const card = await cardOn(20);
    expect(card?.givesGo).toBe(true);
    expect(inboxCard(card ?? ({} as never)).options[0]?.leads).toBe(OPTION_LEADS_WORD.go);
    await epicGo();
    expect(await goes()).toEqual([{ issue: 10, by_login: OWNER.login, revoked_at: null }]);
    // A Hold gives none.
    await cards.answer(card?.id ?? 0, { option: 1 }, { ...owner, owner: true });
    expect((await goes()).map((go) => go.issue)).toEqual([10]);
  });

  it("by a yes to a plan on an issue with open sub-issues, even unsaid; a plain plan's yes gives none", async () => {
    const { post, cardOn, goes, cards, epicGo } = await desk();
    await post({ issue: 20 });
    expect((await cardOn(20))?.givesGo).toBe(false);
    await cards.answer((await cardOn(20))?.id ?? 0, { option: 0 }, { ...owner, owner: true });
    expect(await goes()).toEqual([]);
    await epicGo({});
    expect((await goes()).map((go) => go.issue)).toEqual([10]);
  });
});

describe("a step's plan on a go (#7017)", () => {
  it("must say whether it raises a new decision, and is refused before anything is posted when it does not", async () => {
    const { post, cardOn, epicGo, github } = await desk();
    // No go above: the field is not asked for.
    await post({ issue: 11 });
    expect(await cardOn(11)).not.toBeNull();
    await epicGo();
    await expect(post({ issue: 12 })).rejects.toThrow(/#10 above this issue has a go from .+ "new_decision" is true when/);
    expect(await cardOn(12)).toBeNull();
    // Nothing reached the issue either: no plan comment.
    expect(github.comments.get(12) ?? []).toEqual([]);
  });

  it("builds with no card when it raises none, answered by the go's giver; keeps its card when it does", async () => {
    const { db, post, cardOn, epicGo } = await desk();
    await epicGo();
    const built = await post({ issue: 11, new_decision: false });
    expect(built).toMatchObject({ go: { used: true, on: 10, by: OWNER.login } });
    expect(built.next).toMatch(/started on .+'s go of #10, with no card/);
    expect(await cardOn(11)).toBeNull();
    const { rows } = await db.query<{ answered_by_login: string; answer_option: number; go_id: string | null }>(
      "select c.answered_by_login, c.answer_option, c.go_id from console.agent_cards c where c.issue = 11",
    );
    expect(rows).toEqual([{ answered_by_login: OWNER.login, answer_option: 0, go_id: expect.anything() }]);
    expect((await goStarts(db)).map((one) => ({ issue: one.issue, epic: one.epic }))).toEqual([{ issue: 11, epic: 10 }]);

    const asked = await post({ issue: 12, new_decision: true });
    expect(asked.go).toBeUndefined();
    expect(await cardOn(12)).not.toBeNull();
    const { rows: said } = await db.query<{ new_decision: boolean | null }>("select new_decision from console.agent_plans where issue = 12");
    expect(said).toEqual([{ new_decision: true }]);
  });

  it("finds the go two levels up, keeps a card whose recommended option does not build, and waits on a blocker like a press", async () => {
    const { post, cardOn, epicGo, db } = await desk();
    await epicGo();
    // 14 is a step of 11, itself a step of 10.
    expect((await goAbove(db, 14))?.issue).toBe(10);
    expect(await goAbove(db, 10)).toBeNull();
    const holding = await post({
      issue: 14,
      new_decision: false,
      options: [
        { label: "Build it", effect: "Builds.", builds: true },
        { label: "Hold", effect: "Nothing.", recommended: true },
      ],
      recommended_because: "Waits for the epic's first step.",
    });
    expect(holding.go).toMatchObject({ used: false, why: expect.stringMatching(/does not build/) });
    expect(await cardOn(14)).not.toBeNull();
    // A blocked step's build joins the line and waits there, as a press's would.
    const blocked = await post({ issue: 13, new_decision: false });
    expect(blocked.go).toMatchObject({ used: true, state: "waiting" });
  });

  it("gets a card again once the go is revoked, and only its giver or the owner revokes", async () => {
    const { db, post, cardOn, epicGo } = await desk();
    await epicGo();
    expect(await revokeGo(db, 10, { githubId: STRANGER.id, login: STRANGER.login, owner: false }, NOON)).toBe("not_allowed");
    expect(await revokeGo(db, 10, { ...owner, owner: true }, NOON)).toBe("revoked");
    expect(await revokeGo(db, 10, { ...owner, owner: true }, NOON)).toBe("none");
    const posted = await post({ issue: 11 });
    expect(posted.go).toBeUndefined();
    expect(await cardOn(11)).not.toBeNull();
  });

  it("is answered as the go's giver, not the account that posted it; a giver who may not answer it leaves a card", async () => {
    const { db, post, cardOn, epicGo, cards } = await desk();
    // The owner's go; a teammate's plan agent posts the step: the owner answers it, as the go's giver.
    await epicGo();
    expect(await post({ issue: 11, new_decision: false }, "teammate")).toMatchObject({ go: { used: true, by: OWNER.login } });
    const { rows } = await db.query<{ answered_by_login: string; by_login: string }>("select answered_by_login, by_login from console.agent_cards where issue = 11");
    expect(rows).toEqual([{ answered_by_login: OWNER.login, by_login: STRANGER.login }]);
    const { rows: audited } = await db.query<{ login: string; detail: { go?: number } }>("select actor_login as login, detail from console.audit_log where action = 'card_answered' and (detail ->> 'issue')::int = 11");
    expect(audited).toEqual([{ login: OWNER.login, detail: expect.objectContaining({ go: expect.any(Number) }) }]);

    // A teammate's go on 20; the owner's account posts the step: the teammate may not answer the owner's cards, so it waits.
    await db.query("update console.github_items set parent_number = 20 where number = 12");
    await post({ issue: 20, files_steps: true }, "teammate");
    const epic = await cardOn(20);
    await cards.answer(epic?.id ?? 0, { option: 0 }, { githubId: STRANGER.id, login: STRANGER.login, owner: false });
    expect(await post({ issue: 12, new_decision: false })).toMatchObject({ go: { used: false, why: expect.stringMatching(/may not answer a card from this account/) } });
    expect(await cardOn(12)).not.toBeNull();
  });

  it("looks five levels up and no further", async () => {
    const { db, post, cardOn, cards } = await desk();
    await post({ issue: 30, files_steps: true });
    await cards.answer((await cardOn(30))?.id ?? 0, { option: 0 }, { ...owner, owner: true });
    expect((await goAbove(db, 35))?.issue).toBe(30);
    expect(await goAbove(db, 36)).toBeNull();
  });

  it("gives no go of its own when it is answered on one, even when its work is its own steps", async () => {
    const { post, goes, epicGo } = await desk();
    await epicGo();
    expect(await post({ issue: 11, new_decision: false, files_steps: true })).toMatchObject({ go: { used: true } });
    expect((await goes()).map((go) => go.issue)).toEqual([10]);
  });

  it("starts nothing while the epic is closed or parked, and again once the hold comes off", async () => {
    const { db, post, cardOn, epicGo } = await desk();
    await epicGo();
    await db.query(`update console.github_items set labels = '["parked"]'::jsonb where number = 10`);
    expect(await goAbove(db, 11)).toBeNull();
    expect((await post({ issue: 11 })).go).toBeUndefined();
    expect(await cardOn(11)).not.toBeNull();
    await db.query("update console.github_items set labels = '[]'::jsonb, state = 'closed' where number = 10");
    expect(await goAbove(db, 11)).toBeNull();
    await db.query("update console.github_items set state = 'open' where number = 10");
    expect((await goAbove(db, 11))?.issue).toBe(10);
  });

  it("goes when the yes that gave it is taken back", async () => {
    const { db, queue, goes, epicGo } = await desk();
    await epicGo();
    const { rows } = await db.query<{ id: string; state: string }>("select q.id, q.state from console.agent_queue q join console.agent_plans p on p.id = q.plan_id where p.issue = 10 and q.kind = 'build' order by q.id desc limit 1");
    const row = rows[0];
    if (row?.state === "waiting") {
      expect(await queue.cancel(Number(row.id), { ...owner, owner: true })).toBe(true);
    } else {
      // It started: the build that never checks in is given back, which takes the yes back the same way.
      const { rows: plan } = await db.query<{ build_start_id: string }>("select build_start_id from console.agent_plans where issue = 10");
      await db.query("update console.agent_starts set created_at = $2 where id = $1", [plan[0]?.build_start_id, new Date(NOON.getTime() - 30 * 60_000)]);
      const { giveBack } = await import("./starts.js");
      await giveBack(db, NOON);
    }
    expect(await goes()).toEqual([{ issue: 10, by_login: OWNER.login, revoked_at: expect.any(Date) }]);
  });

  it("Hold by someone else is refused, and by the giver reopens the card", async () => {
    const { db, queue, post, cardOn, epicGo } = await desk();
    await epicGo();
    await post({ issue: 11, new_decision: false });
    const [step] = await goStarts(db);
    expect(await holdGo(db, queue, step?.card ?? 0, { githubId: STRANGER.id, login: STRANGER.login, owner: false }, NOON)).toEqual({ refused: "not_allowed" });
    expect(await holdGo(db, queue, step?.card ?? 0, { ...owner, owner: false }, NOON)).toMatchObject({ issue: 11 });
    expect(await cardOn(11)).not.toBeNull();
    expect(await goStarts(db)).toEqual([]);
  });
});

describe("the rule a plan agent follows (#7017)", () => {
  it("is in the plan start's steps and in post_plan's own words", () => {
    expect(START_STEPS.plan).toMatch(/"files_steps" true when the plan's work is the issue's sub-issues/);
    expect(START_STEPS.plan).toMatch(/"new_decision" is true when the plan picks between product or design options/);
    expect(toolNamed("post_plan")?.description).toMatch(/"new_decision" is required/);
  });
});
