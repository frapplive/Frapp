import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { afterEach, describe, expect, it } from "vitest";

import { MCP_PATH } from "./agent-door.js";
import type { Db } from "./db.js";
import { membersData } from "./http/members-data.js";
import { chapterRow, SITUATIONS, weekRows } from "./testing/members-answers.js";
import { OWNER, start, testDatabase, type Running } from "./testing/harness.js";
import { schoolBack, termOf } from "./terms.js";
import type { MembersData } from "../web/routes.js";

/**
 * Members: what the page says of the lake's answers in each situation, how the answers are asked of BigQuery and kept,
 * and the agents' `metric` tool over the same answers. Every number is made up.
 */

type Situation = keyof typeof SITUATIONS;
const page = (name: Situation) => membersData(SITUATIONS[name].answers, SITUATIONS[name].now);
/** A section's chapters as a person reads them: name, what is under it, the one line, and the lines after it. */
const said = (data: MembersData) => Object.fromEntries(data.sections.map((section) => [section.title, section.chapters.map((one) => [one.name, one.sub, one.big, ...one.lines])]));

describe("what Members says", () => {
  it("puts the stuck chapter first in a school week, and says what each chapter did", () => {
    const data = page("school-week");
    expect(data.line).toEqual({ symbol: "ok", word: "Working", title: "27 members did something this week, in 3 chapters", detail: "Updated at 12:00 PM · newest record 11:59 AM · chapters as of last night" });
    expect(said(data)).toEqual({
      Stuck: [["Chapter C", "3 members · started January 14", "Nobody has joined in 9 days", "2 of 3 did something this week", "7 short of 10 members · no event yet", "2 invites unused, the older one 8 days old"]],
      "Other chapters": [
        ["Chapter A", "24 members · started November 24", "17 of 24 did something this week", "14 wrote in chat · 9 checked themselves in · 5 finished a task · no minutes posted", "One person wrote 41 of 96 messages", "15 can get notifications. 4 haven't opened Frapp since the day they joined"],
        ["Chapter B", "9 members · started December 3", "8 of 9 did something this week", "1 short of 10 members", "First event was Thursday · 7 people checked themselves in this week"],
      ],
    });
    const [stuck, [a, b]] = data.sections.map((section) => section.chapters.map((one) => one.weeks)) as [unknown[], MembersData["sections"][number]["chapters"][number]["weeks"][]];
    // Two weeks are no shape yet.
    expect(stuck).toEqual([null]);
    expect([a?.from, a?.to, a?.said]).toEqual(["Nov 23", "Jan 18", "People who did something each week from November 23: 8 on a school break, 17, 18, 16, 3 on a school break, 2 on a school break, 3 on a school break, 16, 17"]);
    expect(a?.bars.flatMap((bar, index) => (bar.off ? [index] : []))).toEqual([0, 4, 5, 6]);
    expect(b?.bars.flatMap((bar, index) => (bar.off ? [index] : []))).toEqual([3, 4, 5]);
    expect(data.places).toEqual({ title: "3 of 25 free places taken", detail: "No card on file yet" });
  });

  it("calls nothing stuck or quiet over a break", () => {
    const data = page("winter-break");
    expect(data.line).toMatchObject({ symbol: "ok", title: "3 members did something this week, in 1 chapter", detail: "Updated at 12:00 PM · newest record 11:59 AM · chapters as of last night · school is out until January 11" });
    expect(said(data)).toEqual({
      Chapters: [
        ["Chapter A", "24 members · started November 24", "3 of 24 did something this week", "A usual school week: 17", "15 can get notifications. 4 haven't opened Frapp since the day they joined"],
        ["Chapter B", "9 members · started December 3", "Nobody this week", "1 short of 10 members", "5 invites unused, the oldest 16 days old"],
      ],
    });
  });

  it("lists every stuck chapter with its reason, however many there are", () => {
    const [stuck] = page("many-stuck").sections;
    expect([stuck?.title, stuck?.whole, stuck?.chapters.map((one) => one.big)]).toEqual(["Stuck", true, Array(7).fill("Nobody has joined in 9 days")]);
  });

  it("counts the days nobody joined from when recording came back on, and says nothing of invites from before", () => {
    const { answers, now } = SITUATIONS["school-week"];
    const back = chapterRow("a", "2027-01-23", { members: 1, recorded_since: "2027-01-13", last_joined_on: null, first_invite_on: null, five_writing_on: null, first_event_on: null });
    expect(said(membersData({ ...answers, chapters: [back], chapter_weeks: [] }, now))).toEqual({ Stuck: [["Chapter A", "1 member · started November 24 · recorded since January 13", "Nobody has joined in 10 days", "9 short of 10 members"]] });
  });

  it("counts chapters with a card and those started this week, and puts the quietest of many first", () => {
    const data = page("ten-chapters");
    expect(data.line.title).toBe("136 members did something this week, in 10 chapters");
    expect(data.sections.map((section) => [section.title, section.chapters.map((one) => one.end)])).toEqual([
      ["Stuck", ["2 of 3"]],
      ["Other chapters", ["5 of 11", "14 of 27", "12 of 22", "19 of 33", "22 of 38", "11 of 16", "12 of 14", "23 of 26", "16 of 18"]],
    ]);
    // One that started this week, listed among the others, says the day.
    expect(data.sections[1]?.chapters[0]?.sub).toBe("11 members · started Monday");
    expect(data.places).toEqual({ title: "10 of 25 free places taken", detail: "4 with a card on file · 1 chapter started this week" });
  });

  it("knows nothing of a chapter with recording off but its place", () => {
    const data = page("recording-off");
    expect(data.line.detail).toBe("Updated at 12:00 PM · newest record 11:59 AM · chapters as of last night · 1 chapter has recording turned off");
    expect(said(data)["Recording off"]).toEqual([["A chapter", "Nothing is recorded about how it uses Frapp", null]]);
    // Nor whether it has a card.
    expect(data.places).toEqual({ title: "2 of 25 free places taken", detail: "" });
    const { answers, now } = SITUATIONS["recording-off"];
    const paid = membersData({ ...answers, chapters: answers.chapters.map((one) => (one.recording_off ? one : { ...one, card_on_file: true })) }, now);
    expect(paid.places?.detail).toBe("At least 1 with a card on file");
  });

  it("says no member did anything only of chapters it could count", () => {
    const line = (data: MembersData) => [data.line.title, data.line.detail.split(" · ").slice(3).join(" · ")];
    expect(line(page("only-off"))).toEqual(["No chapter can be counted", "3 chapters have recording turned off"]);
    expect(said(page("only-off"))).toEqual({ "Recording off": [["3 chapters", "Nothing is recorded about how they use Frapp", null]] });
    expect(line(page("only-small"))).toEqual(["No chapter can be counted", "1 chapter is too small to count"]);
    expect(line(page("only-council"))).toEqual(["No chapter can be counted", ""]);
    const { answers, now } = SITUATIONS["only-small"];
    const quiet = { chapters: [chapterRow("b", "2027-01-23")], chapter_weeks: weekRows("b", "2027-01-18", [0]) };
    expect(line(membersData({ ...answers, ...quiet }, now))).toEqual(["No member did anything this week", ""]);
    const both = { chapters: [...answers.chapters, ...quiet.chapters], chapter_weeks: [...answers.chapter_weeks, ...quiet.chapter_weeks] };
    expect(line(membersData({ ...answers, ...both }, now))).toEqual(["No member did anything this week in the 1 chapter counted", "1 chapter is too small to count"]);
  });

  it("counts nobody in a chapter of one, which is not a group", () => {
    const data = page("new-chapter");
    expect(data.line.title).toBe("27 members did something this week, in 3 chapters");
    expect(data.sections.map((section) => section.title)).toEqual(["Stuck", "Started this week", "Other chapters"]);
    expect(data.sections[1]?.chapters).toMatchObject([{ sub: "1 member · started January 20", big: "No invite sent yet", lines: [], end: null }]);
    // Two people are not one either, and that they have no weeks is no part of a count gone missing.
    const { answers, now } = SITUATIONS["school-week"];
    const two = membersData({ ...answers, chapters: [chapterRow("a", "2027-01-23", { members: 2, last_joined_on: "2027-01-20" })], chapter_weeks: [] }, now);
    expect([two.line.symbol, two.sections[0]?.chapters]).toMatchObject(["ok", [{ big: "8 short of 10 members", lines: [], end: null, weeks: null }]]);
  });

  it("says first when the numbers can't be trusted, and judges no chapter then", () => {
    const old = (name: Situation) => {
      const data = page(name);
      return [data.line.symbol, data.line.title, data.line.detail, data.sections.map((section) => section.title), data.places];
    };
    expect(old("records-stopped")).toEqual(["bad", "No records for 3 hours", "The last one came at 9:14 AM", ["As of last night"], null]);
    expect(old("count-stopped")).toEqual(["bad", "Not counted for 5 hours", "The last count was made at 7:00 AM", ["As of last night"], null]);
    expect(old("nights-missed")).toEqual(["bad", "Chapters not counted since January 20", "They are counted every night", ["As of January 20"], null]);
    expect(old("half-night")).toEqual(["bad", "Only part of the last count arrived", "The week is missing for 1 chapter", ["As of last night"], null]);
    expect(said(page("records-stopped"))).toEqual({ "As of last night": [["Chapter A", "24 members · started November 24", "17 of 24 did something this week", "15 can get notifications. 4 haven't opened Frapp since the day they joined"]] });
    // What wasn't counted is not nobody.
    expect(page("half-night").sections[0]?.chapters).toMatchObject([{ big: "Not counted this week", end: null, weeks: null }]);
    // The night the lake still has then is a Sunday's, and others may have come after it.
    const missed = SITUATIONS["nights-missed"];
    const long = (night: string) => membersData({ ...missed.answers, chapters: missed.answers.chapters.map((one) => ({ ...one, night })) }, missed.now);
    expect([long("2027-01-09").line.title, long("2027-01-03").line.title, long("2027-01-03").sections[0]?.title]).toEqual(["Chapters not counted since January 9", "Chapters not counted for over two weeks", "As of January 3"]);
    const { answers, now } = SITUATIONS["records-stopped"];
    // One chapter left behind dates the page.
    const behind = membersData({ ...answers, pulse: SITUATIONS["school-week"].answers.pulse, chapters: [...answers.chapters, chapterRow("b", "2027-01-19")] }, now);
    expect(behind.line.title).toBe("Chapters not counted since January 19");
    // And when records stopped too, the chapters are still no newer than their own night.
    const both = membersData({ ...answers, chapters: answers.chapters.map((one) => ({ ...one, night: "2027-01-20" })) }, now);
    expect([both.line.title, both.sections[0]?.title]).toEqual(["No records for 3 hours", "As of January 20"]);
    const never = membersData({ ...answers, pulse: [{ updated_at: "2027-01-23T17:00:00Z", newest_row_at: null }] }, now);
    expect(never.line.title).toBe("No records for two weeks");
    const days = membersData({ ...answers, pulse: [{ updated_at: "2027-01-23T17:00:00Z", newest_row_at: "2027-01-20T14:14:00Z" }] }, now);
    expect([days.line.title, days.line.detail, days.sections[0]?.title]).toEqual(["No records for 3 days", "The last one came on January 20 at 9:14 AM", "As of last night"]);
  });

  it("says so while the team is counted, and before the first night", () => {
    expect(page("team-counted").line.detail).toBe("Updated at 12:00 PM · newest record 11:59 AM · chapters as of last night · the team is counted, because the team list matches no account");
    expect(page("nothing-yet")).toEqual({ line: { symbol: "idle", word: "Not counted", title: "No chapter has been counted in the last two weeks", detail: "Chapters are counted every night · newest record 11:59 AM" }, sections: [], places: null });
  });

  it("shows the week that ended on a Monday, and a council beside the chapters but in none of their counts", () => {
    const data = page("monday");
    expect(data.line.title).toBe("17 members did something last week, in 1 chapter");
    expect(data.sections[0]?.chapters.map((one) => [one.name, one.chip, one.big, one.lines.length])).toEqual([
      ["Chapter A", null, "17 of 24 did something last week", 3],
      ["Chapter K", "Council", "Council events aren't counted yet", 0],
    ]);
    // Today's few hours are no bar.
    expect(data.sections[0]?.chapters[0]?.weeks?.to).toBe("Jan 18");
  });

  it("gives a council no count, however many wrote in its chat, because its own events aren't counted yet", () => {
    expect(page("only-council").sections[0]?.chapters).toMatchObject([{ big: "Council events aren't counted yet", lines: [], end: null, weeks: null }]);
  });

  it("lists a chapter that started today, a Monday, as no part of the week that ended", () => {
    const { answers, now } = SITUATIONS["monday"];
    const data = membersData({ ...answers, chapters: [...answers.chapters, chapterRow("n", "2027-01-25", { started_on: "2027-01-25", members: 3 })] }, now);
    expect([data.line.symbol, data.sections.map((section) => section.title), data.places?.detail]).toEqual(["ok", ["Chapters"], "No card on file yet"]);
  });

  it("judges the last week of a break as a break on the Monday school is back", () => {
    const data = page("first-monday-back");
    expect([data.line.title, data.line.detail]).toEqual(["4 members did something last week, in 2 chapters", "Updated at 12:00 PM · newest record 11:59 AM · chapters as of last night · school was out last week"]);
    expect(said(data)).toEqual({
      Chapters: [
        ["Chapter A", "24 members · started November 24", "3 of 24 did something last week", "A usual school week: 17", "15 can get notifications. 4 haven't opened Frapp since the day they joined"],
        ["Chapter B", "9 members · started December 3", "1 of 9 did something last week", "1 short of 10 members"],
      ],
    });
  });

  it("holds a school week against whole ones only once most of it is counted", () => {
    const lines = (night: string) => {
      const { answers } = SITUATIONS["tuesday"];
      const pulse = [{ updated_at: `${night}T17:00:00Z`, newest_row_at: `${night}T16:59:00Z` }];
      return membersData({ ...answers, pulse, chapters: answers.chapters.map((one) => ({ ...one, night })) }, new Date(`${night}T17:20:00Z`)).sections[0]?.chapters[0]?.lines[0];
    };
    expect(["2027-01-26", "2027-01-27", "2027-01-28", "2027-02-01"].map(lines)).toEqual([...Array(2).fill("6 wrote in chat · no self check-ins · no tasks finished · no minutes posted"), ...Array(2).fill("A usual school week: 17")]);
  });

  it("says how short a school week still is, in words and on its bar, until most of it is counted", () => {
    const { answers } = SITUATIONS["tuesday"];
    const at = (night: string, people = 6) => {
      const pulse = [{ updated_at: `${night}T17:00:00Z`, newest_row_at: `${night}T16:59:00Z` }];
      const weeks = answers.chapter_weeks.map((row) => (row.week === "2027-01-25" ? { ...row, people, still_in: people } : row));
      const data = membersData({ ...answers, pulse, chapter_weeks: weeks, chapters: answers.chapters.map((one) => ({ ...one, night })) }, new Date(`${night}T17:20:00Z`));
      const chapter = data.sections[0]?.chapters[0];
      return [data.line.title, chapter?.big, chapter?.weeks?.to, chapter?.weeks?.bars.filter((bar) => bar.partial).map((bar) => bar.week), chapter?.weeks?.said.split(", ").at(-1)];
    };
    expect(at("2027-01-26")).toEqual(["6 members did something so far this week, in 1 chapter", "6 of 24 did something so far this week", "Jan 25, so far", ["2027-01-25"], "6 so far"]);
    expect(at("2027-01-27", 0).slice(0, 2)).toEqual(["No member did anything so far this week", "Nobody so far this week"]);
    expect(at("2027-01-28")).toEqual(["6 members did something this week, in 1 chapter", "6 of 24 did something this week", "Jan 25", [], "6"]);
  });

  it("tells a screen reader which weeks were a break", () => {
    const [chapter] = page("winter-break").sections[0]?.chapters ?? [];
    expect(chapter?.weeks?.said).toBe("People who did something each week from November 23: 8 on a school break, 17, 18, 16, 3 on a school break");
  });

  it("counts this week by who is still a member, and says nobody only when nobody did anything", () => {
    const data = page("left");
    expect(data.line.title).toBe("12 members did something this week, in 1 chapter");
    expect(said(data).Chapters).toEqual([["Chapter A", "12 members · started November 24", "12 of 12 did something this week", "11 wrote in chat · 11 checked themselves in · no tasks finished · no minutes posted", "6 can get notifications"]]);
    // A week gone by had other members.
    expect(data.sections[0]?.chapters[0]?.weeks?.bars.map((bar) => bar.people)).toEqual([10, 0, 0, 0, 13, 12]);
    const { answers, now } = SITUATIONS["left"];
    // The weeks were counted an hour after the members, and somebody joined in between.
    const fewer = membersData({ ...answers, chapters: [chapterRow("a", "2027-01-23", { members: 11 })] }, now);
    expect(fewer.sections[0]?.chapters).toMatchObject([{ big: "11 of 11 did something this week", end: "11 of 11" }]);
    const gone = membersData({ ...answers, chapter_weeks: answers.chapter_weeks.map((row) => ({ ...row, still_in: 0 })) }, now);
    expect([gone.line.title, gone.sections[0]?.chapters[0]?.big]).toEqual(["No member did anything this week", "0 of 12 did something this week"]);
  });

  it("says one person's share of the messages only where the lake gives it, which is among five writers or more", () => {
    const wrote = (people: number) => {
      const { answers, now } = SITUATIONS["left"];
      return said(membersData({ ...answers, chapter_weeks: weekRows("a", "2027-01-18", [9], { message: [10, people, 9] }) }, now)).Chapters?.[0]?.includes("One person wrote 9 of 10 messages");
    };
    expect([wrote(4), wrote(5)]).toEqual([false, true]);
  });

  it("claims nothing of the time a chapter had recording off", () => {
    const data = page("recording-back");
    // What is empty may have happened then, so nothing is said not to have, and the week is only as long as its record.
    expect(said(data)).toEqual({
      Stuck: [["Chapter B", "9 members · started December 3 · recorded since January 5", "Nobody has joined in 18 days", "8 of 9 did something this week", "1 short of 10 members"]],
      "Other chapters": [["Chapter A", "24 members · started November 24 · recorded since Wednesday", "5 of 24 did something since Wednesday", "4 wrote in chat · no self check-ins · no tasks finished · no minutes posted", "15 can get notifications"]],
    });
    // Weeks from before it are no part of the bars, and the two sides of a gap never stand together.
    expect(data.sections.flatMap((section) => section.chapters.map((one) => one.weeks))).toEqual([null, null]);
    // On again today, a Monday: last week has no count, and that is no count gone missing.
    const { answers } = SITUATIONS["monday"];
    const today = membersData({ ...answers, chapters: answers.chapters.map((one) => (one.chapter === "a" ? { ...one, recorded_since: "2027-01-25" } : one)) }, SITUATIONS["monday"].now);
    expect([today.line.symbol, today.sections[0]?.chapters[0]?.big]).toEqual(["ok", "Not counted last week"]);
  });

  it("counts a chapter's quiet days from the day school came back", () => {
    const at = (day: string) => {
      const chapters = [chapterRow("a", day, { started_on: "2026-12-10", members: 4 })];
      return membersData({ ...SITUATIONS["school-week"].answers, pulse: [{ updated_at: `${day}T17:00:00Z`, newest_row_at: `${day}T16:59:00Z` }], chapters, chapter_weeks: weekRows("a", "2027-01-11", Array(12).fill(2)) }, new Date(`${day}T17:05:00Z`)).sections.map((section) => section.title);
    };
    expect([at("2027-01-17"), at("2027-01-18")]).toEqual([["Chapters"], ["Stuck"]]);
    // It stays there until somebody joins, however long that takes.
    expect(at("2027-03-20")).toEqual(["Stuck"]);
  });

  it("knows the terms", () => {
    expect([termOf("2026-12-18")?.from, termOf("2026-12-21"), schoolBack("2026-12-21"), schoolBack("2027-06-01")]).toEqual(["2026-11-30", undefined, "2027-01-11", undefined]);
  });
});

