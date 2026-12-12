/**
 * The Stitch track on the Work page (#7758; Paul, 2026-12-11: Stitch pull requests are reviewed by lane, from the
 * console). Every open pull request Google's Stitch opened is a row of its own section, with its lane (stitch-lanes.ts)
 * and where its review stands, and one button:
 *
 * - **Review** on a Fast or Core pull request starts a review start (starts.ts START_STEPS.review): a session that runs
 *   `/diff-review` at the lane's depth, files the work's issue for Core, and posts its findings as one comment Stitch
 *   reads. The press is the yes, as a fix's is: no plan and no card. Once Stitch pushes a new head, the button is back
 *   as Review again.
 * - **Turn into issue** on a Hold pull request files an issue from its description for the team's own agents and
 *   comments a pointer on the pull request. Closing it stays a person's press on GitHub.
 *
 * The console never approves, queues, merges or closes a Stitch pull request.
 */

import type { Asker, Acts } from "./github-act.js";
import type { Db } from "./db.js";
import { pullNow } from "./facts.js";
import { githubUrl } from "./github.js";
import { NotStarted, type Placed, type QueueAsk } from "./starts.js";
import { LANE_NEEDS, LANE_WORD, STITCH_LOGIN, type Lane } from "./stitch-lanes.js";
import { stitchPulls, type StitchPull, type Verdict } from "./stitch-record.js";
import { item, type PullRow } from "./work.js";
import type { QueueRow, RunningStart } from "./queue.js";
import type { StopState, WorkButton, WorkRow, WorkSymbol } from "../web/routes.js";

export { STITCH_LOGIN };

/** The newest review of a Stitch pull request (stitch_reviews), whatever came of it. */
export interface StitchReview {
  pull: number;
  start: number | null;
  headSha: string | null;
  lane: Lane;
  /** clean or changes once its session said; `issue` for a Hold turned into one; null while it runs, or when it never said. */
  verdict: Verdict | "issue" | null;
  issue: number | null;
  by: string;
  at: Date;
}

/** The newest review row of each of these pull requests, and the newest Turn into issue of each (it outlives a review). */
export async function stitchReviews(db: Db, pulls: readonly number[]): Promise<Map<number, { review: StitchReview | null; issue: number | null }>> {
  const out = new Map<number, { review: StitchReview | null; issue: number | null }>();
  if (!pulls.length) return out;
  const { rows } = await db.query<{ pull: number; start_id: string | number | null; head_sha: string | null; lane: Lane; verdict: StitchReview["verdict"]; issue: number | null; by_login: string; created_at: Date | string }>(
    "select distinct on (pull, verdict = 'issue') pull, start_id, head_sha, lane, verdict, issue, by_login, created_at from console.stitch_reviews " +
      "where pull = any($1::int[]) order by pull, verdict = 'issue', created_at desc, id desc",
    [[...pulls]],
  );
  for (const row of rows) {
    const one = out.get(row.pull) ?? { review: null, issue: null };
    if (row.verdict === "issue") one.issue = row.issue;
    else
      one.review = {
        pull: row.pull,
        start: row.start_id === null ? null : Number(row.start_id),
        headSha: row.head_sha,
        lane: row.lane,
        verdict: row.verdict,
        issue: row.issue,
        by: row.by_login,
        at: new Date(row.created_at),
      };
    out.set(row.pull, one);
  }
  return out;
}

/** What the Work page reads for its Stitch track: the Stitch rows, and the reviews, of the open Stitch pull requests. */
export async function stitchInput(db: Db, pulls: readonly PullRow[]): Promise<StitchInput> {
  const numbers = pulls.filter((pull) => pull.author === STITCH_LOGIN).map((pull) => pull.number);
  const [held, reviews] = await Promise.all([stitchPulls(db, numbers), stitchReviews(db, numbers)]);
  return { held, reviews };
}

export interface StitchInput {
  held: ReadonlyMap<number, StitchPull>;
  reviews: ReadonlyMap<number, { review: StitchReview | null; issue: number | null }>;
}

