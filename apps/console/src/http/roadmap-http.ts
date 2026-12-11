/**
 * The Roadmap's routes (#7181): its JSON read for the React page
 * (web/pages/roadmap.tsx), Park on an idle epic, and Restart on a stuck claim.
 * The Stuck list is part of the Roadmap now, so the old Stuck page's address
 * lands there. Every state word, count and reason the page shows is written
 * here, so none is typed in the browser. Every route needs a signed-in person, and a write
 * checks the form's token first.
 */

import type { IncomingMessage, ServerResponse } from "node:http";

import type { ConsoleConfig } from "../config.js";
import type { Db } from "../db.js";
import { clock, dayIn } from "../day.js";
import { ACCOUNT_WORD, blockersRest, FIX_WORD, START_WORD } from "../facts.js";
import { NotAllowed, NotValid, refusalWords, type Acts, type Asker } from "../github-act.js";
import { holdJson } from "../hold-words.js";
import { personFor } from "../home.js";
import { quietFor, releaseWords } from "../issue-now.js";
import { dayLabel } from "../metrics.js";
import type { Queue } from "../queue.js";
import { goesOn, mayStopGo, revokeGo, type Go } from "../goes.js";
import { roadmap, type EpicCounts, type EpicSummary, type NextStep, type Roadmap } from "../roadmap.js";
import type { Session } from "../sessions.js";
import { outOfUsageNow, releaseOne, stalledNow, stuckNow, underEpic, type OutOfUsage, type StuckItem } from "../stalls.js";
import { placedWords } from "./work-data.js";
import { NotStarted, notStartable } from "../starts.js";
import { copyRead, hrefOf, issueBoard, item as readItem, parseFilter } from "../work.js";
import { epicIn, ROADMAP_TABS, stallReleasePath, stallRestartPath, WORK_PATH, workRowHref, ROADMAP_PATH, roadmapHref, epicsRead, type IssuesData, type Read, type RoadmapAnswer, type RoadmapData, type RoadmapEpic, type RoadmapNext, type RoadmapTab, type StuckPress, type StuckRowData } from "../../web/routes.js";
import { issuesData, type Filing } from "./issues-data.js";
import { NOTICES } from "./notice.js";
import { ago, count } from "./pages.js";
import { cardHref } from "./card-data.js";

export interface RoadmapHost {
  config: Pick<ConsoleConfig, "allowlist">;
  db: Db;
  queue: Pick<Queue, "add">;
  now(): Date;
  /** True when the saved Stuck list can be read (item-now.ts `stuckSettled`). */
  saved?: () => Promise<boolean>;
  json(response: ServerResponse, status: number, body: unknown): void;
  redirect(response: ServerResponse, location: string): void;
  requireCsrf(request: IncomingMessage, session: Session): Promise<URLSearchParams>;
  /** A JSON read kept until what it shows changes (server.ts `keptJson`). */
  keptJson(request: IncomingMessage, response: ServerResponse, read: Read, person: string, body: () => Promise<unknown>): Promise<void>;
  /** What the console does to GitHub, or null while it is not connected. */
  acts(): Acts | null;
  askerName(who: { githubId: number; login: string }): Promise<string>;
  /** Whether an issue can be filed from the console now, and why not (server.ts `writing`). */
  filing(): Promise<Filing>;
  log(line: string): void;
}

// ── Words ────────────────────────────────────────────────────────────────────

const TAB_WORD: Record<RoadmapTab, string> = { active: "Active", quiet: "Idle", finished: "Finished", issues: "All issues" };

/** The segments of an epic's bar, in the order they are drawn, with their word. */
const SEGMENTS: readonly { key: keyof Omit<EpicCounts, "total">; word: string }[] = [
  { key: "done", word: "done" },
  { key: "review", word: "in review" },
  { key: "building", word: "building" },
  { key: "ready", word: "ready" },
];

/** "12 of 30 done, 2 in review, 1 building, 5 ready": what the bar says, for a screen reader. */
const barWords = (counts: EpicCounts) =>
  counts.total === 0
    ? "Nothing under it yet"
    : `${count(counts.done)} of ${count(counts.total)} done` +
      SEGMENTS.slice(1)
        .filter((one) => counts[one.key] > 0)
        .map((one) => `, ${count(counts[one.key])} ${one.word}`)
        .join("");

