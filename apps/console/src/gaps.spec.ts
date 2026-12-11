import { createHash, randomBytes } from "node:crypto";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { afterEach, describe, expect, it } from "vitest";

import { MCP_PATH, MODEL_SHAPE } from "./agent-door.js";
import type { Db } from "./db.js";
import { cleanConnectors, gapSentence, keyOf, openGaps, readKnown, recordReach, reportGap, startWarnings, warningLines, warningSentence } from "./gaps.js";
import { storeItems } from "./github-copy.js";
import { personFor, waitingOn } from "./home.js";
import { createStarts, sealKey, TASK_PROMPT } from "./starts.js";
import { INSTRUCTIONS } from "./tools.js";
import { issue, type Stored } from "./testing/fake-github.js";
import { OWNER, start, testDatabase, type Browser, type Running } from "./testing/harness.js";
import { ACCOUNTS_PATH, GRANTED_PATH, type AccessData, type AccountsData, type ItemData, type WorkData, type WorkRow } from "../web/routes.js";

/**
 * What an agent could not reach (#6884), end to end with the official MCP
 * client: report_gap, the one flag a person sees, the connector list a
 * check-in sends, the hint on a blocked check-in, "Granted", and the start
 * warning. A connection is made in the database with a token of its own,
 * as in talk.spec.ts.
 */

const NOON = new Date("2026-12-04T17:00:00Z");
const OTHER = { id: 5150, login: "octo-other" };
const KEY = `ghp_${"a".repeat(36)}`;

const open: Db[] = [];
const clients: Client[] = [];
let running: Running | undefined;
let clock = NOON;
afterEach(async () => {
  await Promise.all(clients.splice(0).map((client) => client.close().catch(() => {})));
  await running?.stop();
  running = undefined;
  clock = NOON;
  await Promise.all(open.splice(0).map((db) => db.close()));
});

const ITEMS: Stored[] = [issue(11, { title: "Read the new errors from Sentry", labelled: ["P2"] }), issue(12, { title: "Something with no connector in it", labelled: ["P2"] })];

async function console_() {
  const db = await testDatabase();
  open.push(db);
  await storeItems(db, ITEMS, NOON);
  await db.query("update console.github_sync set last_read_at = $1", [NOON]);
  running = await start({ db, now: () => clock, allowlist: [OWNER, OTHER] });
  return { db, running };
}

/** A Claude account a person has let in, and a session of it. `sessions` more sessions of the same account. */
async function account(db: Db, label: string, who = OWNER) {
  const token = randomBytes(32).toString("base64url");
  const { rows } = await db.query<{ id: number }>(
    "insert into console.agent_connections (github_id, github_login, label, client_id, client_name, created_at) values ($1, $2, $3, 'frapp-console', 'Claude', $4) returning id",
    [who.id, who.login, label, NOON],
  );
  const hash = createHash("sha256").update(token).digest();
  await db.query("insert into console.agent_tokens (token_hash, family, connection_id, kind, created_at, expires_at) values ($1, $1, $2, 'access', $3, $4)", [
    hash,
    rows[0]?.id,
    NOON,
    new Date(NOON.getTime() + 30 * 86_400_000),
  ]);
  return token;
}