/**
 * Why no review starts on this pull request, as a sentence, or null when one may: it is an open Stitch pull request
 * whose files the console has read, and its lane is not Hold. Read at the press and again when its row reaches the top
 * of the line (queue.ts `noLonger`).
 */
export async function reviewRefusal(db: Db, number: number): Promise<string | null> {
  const found = await item(db, number);
  if (!found?.isPull) return `#${number} is not a pull request the console holds.`;
  if (found.state === "merged" || found.state === "closed") return `#${number} is ${found.state === "merged" ? "merged" : "closed"}.`;
  const { rows } = await db.query<{ author_login: string | null }>("select author_login from console.github_items where number = $1", [number]);
  if (rows[0]?.author_login !== STITCH_LOGIN) return `#${number} was not opened by Stitch: the Review press is only for Stitch's pull requests.`;
  const held = (await stitchPulls(db, [number])).get(number);
  if (!held) return `The console has not read #${number}'s files yet, so its lane is not known. It reads them within a few minutes.`;
  if (held.lane === "hold") return `#${number} is in the Hold lane (${held.groups.join(", ")}): it is never merged from Stitch. Turn it into an issue instead.`;
  return null;
}

/**
 * Review on a Stitch pull request: whether each account's login may write is read again first (`refresh`, at most once
 * a day per login), then the start joins the line at its front. A review already in line or running is handed back
 * (`already`), never a second one.
 */
export async function startReview(
  db: Db,
  queue: { add: (ask: QueueAsk) => Promise<Placed> },
  number: number,
  by: { githubId: number; login: string },
  refresh: () => Promise<unknown>,
): Promise<Placed> {
  const refusal = await reviewRefusal(db, number);
  if (refusal) throw new NotStarted(refusal);
  await refresh().catch(() => undefined);
  return queue.add({ kind: "review", issue: number, account: null, by });
}

/** What a Hold pull request's issue is called: never its own title, which on a public repository can name a weakness production still has (#7746). */
export const holdTitle = (number: number, groups: readonly string[]) => `Stitch suggestion from #${number}: ${groups.length ? groups.join(", ") : "held paths"}`;

/** The most of a Stitch pull request's description an issue quotes. */
const QUOTED_MOST = 20_000;

/** The issue's body: where it came from, why it was held, and the pull request's description, quoted. */
export function holdBody(number: number, held: Pick<StitchPull, "groups" | "deciding">, description: string, presser: string): string {
  const trimmed = description.trim().slice(0, QUOTED_MOST);
  const quoted = trimmed ? trimmed.split("\n").map((line) => `> ${line}`).join("\n") : "> (none)";
  return [
    `Source: Stitch suggestion, pull request #${number} (${githubUrl(number, true)}); turned into an issue by ${presser} from the Frapp console's Stitch track.`,
    "",
    `Held because it touches ${held.groups.join(", ")}, which Stitch's pull requests never merge (docs/ci-cd/stitch-review.md). Build it on a branch of our own; the pull request stays open until a person closes it.`,
    "",
    "Paths that decided it:",
    ...held.deciding.slice(0, 20).map((path) => `- \`${path}\``),
    "",
    "## Stitch's description",
    "",
    quoted,
  ].join("\n");
}

/**
 * Turn into issue on a Hold pull request: files the issue to triage, comments a pointer on the pull request, and
 * records it. A second press hands back the issue already filed. Closing the pull request stays a person's press.
 */