const DAY_MS = 86_400_000;
const idleWords = (since: Date, now: Date) => {
  const days = Math.floor((now.getTime() - since.getTime()) / DAY_MS);
  return days <= 0 ? "Idle today" : `Idle ${count(days)} ${days === 1 ? "day" : "days"}`;
};

/** Where what is ready to merge is listed, and the words of the button that opens it: the tile's and every Next row's. */
const OPEN_PULLS = "Open Work";

const plural = (n: number, one: string, many: string) => `${count(n)} ${n === 1 ? one : many}`;

/** Who reads the Roadmap: whether they may answer a plan decides where its Review leads. */
type Reader = { githubId: number; owner: boolean };

/** The Next row: the one thing to do next on an epic, with its words. */
export function nextOf(next: NextStep, reader: Reader): RoadmapNext {
  switch (next.kind) {
    case "queue": {
      const one = next.pulls.length === 1 ? (next.pulls[0] as number) : null;
      return one !== null
        ? { kind: "ready", words: `#${one} is ready to merge`, pull: one, href: WORK_PATH, button: OPEN_PULLS }
        : { kind: "ready", words: `${count(next.pulls.length)} pull requests are ready to merge`, pull: null, href: WORK_PATH, button: OPEN_PULLS };
    }
    case "review":
      // A reader who may not answer the plan finds no card on Work: they are sent where it is drawn for them (#7385).
      return { kind: "review", issue: next.issue, href: hrefOf({ isPull: false, number: next.issue }), cardHref: cardHref({ id: next.card, issue: next.issue, onIssueRow: true, byGithubId: next.by }, reader) };
    case "fix":
      return { kind: "fix", why: next.why, href: hrefOf({ isPull: true, number: next.pull }) };
    case "start":
      return { kind: "start", issue: next.issue, title: next.title, why: next.why, href: hrefOf({ isPull: false, number: next.issue }) };
    case "blocked": {
      const first = next.blockedBy[0] ?? next.issue;
      return {
        kind: "blocked",
        issue: next.issue,
        title: next.title,
        href: hrefOf({ isPull: false, number: next.issue }),
        chip: {
          lead: "Blocked by",
          first: { number: first, href: hrefOf({ isPull: false, number: first }) },
          rest: blockersRest(next.blockedBy),
          all: `Blocked by ${next.blockedBy.map((number) => `#${number}`).join(", ")}`,
        },
      };
    }
    case "none":
      return { kind: "none", words: "Nothing ready to start" };
  }
}

/** "Go by pdcarlson, Dec 10": an epic's go (#7017), in the owner's day. */
export const goWords = (go: Pick<Go, "byLogin" | "givenAt">) => `Go by ${go.byLogin}, ${dayLabel(dayIn(go.givenAt))}`;

function epicOf(epic: EpicSummary, reader: Reader, now: Date, goes: ReadonlyMap<number, Go> = new Map()): RoadmapEpic {
  const go = goes.get(epic.number);
  const names = [...new Set(epic.agents)];
  return {
    number: epic.number,
    title: epic.title,
    href: hrefOf({ isPull: false, number: epic.number }),
    bar: { segments: SEGMENTS.map((one) => ({ key: one.key, count: epic.counts[one.key] })), total: epic.counts.total, words: barWords(epic.counts) },
    done: `${count(epic.counts.done)}/${count(epic.counts.total)}`,
    finished: epic.finished.map((day) => ({ label: dayLabel(day.day), value: day.value })),
    week: epic.thisWeek > 0 ? `▲ ${count(epic.thisWeek)} this week` : "None this week",
    agents: epic.agents.length ? { count: epic.agents.length, label: plural(epic.agents.length, "agent", "agents"), names, words: `${plural(epic.agents.length, "agent", "agents")} on it: ${names.join(", ")}` } : null,
    pulls: epic.pulls > 0 ? plural(epic.pulls, "pull request", "pull requests") : null,
    stuck: epic.stuck > 0 ? { count: epic.stuck, words: `${count(epic.stuck)} ${START_WORD.stuck.toLowerCase()}` } : null,
    idle: idleWords(epic.lastMovedAt, now),
    next: nextOf(epic.next, reader),
    // Revoke shows for the go's giver and the owner (#7017).
    go: go ? { words: goWords(go), revoke: mayStopGo(go, reader) } : null,
  };
}