async function session(token: string) {
  const client = new Client({ name: "claude-test", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL((running as Running).origin + MCP_PATH), { requestInit: { headers: { Authorization: `Bearer ${token}` } } });
  await client.connect(transport);
  clients.push(client);
  return client;
}

type Said = { content: { type: string; text: string }[]; isError?: boolean };
const call = async (client: Client, name: string, args: Record<string, unknown> = {}) => {
  const said = (await client.callTool({ name, arguments: args })) as Said;
  const text = said.content[0]?.text ?? "";
  return { isError: said.isError === true, text, value: said.isError ? null : (JSON.parse(text) as Record<string, unknown>) };
};

const SENTRY = { kind: "connector", what: "Sentry", needed_for: "Reading the new errors for the issue.", could_go_on: false };

/** The missing things on Work's Needs you (#7600: what stopped an agent, one row each however many accounts hit it). */
const workGaps = async (browser: Browser): Promise<WorkRow[]> =>
  (((await (await browser.get("/work.json")).json()) as WorkData).sections.find((section) => section.key === "needs_you")?.rows ?? []).filter((row) => row.key.startsWith("gaps-"));
/** Health › Access (#7600): what agents went on without. */
const accessOf = async (browser: Browser) => (await (await browser.get("/health/access.json")).json()) as AccessData;
/** "Granted" as Work and Access press it: every gap of a row by `ids`. */
const grant = (browser: Browser, ids: readonly number[], csrf: string) => browser.post(GRANTED_PATH, { csrf, ids: ids.join(",") }, { Origin: (running as Running).origin, Accept: "application/json" });

const signedIn = async (who = OWNER) => {
  const browser = (running as Running).browser();
  await browser.signIn(who);
  return browser;
};

describe("report_gap", () => {
  it("shows one flag for its account's person at once: a row of Work's Needs you, and in the sidebar's count", async () => {
    const { db } = await console_();
    const agent = await session(await account(db, "Account A"));
    await call(agent, "check_in", { issue: 11, state: "working" });
    const said = await call(agent, "report_gap", SENTRY);
    expect(said.value).toMatchObject({
      reported: true,
      reports: 1,
      already_flagged: false,
      person_sees: "Account A cannot reach Sentry: needed for #11. Connect it in that account's claude.ai connector settings.",
    });

    // It waits on the account's person, and on nobody else.
    const waiting = await waitingOn(db, personFor({ allowlist: [OWNER, OTHER] }, { githubId: OWNER.id, login: OWNER.login }), clock);
    expect(waiting.gaps.total).toBe(1);
    expect(waiting.gaps.rows[0]).toMatchObject({ label: "Account A", what: "Sentry", issue: 11, reports: 1 });
    expect((await waitingOn(db, personFor({ allowlist: [OWNER, OTHER] }, { githubId: OTHER.id, login: OTHER.login }), clock)).gaps.total).toBe(0);
    const tool = (await call(agent, "waiting_on", { kind: "gaps" })).value as { waiting: { kind: string; total: number; rows: { says: string }[] }[] };
    expect(tool.waiting[0]).toMatchObject({ kind: "gaps", total: 1 });

    const browser = await signedIn();
    const [row] = await workGaps(browser);
    expect(row).toMatchObject({ key: "gaps-connector-sentry", title: "Cannot reach Sentry", href: "/issues/11", button: { kind: "grant", gaps: [1] }, mark: { symbol: "bad", word: "Stopped an agent" }, track: [] });
    expect(row?.detail).toContain("Account A");
    expect(row?.detail).toContain("Needed for: Reading the new errors for the issue.");
    expect(row?.detail).toContain("Connect it in that account's claude.ai connector settings.");
    // It stopped an agent, so it is not Health › Access's.
    expect((await accessOf(browser)).rows).toEqual([]);
    // Work's count in the sidebar counts it.
    expect(((await (await browser.get("/shell.json")).json()) as { work: number }).work).toBe(1);
  });

  it("is one row however many sessions report it, with the count and the newest time", async () => {
    const { db } = await console_();
    const token = await account(db, "Account A");
    for (let index = 0; index < 5; index += 1) {
      clock = new Date(NOON.getTime() + index * 60_000);
      const agent = await session(token);
      // Spelled differently each time: the same thing all the same.
      await call(agent, "report_gap", { ...SENTRY, what: ["Sentry", "sentry", " Sentry  connector", "SENTRY", "Sentry MCP"][index], issue: 11 });
    }
    const gaps = await openGaps(db);
    expect(gaps).toHaveLength(1);
    expect(gaps[0]).toMatchObject({ reports: 5, lastAt: clock, firstAt: NOON });
    // Another account's same gap is its own row: it is granted in that account.
    await call(await session(await account(db, "Account B")), "report_gap", { ...SENTRY, issue: 11 });
    expect(await openGaps(db)).toHaveLength(2);
  });

  it("keeps no secret: a key as the name is refused, one in the reason is blanked, and the call log holds neither", async () => {
    const { db } = await console_();
    const agent = await session(await account(db, "Account A"));
    const refused = await call(agent, "report_gap", { ...SENTRY, what: KEY });
    expect(refused.isError).toBe(true);
    expect(refused.text).toContain("looks like a token or a key");
    await call(agent, "report_gap", { ...SENTRY, needed_for: `It wants ${KEY} to read errors.` });
    const [gap] = await openGaps(db);
    expect(gap?.neededFor).toBe("It wants [hidden] to read errors.");
    const { rows } = await db.query<{ text: string }>("select row_to_json(d)::text as text from console.agent_call_details d");
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.map((row) => row.text).join("\n")).not.toContain(KEY);
  });

  it("is reminded on a blocked check-in until the session reports what it could not reach", async () => {
    const { db } = await console_();
    const agent = await session(await account(db, "Account A"));
    const blocked = await call(agent, "check_in", { issue: 11, state: "blocked", note: "No Sentry" });
    expect(blocked.value?.hint).toContain("call report_gap");
    await call(agent, "report_gap", SENTRY);
    expect((await call(agent, "check_in", { issue: 11, state: "blocked", note: "No Sentry" })).value).not.toHaveProperty("hint");
    // A check-in that is not blocked is never reminded.
    expect((await call(agent, "check_in", { issue: 11, state: "working" })).value).not.toHaveProperty("hint");
    // Ten minutes on, the reminder comes back.
    clock = new Date(NOON.getTime() + 11 * 60_000);
    expect((await call(agent, "check_in", { issue: 11, state: "blocked" })).value?.hint).toBeTruthy();
  });

  it("is reminded only when that session itself reported nothing, whatever other sessions reported", async () => {
    const { db } = await console_();
    const token = await account(db, "Account A");
    const first = await session(token);
    const second = await session(token);
    await call(first, "report_gap", SENTRY);
    clock = new Date(NOON.getTime() + 60_000);
    await call(second, "report_gap", SENTRY);
    expect((await call(first, "check_in", { issue: 11, state: "blocked" })).value).not.toHaveProperty("hint");
    const third = await session(token);
    expect((await call(third, "check_in", { issue: 11, state: "blocked" })).value?.hint).toBeTruthy();
  });

  it("refuses an issue the copy does not hold, and leaves nothing behind", async () => {
    const { db } = await console_();
    const agent = await session(await account(db, "Account A"));
    const refused = await call(agent, "report_gap", { ...SENTRY, issue: 68840 });
    expect(refused.isError).toBe(true);
    expect(refused.text).toContain("no #68840");
    expect(await openGaps(db)).toHaveLength(0);
  });

  it("waits on the owner alone for a secret, a repository or a permission, and only the owner grants it", async () => {
    const { db } = await console_();
    const agent = await session(await account(db, "Account B", OTHER));
    const said = await call(agent, "report_gap", { kind: "secret", what: "SENTRY_AUTH_TOKEN", needed_for: "Reading errors.", could_go_on: true, issue: 11 });
    expect(said.value).toMatchObject({ waits_on: "the owner" });
    expect(said.value?.next).toContain("[human] issue");
    const people = { allowlist: [OWNER, OTHER] };
    expect((await waitingOn(db, personFor(people, { githubId: OWNER.id, login: OWNER.login }), clock)).gaps.total).toBe(1);
    expect((await waitingOn(db, personFor(people, { githubId: OTHER.id, login: OTHER.login }), clock)).gaps.total).toBe(0);
    // It went on without it: nobody's Work holds it, and Health › Access lists it, with Granted only for the owner.
    const person = await signedIn(OTHER);
    expect(await workGaps(person)).toEqual([]);
    expect((await accessOf(person)).rows).toMatchObject([{ key: "gaps-secret-sentry-auth-token", title: "Cannot reach SENTRY_AUTH_TOKEN", grant: [] }]);
    expect((await grant(person, [1], await person.csrf())).status).toBe(403);
    const owner = await signedIn(OWNER);
    expect(await workGaps(owner)).toEqual([]);
    const [row] = (await accessOf(owner)).rows;
    expect(row).toMatchObject({ key: "gaps-secret-sentry-auth-token", href: "/issues/11", grant: [1] });
    expect(row?.place).toContain("Never in a chat or an issue.");
    const granted = await grant(owner, row?.grant ?? [], await owner.csrf());
    expect([granted.status, await granted.json()]).toEqual([200, { notice: "Marked granted" }]);
    expect(await openGaps(db)).toHaveLength(0);
    expect((await accessOf(owner)).rows).toEqual([]);
  });

  it("is one row however many accounts hit it, and one press grants every gap of it the reader may (#7600)", async () => {
    const { db } = await console_();
    const permission = { kind: "permission", what: "Comment on pull requests", needed_for: "Posting the review.", could_go_on: false, issue: 11 };
    for (const [label, who] of [["Account A", OWNER], ["Account B", OTHER], ["Account C", OTHER]] as const) await call(await session(await account(db, label, who)), "report_gap", permission);
    // A permission waits on the owner, whichever account hit it.
    const owner = await signedIn(OWNER);
    const rows = await workGaps(owner);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ title: "Cannot reach Comment on pull requests", button: { kind: "grant", gaps: [3, 2, 1] } });
    expect(rows[0]?.detail).toContain("3 accounts hit it");
    // Nobody else may grant it, and a press of the whole group is refused whole: nothing is marked.
    const person = await signedIn(OTHER);
    expect(await workGaps(person)).toEqual([]);
    expect((await grant(person, [1, 2, 3], await person.csrf())).status).toBe(403);
    expect(await openGaps(db)).toHaveLength(3);
    // An id the console does not know refuses the press too, and asking for none is refused.
    expect((await grant(owner, [1, 99], await owner.csrf())).status).toBe(404);
    expect((await grant(owner, [], await owner.csrf())).status).toBe(422);
    expect(await openGaps(db)).toHaveLength(3);
    const granted = await grant(owner, [3, 2, 1], await owner.csrf());
    expect([granted.status, await granted.json()]).toEqual([200, { notice: "Marked granted" }]);
    expect(await openGaps(db)).toHaveLength(0);
    expect(await workGaps(owner)).toEqual([]);
  });

  it("links Starting agents' line to the row the gap is drawn in: Work when it stopped an agent, Access when it went on (#7600)", async () => {
    const { db } = await console_();
    const agent = await session(await account(db, "Account A"));
    await call(agent, "report_gap", SENTRY);
    await call(agent, "report_gap", { kind: "host", what: "api.example.com", needed_for: "Its API.", could_go_on: true });
    const page = await (await (await signedIn()).get("/settings/accounts.json")).text();
    expect(page).toContain('"/work#gaps-connector-sentry"');
    expect(page).toContain('"/health/access#gaps-host-api-example-com"');
    expect(page).not.toContain("/inbox");
  });

  it("is no longer shown once its connection has been ended", async () => {
    const { db } = await console_();
    await call(await session(await account(db, "Account A")), "report_gap", SENTRY);
    expect(await openGaps(db)).toHaveLength(1);
    await db.query("update console.agent_connections set revoked_at = $1", [clock]);
    expect(await openGaps(db)).toHaveLength(0);
  });

  it("is said to every session at connect and in the task's prompt", () => {
    expect(INSTRUCTIONS).toContain("report_gap");
    expect(TASK_PROMPT).toContain("report_gap");
    expect(TASK_PROMPT).toContain('"connectors"');
  });
});