export async function turnIntoIssue(db: Db, acts: Pick<Acts, "createIssue" | "comment">, number: number, asker: Asker, now: Date): Promise<{ issue: number; already: boolean }> {
  const found = await item(db, number);
  if (!found?.isPull || found.state !== "open") throw new NotStarted(`#${number} is not an open pull request the console holds.`);
  const { rows } = await db.query<{ author_login: string | null; body: string | null }>("select author_login, body from console.github_items where number = $1", [number]);
  if (rows[0]?.author_login !== STITCH_LOGIN) throw new NotStarted(`#${number} was not opened by Stitch.`);
  const held = (await stitchPulls(db, [number])).get(number);
  if (!held) throw new NotStarted(`The console has not read #${number}'s files yet, so its lane is not known.`);
  if (held.lane !== "hold") throw new NotStarted(`#${number} is in the ${LANE_WORD[held.lane]} lane: it is reviewed, not turned into an issue.`);
  const before = (await stitchReviews(db, [number])).get(number)?.issue ?? null;
  if (before !== null) return { issue: before, already: true };
  const filed = await acts.createIssue(asker, { title: holdTitle(number, held.groups), text: holdBody(number, held, rows[0]?.body ?? "", asker.name), priority: null, triage: true, area: null, kind: null, epic: null });
  await db.query("insert into console.stitch_reviews (pull, lane, verdict, issue, by_login, created_at) values ($1, 'hold', 'issue', $2, $3, $4)", [number, filed.number, asker.login, now]);
  await acts.comment(asker, number, `This touches paths that are never merged from Stitch (${held.groups.join(", ")}), so it was turned into #${filed.number} for the team's own agents. Closing this pull request is left to a person.`);
  return { issue: filed.number, already: filed.already };
}

// ── The track ────────────────────────────────────────────────────────────────

/** The stops of a Fast or Core track, and of a Hold one. */
export const REVIEW_STOPS = ["Lane", "Review", "Stitch", "Checks", "Merged"] as const;
export const HOLD_STOPS = ["Lane", "Issue", "Closed"] as const;

const STOP_WORD: Record<StopState, string> = { done: "done", now: "now", yours: "waits on you", broken: "broken", ahead: "ahead" };

/** Where a review stands, in a few words: the row's word. */
export type ReviewState = "none" | "waiting" | "running" | "clean" | "changes" | "unsaid" | "pushed";

const REVIEW_WORD: Record<ReviewState, string> = {
  none: "Not reviewed",
  waiting: "Review in line",
  running: "Reviewing",
  clean: "Reviewed: clean",
  changes: "Changes asked · waiting on Stitch",
  unsaid: "Review ended without a verdict",
  pushed: "Stitch pushed since the review",
};

/** Where the review of one Stitch pull request stands, from its newest review and whether a review start is in line or running on it. */
export function reviewState(review: StitchReview | null, head: string | null, inLine: boolean, running: boolean): ReviewState {
  if (running) return "running";
  if (inLine) return "waiting";
  if (!review) return "none";
  if (head && review.headSha && review.headSha !== head) return "pushed";
  if (review.verdict === "clean") return "clean";
  if (review.verdict === "changes") return "changes";
  return "unsaid";
}

const symbolOf = (pull: PullRow): WorkSymbol => {
  if (pull.state === "draft") return "pr_draft";
  const now = pullNow(pull).state;
  return now === "needs_fix" ? "pr_bad" : now === "merge_queue" ? "pr_queue" : "pr_open";
};

/** The Checks stop: broken when a check failed, now while they run, done once they passed, ahead before any. */
const checksStop = (pull: PullRow): StopState => {
  const checks = pull.facts?.checks;
  if (!checks || checks.total === 0) return "ahead";
  if (checks.failed > 0) return "broken";
  if (checks.running > 0) return "now";
  return "done";
};