/** The words a session last checked in with, for a stuck claim whose agent left no note. */
const STATE_SAID: Record<string, string> = {
  starting: "Last said it was starting",
  working: "Last said it was working",
  blocked: "Last said it was blocked",
  waiting_for_review: "Last said it was waiting for review",
  done: "Last said it was done",
  limit_hit: "Last said its account reached a usage limit",
};

const giveBackOf = (number: number): StuckPress => ({ fix: "give_back", words: FIX_WORD.give_back, path: stallReleasePath(number) });

/**
 * The press that unsticks a row: a fix on its pull request, a fresh plan, or giving the claim back. A claim with a
 * pull request of its own still open is never restarted: a fresh plan beside open work would compete with it, so it is
 * given back for whoever picks it up to carry on from that pull request.
 */
function pressOf(item: StuckItem): StuckPress {
  const pull = item.kind === "pull" ? item.number : item.fixPull;
  if ((item.fix === "fix_conflicts" || item.fix === "fix_checks") && pull !== null) return { fix: item.fix, words: FIX_WORD[item.fix], path: `/pulls/${pull}/fix` };
  if (item.fix === "restart" && item.kind === "claim" && item.fixPull === null) return { fix: "restart", words: FIX_WORD.restart, path: stallRestartPath(item.number) };
  return giveBackOf(item.number);
}

/** One stuck row, as the Stuck list draws it. */
export function stuckRowOf(item: StuckItem, now: Date): StuckRowData {
  const press = pressOf(item);
  if (item.kind === "pull") {
    return {
      key: `pull-${item.number}`,
      number: item.number,
      title: item.title,
      href: hrefOf({ isPull: true, number: item.number }),
      symbol: "bad",
      word: START_WORD.stuck,
      detail: `Pull request #${item.number} · ${item.why} · No activity for ${quietFor(item.changedAt, now)}`,
      lines: [],
      left: null,
      press,
      giveBack: null,
    };
  }
  const said = item.said ? `“${item.said}”` : (STATE_SAID[item.state ?? ""] ?? "");
  return {
    key: `stall-${item.number}`,
    number: item.number,
    title: item.title ?? `Issue #${item.number}`,
    href: hrefOf({ isPull: false, number: item.number }),
    symbol: "wt",
    word: START_WORD.stuck,
    detail: `#${item.number}${item.lastBy ? ` · ${item.lastBy}` : ""} · No activity for ${quietFor(item.lastActivityAt, now)}`,
    lines: [...(said ? [said] : []), releaseWords(item, now)],
    left: item.pull !== null ? { words: `Pull request #${item.pull}`, href: hrefOf({ isPull: true, number: item.pull }) } : item.branch ? { words: item.branch, href: null } : null,
    press,
    giveBack: press.fix === "give_back" ? null : giveBackOf(item.number),
  };
}

const usageOf = (one: OutOfUsage) => ({
  number: one.number,
  title: one.title,
  href: hrefOf({ isPull: false, number: one.number }),
  detail: `#${one.number} · ${one.account} · ${ACCOUNT_WORD.out_of_usage} until ${clock(one.until)}${one.pull !== null ? ` · Pull request #${one.pull}` : ""}`,
});