describe("the connector list", () => {
  it("is stored per account, shown on its row, and clears a connector gap it proves but not a host gap", async () => {
    const { db } = await console_();
    const token = await account(db, "Account A");
    const first = await session(token);
    await call(first, "report_gap", SENTRY);
    await call(first, "report_gap", { kind: "host", what: "sentry", needed_for: "Its API.", could_go_on: true });

    const later = await session(token);
    const said = await call(later, "check_in", { issue: 11, state: "starting", connectors: ["Sentry", "Supabase", "Supabase", KEY] });
    expect(said.value).toMatchObject({ connectors_kept: true, granted_now: ["Sentry"] });
    const left = await openGaps(db);
    expect(left.map((gap) => gap.kind)).toEqual(["host"]);

    const page = await (await (await signedIn()).get("/settings/accounts.json")).text();
    expect(page).toContain("Can reach: Sentry, Supabase");
    expect(page).not.toContain(KEY);
    expect(page).toContain("Cannot reach sentry · host");

    // A long list or a long name is cut, never a reason to refuse the check-in.
    const long = await call(later, "check_in", { issue: 11, state: "working", connectors: ["x".repeat(70), ...Array.from({ length: 50 }, (_, index) => `Connector ${index}`)] });
    expect(long.value).toMatchObject({ checked_in: true, connectors_kept: true });
    const { rows } = await db.query<{ connectors: string[] }>("select connectors from console.account_reach");
    expect(rows[0]?.connectors).toHaveLength(40);
    expect(rows[0]?.connectors[0]).toBe("x".repeat(60));
  });

  it("clears only its own account's gaps", async () => {
    const { db } = await console_();
    await call(await session(await account(db, "Account A")), "report_gap", SENTRY);
    const b = await session(await account(db, "Account B"));
    await call(b, "check_in", { issue: 11, state: "starting", connectors: ["Sentry"] });
    expect((await openGaps(db)).map((gap) => gap.label)).toEqual(["Account A"]);
  });

  it("is cleaned: names only, one line, no repeats, nothing shaped like a key", () => {
    expect(cleanConnectors(["Sentry", " sentry ", "Vercel\nMCP", KEY, ""])).toEqual(["Sentry", "Vercel MCP"]);
    expect(keyOf("Vercel  MCP")).toBe("vercel");
  });
});