/** One Stitch pull request's row: its lane chip, its track, and its one button. */
export function stitchRow(pull: PullRow, held: StitchPull | null, said: { review: StitchReview | null; issue: number | null } | undefined, work: { line: readonly QueueRow[]; running: readonly RunningStart[] }, owner: boolean, now: Date): WorkRow {
  const lane: Lane = held?.lane ?? "core";
  const inLine = work.line.some((row) => row.kind === "review" && row.issue === pull.number);
  const running = work.running.some((start) => start.kind === "review" && start.issue === pull.number);
  const review = said?.review ?? null;
  const stops: { name: string; state: StopState }[] = [{ name: "Lane", state: held ? "done" : "now" }];
  let button: WorkButton = null;
  let word: string;
  if (lane === "hold") {
    const issue = said?.issue ?? null;
    stops.push({ name: "Issue", state: issue !== null ? "done" : "yours" }, { name: "Closed", state: issue !== null ? "yours" : "ahead" });
    word = issue !== null ? `Turned into #${issue} · close it on GitHub` : "Held · turn it into an issue";
    if (issue === null && held) button = { kind: "stitch_issue", pull: pull.number };
  } else {
    const state = reviewState(review, held?.headSha ?? null, inLine, running);
    const reviewStop: StopState = state === "running" || state === "waiting" ? "now" : state === "clean" ? "done" : state === "changes" ? "broken" : "yours";
    const stitchStop: StopState = state === "changes" ? "now" : state === "pushed" || state === "clean" ? "done" : "ahead";
    const checks = checksStop(pull);
    const ready = pullNow(pull).state === "ready_to_merge";
    stops.push({ name: "Review", state: reviewStop }, { name: "Stitch", state: stitchStop }, { name: "Checks", state: checks }, { name: "Merged", state: state === "clean" && ready && owner ? "yours" : "ahead" });
    word = REVIEW_WORD[state];
    if (held && (state === "none" || state === "pushed" || state === "unsaid")) button = { kind: "stitch_review", pull: pull.number, again: state !== "none" };
    else if (state === "clean" && ready && owner) button = { kind: "merge", href: githubUrl(pull.number, true) };
  }
  const who = review ? ` · reviewed for ${review.by} ${agoShort(review.at, now)}` : "";
  const deciding = held?.deciding.length ? held.deciding.slice(0, 3).join(", ") + (held.deciding.length > 3 ? ` and ${held.deciding.length - 3} more` : "") : "files not read yet";
  return {
    key: `stitch-${pull.number}`,
    number: pull.number,
    title: pull.title,
    href: `/pulls/${pull.number}`,
    symbol: symbolOf(pull),
    mark: null,
    word,
    detail: `Stitch · ${LANE_WORD[lane]} lane: ${deciding}${who}`,
    track: stops as WorkRow["track"],
    trackWords: stops.map((stop) => `${stop.name} ${STOP_WORD[stop.state]}`).join(", "),
    button,
    chip: null,
    place: null,
    row: work.line.find((row) => row.kind === "review" && row.issue === pull.number)?.id ?? null,
    start: work.running.find((start) => start.kind === "review" && start.issue === pull.number)?.start ?? null,
    pull: { number: pull.number, href: `/pulls/${pull.number}`, githubHref: githubUrl(pull.number, true) },
    agentHref: null,
    menu: { move: false, startNow: false, confirm: null, remove: false, release: false },
    parent: null,
    chips: [],
    run: null,
    go: null,
    lane: { word: LANE_WORD[lane], title: `${LANE_NEEDS[lane]}${held?.deciding.length ? ` Decided by: ${held.deciding.slice(0, 10).join(", ")}` : ""}` },
  };
}

/** "3h ago", "2d ago": the detail line's short age. */
function agoShort(at: Date, now: Date): string {
  const minutes = Math.max(0, Math.round((now.getTime() - at.getTime()) / 60_000));
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `${hours}h ago` : `${Math.round(hours / 24)}d ago`;
}

/** The Stitch section's rows, newest pull request first. */
export function stitchRows(pulls: readonly PullRow[], input: StitchInput, work: { line: readonly QueueRow[]; running: readonly RunningStart[] }, owner: boolean, now: Date): WorkRow[] {
  return pulls
    .filter((pull) => pull.author === STITCH_LOGIN)
    .sort((a, b) => b.number - a.number)
    .map((pull) => stitchRow(pull, input.held.get(pull.number) ?? null, input.reviews.get(pull.number), work, owner, now));
}