/** The Roadmap's answer, from what the console holds: the map of epics, everything stuck, and what waits on usage. */
export function roadmapData(
  map: Roadmap,
  read: { copied: boolean },
  stuck: { rows: readonly StuckItem[]; usage: readonly OutOfUsage[]; epic: { number: number; title: string | null } | null },
  reader: Reader,
  now: Date,
  goes: ReadonlyMap<number, Go> = new Map(),
): RoadmapData {
  const owner = reader.owner;
  const t = map.tiles;
  const total: Record<RoadmapTab, number | null> = { active: map.activeTotal, quiet: map.quietTotal, finished: map.finishedTotal, issues: null };
  return {
    copied: read.copied,
    notCopied: "Nothing has been copied from GitHub yet. Health says why.",
    owner,
    tabs: ROADMAP_TABS.map((tab) => ({ tab, word: TAB_WORD[tab], count: total[tab] })),
    legend: SEGMENTS.map((one) => ({ key: one.key, word: one.word })),
    tiles: {
      moving: { value: t.moving, word: "Epics moving", trend: t.movingDays.map((day) => ({ label: dayLabel(day.day), value: day.value })) },
      agents: { value: t.agents.length, word: "Agents on them", names: [...new Set(t.agents)] },
      ready: { value: t.ready.length, word: "Ready to merge", href: WORK_PATH, button: OPEN_PULLS },
      // "See", not "Fix": the list says each row's own fix.
      stuck: { value: t.stuck, word: START_WORD.stuck, button: "See what is stuck" },
    },
    active: map.active.map((epic) => epicOf(epic, reader, now, goes)),
    activeTotal: map.activeTotal,
    quiet: map.quiet.map((epic) => epicOf(epic, reader, now, goes)),
    quietTotal: map.quietTotal,
    finished: map.finished.map((epic) => ({ number: epic.number, title: epic.title, href: hrefOf({ isPull: false, number: epic.number }), closed: epic.closedAt ? ago(epic.closedAt, now) : null })),
    finishedTotal: map.finishedTotal,
    words: {
      quietNote: "Nothing moved in a week",
      noActive: "No epic moved this week.",
      noQuiet: "No epic is idle.",
      noFinished: "No epic is finished yet.",
      finishedNewest: map.finishedTotal > map.finished.length ? `The newest ${count(map.finished.length)}` : null,
      finishedWord: "Finished",
      idleWord: TAB_WORD.quiet,
    },
    stuck: {
      title: START_WORD.stuck,
      epic: stuck.epic ? { ...stuck.epic, href: hrefOf({ isPull: false, number: stuck.epic.number }) } : null,
      rows: stuck.rows.map((item) => stuckRowOf(item, now)),
      empty: stuck.epic ? "Nothing under it is stuck." : "Nothing is stuck.",
      usageWord: ACCOUNT_WORD.out_of_usage,
      usage: stuck.usage.map(usageOf),
    },
  };
}

// ── Routes ───────────────────────────────────────────────────────────────────

/** What a `/roadmap.json` address asks for: every epic or the first of each tab, the Stuck list, and the epic it is cut to. */
interface RoadmapAsk {
  all: boolean;
  stuck: boolean;
  epic: number | null;
}

const askOf = (query: URLSearchParams): RoadmapAsk => {
  const stuck = query.get("stuck") === "1";
  return { all: query.get("all") === "1", stuck, epic: stuck ? epicIn(query.get("epic")) : null };
};

const PARKING = /^\/roadmap\/(\d{1,9})\/park$/;
/** Hold and Release on an issue (#7035): the actions the issue's React page (#7400) presses. */
const HOLDING = /^\/issues\/(\d{1,9})\/(hold|release)$/;
const REVOKING = /^\/roadmap\/(\d{1,9})\/revoke-go$/;
/** Restart's address, and the one it had under the Inbox (#7600), which a page drawn before still posts to. */
const RESTARTING = /^\/(?:inbox\/)?stalls\/(\d{1,9})\/restart$/;
/** The old Stuck page's address under the Inbox's, and the same under the stalls' own prefix (#7600): either lands on the Roadmap's Stuck list. */
const OLD_STUCK_PATHS = new Set(["/inbox/stalls", "/stalls"]);