describe("Granted", () => {
  it("clears the flag for the account's person or the owner, is refused to anyone else, and a new report opens it again", async () => {
    const { db } = await console_();
    const agent = await session(await account(db, "Account B", OTHER));
    await call(agent, "report_gap", SENTRY);

    // Needs you lists only what waits on its reader (#7076, #7600), so the owner's does not show another person's gap.
    const owner = await signedIn(OWNER);
    expect(await workGaps(owner)).toEqual([]);

    const person = await signedIn(OTHER);
    expect(await workGaps(person)).toMatchObject([{ key: "gaps-connector-sentry", button: { kind: "grant", gaps: [1] } }]);
    expect((await person.post("/gaps/1/granted", {})).status).toBe(403);
    // A form from a page drawn before #7600 still posts under /inbox/: it works, and lands on Settings → Accounts, where gaps are listed too.
    const granted = await person.post("/inbox/gaps/1/granted", { csrf: await person.csrf() });
    expect([granted.status, granted.headers.get("location")]).toEqual([303, "/settings/accounts?done=granted"]);
    expect(await openGaps(db)).toHaveLength(0);
    expect(await workGaps(person)).toEqual([]);

    clock = new Date(NOON.getTime() + 3_600_000);
    const again = await call(agent, "report_gap", SENTRY);
    expect(again.value).toMatchObject({ reports: 1, already_flagged: false });
    expect(await openGaps(db)).toHaveLength(1);
  });

  it("is refused to a person who is neither the account's nor the owner", async () => {
    const { db } = await console_();
    const third = { id: 6160, login: "octo-third" };
    await (running as Running).stop();
    running = await start({ db, now: () => clock, allowlist: [OWNER, OTHER, third] });
    await call(await session(await account(db, "Account B", OTHER)), "report_gap", SENTRY);
    const browser = await signedIn(third);
    expect(await workGaps(browser)).toEqual([]);
    const refused = await grant(browser, [1], await browser.csrf());
    expect([refused.status, await refused.json()]).toEqual([403, { problem: `${OTHER.login}, whose account it is, or the owner marks this granted.` }]);
    expect(await openGaps(db)).toHaveLength(1);
  });
});