const open: Db[] = [];
const clients: Client[] = [];
let running: Running | undefined;
afterEach(async () => {
  await Promise.all(clients.splice(0).map((client) => client.close().catch(() => {})));
  await running?.stop();
  running = undefined;
  await Promise.all(open.splice(0).map((db) => db.close()));
});

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const { now: NOW, answers: ANSWERS } = SITUATIONS["school-week"];
/** BigQuery's answer for a table: these rows, or the school week's own. */
const whole = (table: string, rows: readonly object[] = ANSWERS[table as keyof typeof ANSWERS]) => json({ jobComplete: true, rows: rows.map((row) => ({ f: [{ v: JSON.stringify(row) }] })) });
const refusal = (status: number, reason: string) => () => json({ error: { code: status, errors: [{ reason }] } }, status);

/** The console with BigQuery answered by a stand-in, which writes down what it was asked. */
async function console_({ bigquery = whole, keptMs }: { bigquery?: (table: string) => Response; keptMs?: number } = {}) {
  const db = await testDatabase();
  open.push(db);
  const asked: { url: string; init: RequestInit; body: Record<string, unknown> & { query: string } }[] = [];
  let clock = NOW;
  running = await start({
    db,
    now: () => clock,
    ...(keptMs === undefined ? {} : { keptMs }),
    fetchFor(url, init = {}) {
      if (url.hostname === "metadata.google.internal") return json({ access_token: "a-machine-token" });
      if (url.hostname !== "bigquery.googleapis.com") return null;
      const body = JSON.parse(String(init.body)) as { query: string };
      asked.push({ url: url.href, init, body });
      const table = /\.answers\.(\w+)`/.exec(body.query)?.[1] ?? "";
      return bigquery(table);
    },
  });
  return { db, asked, later: (ms: number) => (clock = new Date(clock.getTime() + ms)) };
}

async function members() {
  const browser = (running as Running).browser();
  await browser.signIn(OWNER);
  return async () => {
    const response = await browser.get("/members.json");
    return { status: response.status, data: (await response.json()) as MembersData };
  };
}

/** An agent of the owner's, and its calls to `metric`. */
async function agent(db: Db) {
  const token = randomBytes(32).toString("base64url");
  const { rows } = await db.query<{ id: number }>("insert into console.agent_connections (github_id, github_login, label, client_id, client_name, created_at) values ($1, $2, 'Account A', 'frapp-console', 'Claude', $3) returning id", [OWNER.id, OWNER.login, NOW]);
  const hash = createHash("sha256").update(token).digest();
  await db.query("insert into console.agent_tokens (token_hash, family, connection_id, kind, created_at, expires_at) values ($1, $1, $2, 'access', $3, $4)", [hash, rows[0]?.id, NOW, new Date(NOW.getTime() + 86_400_000)]);
  const client = new Client({ name: "claude-test", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL((running as Running).origin + MCP_PATH), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
  clients.push(client);
  return async (args: Record<string, unknown>) => {
    const answer = (await client.callTool({ name: "metric", arguments: args })) as { content: { text: string }[]; isError?: boolean };
    return { isError: answer.isError === true, text: answer.content[0]?.text ?? "" };
  };
}

describe("the reads behind Members", () => {
  it("asks for four answers by name, billed to the console's project in the US, each with a limit, and once an hour", async () => {
    const { db, asked, later } = await console_({ keptMs: 60 * 60_000 });
    const read = await members();
    expect(await read()).toEqual({ status: 200, data: page("school-week") });
    expect(asked.map((one) => /^SELECT TO_JSON_STRING\(STRUCT\([a-z_, ]+\)\) FROM `cs-project-nyit2x59\.answers\.(\w+)`/.exec(one.body.query)?.[1]).sort()).toEqual(["chapter_names", "chapter_weeks", "chapters", "pulse"]);
    for (const { url, init, body } of asked) {
      expect([url, init.method, init.redirect]).toEqual(["https://bigquery.googleapis.com/bigquery/v2/projects/console-test/queries", "POST", "error"]);
      expect(new Headers(init.headers).get("Authorization")).toBe("Bearer a-machine-token");
      expect(body).toMatchObject({ useLegacySql: false, location: "US", maximumBytesBilled: "104857600" });
      // Every column it asks for is one that the answer's own file makes: BigQuery refuses the whole read for one that isn't.
      const [, columns = "", table = ""] = /STRUCT\(([^)]+)\).+answers\.(\w+)`/.exec(body.query) ?? [];
      const made = readFileSync(new URL(`../../../lake/answers/${table}.sql`, import.meta.url), "utf8").split(/^SELECT\b/m).at(-1) as string;
      expect(columns.split(", ").filter((column) => !new RegExp(`(^\\s*| AS )${column}(,|$)`, "m").test(made))).toEqual([]);
    }
    later(59 * 60_000);
    await read();
    // An agent is answered from the same read, and whichever of the two comes first after the hour reads every answer for both: no page mixes two counts.
    const metric = await agent(db);
    expect((await metric({ answer: "chapters" })).isError).toBe(false);
    expect(asked).toHaveLength(4);
    later(2 * 60_000);
    await metric({ answer: "chapter_weeks" });
    expect(asked).toHaveLength(8);
    await read();
    expect(asked).toHaveLength(8);
  });

  it("tells a lake that isn't set up from a read that failed, and never shows part of an answer", async () => {
    const line = async (bigquery: (table: string) => Response) => {
      await console_({ bigquery });
      const { status, data } = await (await members())();
      const logged = (running as Running).logs.find((one) => one.includes("lake_read_failed"));
      await running?.stop();
      running = undefined;
      return [status, data.line.symbol, data.line.title, data.sections, data.places, logged !== undefined];
    };
    const notSetUp = [200, "idle", "Member records aren't set up yet", [], null, true];
    const unread = [200, "bad", "The numbers couldn't be read", [], null, true];
    expect(await line(refusal(404, "notFound"))).toEqual(notSetUp);
    expect(await line(refusal(403, "accessDenied"))).toEqual(notSetUp);
    // A quota used up is a 403 too.
    expect(await line(refusal(403, "quotaExceeded"))).toEqual(unread);
    expect(await line(refusal(400, "bytesBilledLimitExceeded"))).toEqual(unread);
    expect(await line(() => json({ jobComplete: false }))).toEqual(unread);
    expect(await line(() => json({ jobComplete: true, rows: [], pageToken: "more" }))).toEqual(unread);
  });
});