export function createRoadmapRoutes(host: RoadmapHost) {
  const { config, db, now, json } = host;

  /**
   * `GET /roadmap.json`: the map, and while the Stuck list is open (`stuck=1`) its rows, cut to an epic when asked, and
   * the claims that wait on usage. With the list closed the tile and chips count what is stuck from the saved rows
   * (roadmap.ts), and the list's own read, the costly one, is not made.
   */
  const readRoadmap = async ({ all, stuck, epic }: RoadmapAsk, reader: Reader): Promise<RoadmapData> => {
    const moment = now();
    const [map, read, under, named] = await Promise.all([
      roadmap(db, moment, { all, ...(host.saved ? { saved: host.saved } : {}) }),
      copyRead(db),
      epic === null ? null : underEpic(db, epic),
      epic === null ? null : db.query<{ title: string }>("select title from console.github_items where number = $1 and not is_pull", [epic]),
    ]);
    const [rows, usage, goes] = await Promise.all([
      stuck ? stuckNow(db, moment, under) : [],
      stuck ? outOfUsageNow(db, moment, under) : [],
      goesOn(db, [...map.active, ...map.quiet].map((one) => one.number)),
    ]);
    return roadmapData(map, read, { rows, usage, epic: epic === null ? null : { number: epic, title: named?.rows[0]?.title ?? null } }, reader, moment, goes);
  };

  const asker = async (session: Session): Promise<Asker> => ({ githubId: session.githubId, login: session.login, name: await host.askerName(session) });

  /**
   * Hold or release an issue (#7035), the owner only: the Roadmap's Park on an idle epic (#7068), which asks for no
   * reason, and Hold and Release on an issue, where a hold needs one line of reason, sent as `reason`. Release starts
   * nothing. Answers a notice, and for Hold and Release the hold as the issue's read now says it; or a problem.
   */
  const holdPress = async (response: ServerResponse, session: Session, number: number, press: "park" | "hold" | "release", reason: string | null) => {
    if (!personFor(config, session).owner) return json(response, 403, { problem: press === "park" ? "Only the owner parks an epic." : "Only the owner holds or releases an issue." });
    if (press === "hold" && !reason?.trim()) return json(response, 422, { problem: "Say why it is held, in one line." });
    const acts = host.acts();
    if (!acts) return json(response, 403, { problem: "The console is not connected to GitHub, so nothing can be changed from here." });
    const found = await readItem(db, number);
    if (!found || found.isPull) return json(response, 404, { problem: press === "park" ? "There is no such epic." : `#${number} is not an issue the console knows.` });
    let changed: boolean;
    try {
      const who = await asker(session);
      changed = press === "release" ? await acts.unpark(who, number, true) : await acts.park(who, number, true, press === "hold" ? reason : null);
    } catch (error) {
      if (error instanceof NotValid || error instanceof NotAllowed) return json(response, 422, { problem: error.message });
      host.log(JSON.stringify({ event: "write_failed", what: press === "release" ? "released" : "held", number, reason: (error as Error).message }));
      return json(response, 502, { problem: refusalWords(error) });
    }
    const words = press === "park" ? NOTICES.parked : press === "hold" ? NOTICES.held : NOTICES.hold_released;
    const notice = (changed ? words.done : words.again).replace("#N", `#${number}`);
    if (press === "park") return json(response, 200, { notice } satisfies RoadmapAnswer);
    return json(response, 200, { notice, hold: holdJson((await readItem(db, number))?.hold) });
  };

  /**
   * Restart on a stuck claim (#7181): the claim is given back, and a fresh plan joins the line in the same press, which
   * says where it went, on the Roadmap (#7420). Refused, before anything is given back, when the issue cannot start a plan (starts.ts
   * `notStartable`): a blocked issue's stuck row offers Give back instead.
   */
  const restart = async (response: ServerResponse, session: Session, number: number) => {
    const found = await readItem(db, number);
    if (!found || found.isPull) return json(response, 404, { problem: `#${number} is not an issue the console knows.` } satisfies RoadmapAnswer);
    const refusal = notStartable(found, "plan");
    if (refusal) return json(response, 409, { problem: refusal } satisfies RoadmapAnswer);
    const acts = host.acts();
    if (!acts) return json(response, 403, { problem: "The console is not connected to GitHub, so nothing can be restarted from here." } satisfies RoadmapAnswer);
    let released: boolean;
    try {
      released = await releaseOne(db, acts, await asker(session), number, now());
    } catch (error) {
      if (error instanceof NotAllowed || error instanceof NotValid) return json(response, 409, { problem: error.message } satisfies RoadmapAnswer);
      return json(response, 502, { problem: refusalWords(error) } satisfies RoadmapAnswer);
    }
    if (!released) {
      const held = (await outOfUsageNow(db, now())).find((one) => one.number === number);
      const problem = held
        ? `#${number} was not restarted: ${held.account} is out of usage until ${clock(held.until)}, and its claim goes on from there.`
        : `#${number} is no longer stuck, so it was not restarted.`;
      return json(response, 409, { problem } satisfies RoadmapAnswer);
    }
    try {
      const placed = await host.queue.add({ kind: "plan", issue: number, account: null, by: { githubId: session.githubId, login: session.login }, plan: null });
      // Said here, on the Roadmap, where the press was made (#7420): nothing moves the person to another page.
      return json(response, 200, { notice: placedWords(number, placed), href: workRowHref(placed.row) } satisfies RoadmapAnswer);
    } catch (error) {
      if (!(error instanceof NotStarted)) throw error;
      // The claim was given back, which is announced only for an answer under 400: so this one is 200, and says the rest.
      return json(response, 200, { notice: `#${number} was given back, but its new plan did not start: ${error.message}` } satisfies RoadmapAnswer);
    }
  };

  return {
    async signedIn(request: IncomingMessage, response: ServerResponse, url: URL, session: Session): Promise<boolean> {
      const path = url.pathname;
      const posting = request.method === "POST";
      if (path === `${ROADMAP_PATH}.json` && !posting) {
        const reader = personFor(config, session);
        // The address read once, so the answer and the key it is kept under can never name two different views.
        const ask = askOf(url.searchParams);
        const page = new URLSearchParams();
        if (ask.all) page.set("all", "1");
        if (ask.stuck) page.set("show", "stuck");
        if (ask.epic !== null) page.set("epic", String(ask.epic));
        // Park shows for the owner only, a plan's Review leads where this reader finds its card (#7385), and Revoke on a go
        // shows for its giver and the owner (#7017): kept per person.
        await host.keptJson(request, response, epicsRead(page), `${reader.githubId}:${reader.owner}`, () => readRoadmap(ask, reader));
        return true;
      }
      // All issues (#7181): the board for the address's filter. Read afresh each time, as Issues' page was: whether New
      // issue can be pressed follows what GitHub grants the App, which no live area announces, so a kept answer could go stale.
      if (path === `${ROADMAP_PATH}/issues.json` && !posting) {
        const filter = parseFilter(url.searchParams);
        const [board, filing, stalled] = await Promise.all([issueBoard(db, filter), host.filing(), stalledNow(db)]);
        json(response, 200, issuesData(board, filter, now(), filing, new Set(stalled.map((stall) => stall.number))) satisfies IssuesData);
        return true;
      }
      // The Stuck page is a list on the Roadmap now: an old link, or the sidebar's, lands on it.
      if (OLD_STUCK_PATHS.has(path) && !posting) {
        host.redirect(response, roadmapHref({ stuck: true, epic: epicIn(url.searchParams.get("epic")) }));
        return true;
      }
      const parking = posting ? PARKING.exec(path) : null;
      if (parking) {
        await host.requireCsrf(request, session);
        await holdPress(response, session, Number(parking[1]), "park", null);
        return true;
      }
      const holding = posting ? HOLDING.exec(path) : null;
      if (holding) {
        const form = await host.requireCsrf(request, session);
        await holdPress(response, session, Number(holding[1]), holding[2] === "hold" ? "hold" : "release", form.get("reason"));
        return true;
      }
      const revoking = posting ? REVOKING.exec(path) : null;
      if (revoking) {
        await host.requireCsrf(request, session);
        const number = Number(revoking[1]);
        const said = await revokeGo(db, number, { githubId: session.githubId, login: session.login, owner: personFor(config, session).owner }, now());
        if (said === "revoked") json(response, 200, { notice: `Revoked the go on #${number}: its steps' plans get cards again. Nothing already started was stopped.` } satisfies RoadmapAnswer);
        else if (said === "not_allowed") json(response, 403, { problem: "Only whoever gave the go, or the owner, revokes it." } satisfies RoadmapAnswer);
        else json(response, 409, { problem: `#${number} has no go to revoke.` } satisfies RoadmapAnswer);
        return true;
      }
      const restarting = posting ? RESTARTING.exec(path) : null;
      if (restarting) {
        await host.requireCsrf(request, session);
        await restart(response, session, Number(restarting[1]));
        return true;
      }
      return false;
    },
  };
}