describe("the Agents page", () => {
  it("says what an account cannot reach once, on Work, and not on each of its agents' rows (#7187)", async () => {
    const { db } = await console_();
    const agent = await session(await account(db, "Account A"));
    await call(agent, "check_in", { issue: 11, state: "blocked", note: "No Sentry connector" });
    await call(agent, "report_gap", SENTRY);
    const browser = await signedIn();
    const page = JSON.stringify(await (await browser.get("/agents.json")).json());
    expect(page).toContain("Blocked: No Sentry connector");
    expect(page).not.toContain("Cannot reach");
    expect((await workGaps(browser)).filter((row) => row.title === "Cannot reach Sentry")).toHaveLength(1);
  });
});

describe("start warnings", () => {
  it("warn when the issue names a connector the account has a gap for or has not listed, and only then", async () => {
    const db = await testDatabase();
    open.push(db);
    const a = { githubId: OWNER.id, login: OWNER.login, label: "Account A" };
    const b = { githubId: OTHER.id, login: OTHER.login, label: "Account B" };
    // A gap is shown while its connection lives.
    for (const one of [a, b]) await db.query("insert into console.agent_connections (github_id, github_login, label, client_id) values ($1, $2, $3, 'c')", [one.githubId, one.login, one.label]);
    await reportGap(db, a, { kind: "connector", what: "Sentry", neededFor: "errors", couldGoOn: false, issue: 11 }, NOON);
    const said = async (account: typeof a, words: string) => warningLines(startWarnings(await readKnown(db), account, words)).map(warningSentence);
    expect(await said(a, "Read the new errors from Sentry")).toEqual(["Needs the Sentry connector, by its words. Account A reported that it cannot reach it."]);
    // A word inside another word is not the connector, and neither is the same word spelled as an everyday word.
    expect(startWarnings(await readKnown(db), a, "Sentryish things")).toEqual([]);
    expect(startWarnings(await readKnown(db), a, "a sentry at the gate")).toEqual([]);
    // Not listed: only once the account has sent its list, and only for what another account has.
    expect(startWarnings(await readKnown(db), b, "Check the deploy on Vercel")).toEqual([]);
    await recordReach(db, a, ["Vercel", "Supabase"], NOON);
    await recordReach(db, b, ["Supabase"], NOON);
    expect(await said(b, "Check the deploy on Vercel and the Supabase logs")).toEqual(["Needs the Vercel connector, by its words. Account B did not list it."]);
    expect(startWarnings(await readKnown(db), a, "Something with no connector in it")).toEqual([]);
    // Said once per connector, naming every account that lacks it (#6950).
    const c = { githubId: OTHER.id, label: "Account C" };
    await recordReach(db, { ...c, login: OTHER.login }, ["Supabase"], NOON);
    const known = await readKnown(db);
    const both = [...startWarnings(known, b, "Check Vercel"), ...startWarnings(known, c, "Check Vercel")];
    expect(warningLines(both).map(warningSentence)).toEqual(["Needs the Vercel connector, by its words. Account B and Account C did not list it."]);
    // One line per connector, whatever is known of each account's lack.
    const ofA = { githubId: a.githubId, label: a.label };
    expect(warningSentence(warningLines([{ connector: "Mobbin", account: ofA, reported: true }, { connector: "mobbin", account: c, reported: false }])[0]!)).toBe(
      "Needs the Mobbin connector, by its words. Account A reported that it cannot reach it; Account C did not list it.",
    );
  });

  it("are shown on the issue's page before a press, for an account that could be started", async () => {
    const db = await testDatabase();
    open.push(db);
    await storeItems(db, ITEMS, NOON);
    await db.query("update console.github_sync set last_read_at = $1", [NOON]);
    const key = sealKey("a secret only the machine holds");
    running = await start({ db, now: () => clock, allowlist: [OWNER, OTHER], startKey: () => key });
    await account(db, "Account A");
    await createStarts({ db, fire: async () => ({ ok: true, sessionId: null, sessionUrl: null }), key: () => key, now: () => clock }).setAddress(
      { githubId: OWNER.id, login: OWNER.login },
      "Account A",
      "https://api.anthropic.com/v1/claude_code/routines/trig_01ABCDEFGHJKLMNOPQRSTUVW/fire",
      "sk-ant-oat01-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    );
    const browser = await signedIn();
    const warningsOn = async (number: number) => ((await (await browser.get(`/issues/${number}.json`)).json()) as ItemData).agents?.warnings ?? [];
    expect((await warningsOn(11)).map((line) => line.words).join("\n")).not.toContain("Needs the Sentry");
    await reportGap(db, { githubId: OWNER.id, login: OWNER.login, label: "Account A" }, { kind: "connector", what: "Sentry", neededFor: "errors", couldGoOn: false, issue: 11 }, NOON);
    const warned = await warningsOn(11);
    expect(warned.map((line) => line.words)).toContain("Needs the Sentry connector, by its words. Account A reported that it cannot reach it.");
    // The warning leads to the account's own row in Settings, which carries that anchor.
    expect(warned[0]?.href).toBe(`${ACCOUNTS_PATH}#account-${OWNER.id}-Account-A`);
    expect(((await (await browser.get("/settings/accounts.json")).json()) as AccountsData).accounts.map((row) => row.anchor)).toContain(`account-${OWNER.id}-Account-A`);
    // An issue whose words name no connector it lacks says nothing.
    expect((await warningsOn(12)).map((line) => line.words).join("\n")).not.toContain("Needs the Sentry");
  });

  it("are answered by start_agent, from the plan's words too, and a start is never refused for them", async () => {
    const db = await testDatabase();
    open.push(db);
    await storeItems(db, ITEMS, NOON);
    await db.query("update console.github_sync set last_read_at = $1", [NOON]);
    const key = sealKey("a secret only the machine holds");
    const fire = async () => ({ ok: true as const, sessionId: null, sessionUrl: null });
    running = await start({ db, now: () => clock, allowlist: [OWNER, OTHER], startKey: () => key, fire });
    const token = await account(db, "Account A");
    const desk = createStarts({ db, fire, key: () => key, now: () => clock });
    await desk.setAddress({ githubId: OWNER.id, login: OWNER.login }, "Account A", "https://api.anthropic.com/v1/claude_code/routines/trig_01ABCDEFGHJKLMNOPQRSTUVW/fire", "sk-ant-oat01-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
    await reportGap(db, { githubId: OWNER.id, login: OWNER.login, label: "Account A" }, { kind: "connector", what: "Sentry", neededFor: "errors", couldGoOn: false, issue: 11 }, NOON);
    const agent = await session(token);
    const started = await call(agent, "start_agent", { issue: 11, kind: "plan", account: "Account A" });
    expect(started.value?.warnings).toEqual(["Needs the Sentry connector, by its words. Account A reported that it cannot reach it."]);
    // #12's words name nothing it lacks; the plan waiting on it does. The plan start's session picked it up (#7087), so the account is not silent an hour on.
    await db.query("update console.agent_starts set taken_at = created_at");
    clock = new Date(NOON.getTime() + 3_600_000);
    const plan = await desk.planPosted(12, "Read the errors in Sentry first.", { githubId: OWNER.id, login: OWNER.login, label: "Account A", session: null });
    const built = await call(agent, "start_agent", { issue: 12, kind: "build", plan, account: "Account A" });
    expect(built.isError).toBe(false);
    expect(built.value?.warnings).toEqual(["Needs the Sentry connector, by its words. Account A reported that it cannot reach it."]);
  });

  it("read as one sentence a person can act on", () => {
    expect(gapSentence({ label: "Account A", kind: "host", what: "api.example.com", neededFor: "x", issue: null })).toBe("Account A cannot reach api.example.com: needed for x. Allow the host in that account's environment network settings.");
  });
});

describe("check_in's model (#7129)", () => {
  it("keeps the model a session says it runs on, refuses one that is not a name, and shows it on its account's row", async () => {
    const { db } = await console_();
    const agent = await session(await account(db, "Account A"));
    expect((await call(agent, "check_in", { issue: 11, state: "starting", model: "rm -rf /; echo" })).isError).toBe(true);
    // A 1M-context session names its model with a "[1m]" tail: a name, not a reason to refuse the check-in.
    expect(MODEL_SHAPE.test("claude-sonnet-4-5-20250929[1m]")).toBe(true);
    expect((await call(agent, "check_in", { issue: 11, state: "starting", model: "claude-opus-5-5" })).value).toMatchObject({ checked_in: true });
    // A later check-in that leaves it out keeps it.
    await call(agent, "check_in", { issue: 11, state: "working" });
    const { rows } = await db.query<{ model: string | null }>("select model from console.agent_sessions");
    expect(rows.map((row) => row.model)).toEqual(["claude-opus-5-5"]);
    const browser = await signedIn();
    const agents = (await (await browser.get("/health/agents.json")).json()) as { accounts: { label: string; model: string | null; about: string }[] };
    expect(agents.accounts.find((one) => one.label === "Account A")).toMatchObject({ model: "Opus 5.5", about: expect.stringContaining("Its agents run on Opus 5.5") });
  });
});

describe("check_in's plan step (#7467; Paul, 2026-12-10)", () => {
  it("keeps the step a session says it is on while it stays on the issue, refuses a step past its plan, and clears it on another issue", async () => {
    const { db } = await console_();
    const agent = await session(await account(db, "Account A"));
    const stepOf = async () => (await db.query<{ step: number | null; steps: number | null; step_name: string | null }>("select step, steps, step_name from console.agent_sessions")).rows[0];
    expect((await call(agent, "check_in", { issue: 11, state: "working", step: 7, steps: 6 })).isError).toBe(true);
    expect((await call(agent, "check_in", { issue: 11, state: "working", step: 2 })).isError).toBe(true);
    expect((await call(agent, "check_in", { issue: 11, state: "working", step: 3, steps: 6, step_name: "Write  the\ntests" })).value).toMatchObject({ checked_in: true });
    expect(await stepOf()).toEqual({ step: 3, steps: 6, step_name: "Write the tests" });
    await call(agent, "check_in", { issue: 11, state: "waiting_for_review" });
    expect(await stepOf()).toEqual({ step: 3, steps: 6, step_name: "Write the tests" });
    await call(agent, "check_in", { issue: 12, state: "working" });
    expect(await stepOf()).toEqual({ step: null, steps: null, step_name: null });
  });
});