describe("the agents' metric tool", () => {
  it("answers from its list, by chapter when asked, cut at the row bound, and never with a name", async () => {
    const many = Array.from({ length: 201 }, (_, index) => ({ chapter: `c${index}`, week: "2027-01-18", kind: "any", times: 1, people: 1, still_in: 1, most_by_one: 1 }));
    const { db, asked } = await console_({ bigquery: (table) => whole(table, table === "chapter_weeks" ? many : undefined) });
    const ask = await agent(db);
    const texts: string[] = [];
    const metric = async (args: Record<string, unknown>) => {
      const said = await ask(args);
      texts.push(said.text);
      return said;
    };
    expect(JSON.parse((await metric({ answer: "pulse" })).text)).toEqual({ answer: "pulse", rows: ANSWERS.pulse });
    expect(JSON.parse((await metric({ answer: "chapters", chapter: "b" })).text)).toEqual({ answer: "chapters", rows: ANSWERS.chapters.filter((one) => one.chapter === "b") });
    const weeks = JSON.parse((await metric({ answer: "chapter_weeks" })).text) as { rows: unknown[]; more?: boolean };
    expect([weeks.rows.length, weeks.more]).toEqual([200, true]);
    const before = asked.length;
    for (const args of [{ answer: "chapter_names" }, { answer: "select 1" }, { answer: "pulse", chapter: "a" }]) expect(await metric(args)).toMatchObject({ isError: true });
    expect(asked).toHaveLength(before);
    for (const { name } of ANSWERS.chapter_names) expect(texts.join()).not.toContain(name);
  });

  it("says why when nothing could be read, and leaves the reason in the log", async () => {
    const { db } = await console_({ bigquery: refusal(404, "notFound") });
    expect(await (await agent(db))({ answer: "chapters" })).toMatchObject({ isError: true, text: expect.stringContaining("don't exist yet") });
    expect((running as Running).logs.filter((one) => one.includes("lake_read_failed"))).toEqual([expect.stringContaining("notFound")]);
  });

  it("says to ask again when BigQuery is slow, and has the answer by then", async () => {
    let land = () => {};
    const slow = new Promise<void>((resolve) => (land = resolve));
    const { db, asked } = await console_({ keptMs: 60 * 60_000, bigquery: (table) => slow.then(() => whole(table)) as unknown as Response });
    const metric = await agent(db);
    expect(await metric({ answer: "pulse" })).toEqual({ isError: true, text: expect.stringContaining("BigQuery is slow. Ask again in 10 seconds.") });
    land();
    expect((await metric({ answer: "pulse" })).isError).toBe(false);
    expect(asked).toHaveLength(4);
  }, 15_000);
});
