/**
 * The Roadmap (#7068): Active, Idle and Finished epics as tabs; four tiles
 * across the active ones; then a card for each active epic with its progress
 * as one segmented bar, its finished issues a day as a small bar chart, who
 * is on it, and the one thing to do next on it as a button. Idle epics are
 * compact rows with the same Next button and, for the owner, Park.
 *
 * Stuck means one thing (facts.ts `stuckOf`): an agent with no activity for
 * the flag time, or a pull request with a conflict or failed checks and
 * nobody on it. The tile counts every one and each epic's chip those under
 * it (stalls.ts `stuckNow`), and both open the Stuck page (card-pages.ts
 * `stallsPage`), which lists the same rows.
 *
 * Drawn on the server as every page is (no script needed): each button is a
 * form or a link, so the press feedback and the one-send guard in script.ts
 * (#7022) apply to it as to any other.
 */

import { START_WORD } from "../facts.js";
import { githubUrl } from "../github.js";
import type { EpicCounts, EpicSummary, NextStep, Roadmap } from "../roadmap.js";
import type { Viewer } from "./pages.js";
import { CARDS_PATH } from "./card-pages.js";
import { barsInline, statTile } from "./charts.js";
import { ago, count, emptyRow, escapeHtml, face, post, shell, stallsHref, status } from "./pages.js";
import { findButton, notCopied, workHeader } from "./work-pages.js";
import { blockedChip } from "./start-pages.js";

export const ROADMAP_PATH = "/roadmap";

export const ROADMAP_TABS = ["active", "quiet", "finished"] as const;
export type RoadmapTab = (typeof ROADMAP_TABS)[number];
// "Idle" is an epic nothing moved under in a week; the tab keeps its address, `?tab=quiet`.
const TAB_WORD: Record<RoadmapTab, string> = { active: "Active", quiet: "Idle", finished: "Finished" };

/** Which tab, and whether every card or row was asked for. */
export interface RoadmapView {
  tab: RoadmapTab;
  all: boolean;
}

/** The view the address asks for. Anything else is the first tab, cut to its length. */
export function parseRoadmapView(query: URLSearchParams): RoadmapView {
  const tab = query.get("tab") ?? "";
  return { tab: (ROADMAP_TABS as readonly string[]).includes(tab) ? (tab as RoadmapTab) : "active", all: query.get("all") === "1" };
}

/** The view's own address: the one a press on it comes back to. */
export function roadmapHref(view: RoadmapView): string {
  const query = new URLSearchParams();
  if (view.tab !== "active") query.set("tab", view.tab);
  if (view.all && view.tab !== "finished") query.set("all", "1");
  const text = query.toString();
  return text ? `${ROADMAP_PATH}?${text}` : ROADMAP_PATH;
}

/**
 * Where a start pressed on the Roadmap may send the person back to: the
 * Roadmap's own views, written as `roadmapHref` writes them, and nothing
 * else, so a form cannot send anyone elsewhere.
 */
export const isRoadmapBack = (value: string) =>
  ROADMAP_TABS.some((tab) => [false, true].some((all) => roadmapHref({ tab, all }) === value));

// ── Parts ────────────────────────────────────────────────────────────────────

/** The segments of an epic's bar, in the order they are drawn, with their colour (charts.ts series) and word. */
const SEGMENTS: readonly { key: keyof Omit<EpicCounts, "total">; colour: string; word: string }[] = [
  { key: "done", colour: "kw", word: "done" },
  { key: "review", colour: "k2", word: "in review" },
  { key: "building", colour: "k1", word: "building" },
  { key: "ready", colour: "k3", word: "ready" },
];

/** The legend for every card's bar, said once in the section's heading. */
const legend = () => `<span class="lg rml">${SEGMENTS.map((one) => `<span><i class="${one.colour}"></i>${one.word}</span>`).join("")}</span>`;

/** "12 of 30 done, 2 in review, 1 building, 5 ready": what the bar says, for a screen reader. */
const barWords = (counts: EpicCounts) =>
  counts.total === 0
    ? "Nothing under it yet"
    : `${count(counts.done)} of ${count(counts.total)} done` +
      SEGMENTS.slice(1)
        .filter((one) => counts[one.key] > 0)
        .map((one) => `, ${count(counts[one.key])} ${one.word}`)
        .join("");

/** An epic's progress as one bar split by where its issues stand; what is in triage or parked is the empty rest. */
function segmentBar(counts: EpicCounts, thin = false): string {
  let at = 0;
  const rects = SEGMENTS.map((one) => {
    const share = counts.total > 0 ? (counts[one.key] / counts.total) * 100 : 0;
    if (share <= 0) return "";
    const rect = `<rect class="${one.colour}" x="${at.toFixed(2)}" y="0" width="${share.toFixed(2)}" height="6"/>`;
    at += share;
    return rect;
  }).join("");
  return `<span class="mtr sgb${thin ? " thin" : ""}" role="img" aria-label="${escapeHtml(barWords(counts))}"><svg viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true">${rects}</svg></span>`;
}

/** The accounts at work, as small squares, each named once, then how many agents. */
function agentsChip(agents: readonly string[]): string {
  if (agents.length === 0) return "";
  const names = [...new Set(agents)];
  const said = `${count(agents.length)} ${agents.length === 1 ? "agent" : "agents"} on it: ${names.join(", ")}`;
  return `<span class="chip rmc" title="${escapeHtml(said)}"><span class="avs" aria-hidden="true">${names.slice(0, 3).map((name) => face(name, true, true)).join("")}</span>${count(agents.length)}<span class="vh">${escapeHtml(said)}</span></span>`;
}

const pullsChip = (pulls: number) => (pulls > 0 ? `<span class="chip">${count(pulls)} ${pulls === 1 ? "pull request" : "pull requests"}</span>` : "");
/** How much under the epic is stuck (stalls.ts `stuckNow`), opening the Stuck page cut to that epic: the chip's number is that page's row count. */
const stuckChip = (epic: number, stuck: number) => (stuck > 0 ? `<a class="chip bad" href="${stallsHref(epic)}">${count(stuck)} ${START_WORD.stuck.toLowerCase()}</a>` : "");

/** The Next row's words and its one button. A start is a form; the rest are links. */
function nextAction(viewer: Viewer, next: NextStep, back: string): { words: string; button: string } {
  switch (next.kind) {
    case "queue": {
      const one = next.pulls.length === 1 ? (next.pulls[0] as number) : null;
      // The console has no queue route yet (#7020): the button goes to the pull request on GitHub, and says so.
      return one !== null
        ? { words: `<a class="mono" href="/pulls/${one}">#${one}</a> is ready to land`, button: `<a class="btn sm" href="${githubUrl(one, true)}" rel="noreferrer">Queue on GitHub</a>` }
        : // Several: the console has no one place to queue them from yet, so the button opens them where they are listed.
          { words: `${count(next.pulls.length)} pull requests are ready to land`, button: `<a class="btn sm" href="/pulls">See ${count(next.pulls.length)} ready</a>` };
    }
    case "review":
      return {
        words: `A plan waits on <a class="mono" href="/issues/${next.issue}">#${next.issue}</a>`,
        button: `<a class="btn sm" href="${CARDS_PATH}${next.card !== null ? `#card-${next.card}` : ""}">Review plan</a>`,
      };
    case "fix":
      return { words: escapeHtml(next.why), button: `<a class="btn sm" href="/pulls/${next.pull}">Fix</a>` };
    case "start":
      return {
        // Why this one (#7181): where in the epic's order it was found, so a surprising pick shows its reason.
        words: `<a class="mono" href="/issues/${next.issue}">#${next.issue}</a> <span class="el">${escapeHtml(next.title)}</span> <span class="fa">(${escapeHtml(next.why)})</span>`,
        button: post(
          viewer,
          `/issues/${next.issue}/start`,
          `<input type="hidden" name="kind" value="plan"><input type="hidden" name="account" value=""><input type="hidden" name="back" value="${escapeHtml(back)}">` +
            `<button class="btn sm" type="submit" aria-label="Start a plan on #${next.issue}">Start plan</button>`,
          ' class="rinl" data-once',
        ),
      };
    case "blocked":
      // Every free step waits for another issue to close: the first, and what blocks it, in place of a Start button.
      return { words: `<a class="mono" href="/issues/${next.issue}">#${next.issue}</a> <span class="el">${escapeHtml(next.title)}</span>`, button: blockedChip(next.blockedBy) };
    case "none":
      return { words: `<span class="fa">Nothing ready to start</span>`, button: "" };
  }
}

const nextRow = (viewer: Viewer, next: NextStep, back: string) => {
  const { words, button } = nextAction(viewer, next, back);
  return `<div class="rnx"><span class="lb">Next</span><span class="rnxw el">${words}</span>${button}</div>`;
};

/** One active epic. */
function epicCard(viewer: Viewer, epic: EpicSummary, back: string): string {
  return (
    `<article class="ecd" aria-labelledby="epic-${epic.number}">` +
    `<div class="ech"><a class="tt el" id="epic-${epic.number}" href="/issues/${epic.number}">${escapeHtml(epic.title)}</a><span class="mono fa">#${epic.number}</span>` +
    `<span class="fx"></span><span class="nw mu">${count(epic.counts.done)}/${count(epic.counts.total)}</span></div>` +
    segmentBar(epic.counts) +
    `<div class="ecm">${barsInline(epic.finished, { word: "Issues finished", className: "spk" })}` +
    `<span class="mu sm nw">${epic.thisWeek > 0 ? `▲ ${count(epic.thisWeek)} this week` : "None this week"}</span>` +
    `<span class="fx"></span>${agentsChip(epic.agents)}${pullsChip(epic.pulls)}${stuckChip(epic.number, epic.stuck)}</div>` +
    nextRow(viewer, epic.next, back) +
    `</article>`
  );
}

const DAY_MS = 86_400_000;
const idleWords = (since: Date, now: Date) => {
  const days = Math.floor((now.getTime() - since.getTime()) / DAY_MS);
  return days <= 0 ? "Idle today" : `Idle ${count(days)} ${days === 1 ? "day" : "days"}`;
};

/** One quiet epic: its name, a thin bar, how long nothing has moved, and its two buttons. */
function quietRow(viewer: Viewer, epic: EpicSummary, back: string, now: Date, canPark: boolean): string {
  const { button } = nextAction(viewer, epic.next, back);
  const park = canPark
    ? post(
        viewer,
        `${ROADMAP_PATH}/${epic.number}/park`,
        `<input type="hidden" name="back" value="${escapeHtml(back)}"><button class="btn gh sm" type="submit" aria-label="Park #${epic.number}">Park</button>`,
        ' class="rinl" data-once',
      )
    : "";
  return (
    `<div class="r qr ac">${status("idle", TAB_WORD.quiet)}` +
    `<div class="bx"><div class="tt el"><a href="/issues/${epic.number}">${escapeHtml(epic.title)}</a> <span class="mono fa">#${epic.number}</span></div>` +
    `<div class="qm">${segmentBar(epic.counts, true)}<span class="fa sm nw">${idleWords(epic.lastMovedAt, now)}</span>${stuckChip(epic.number, epic.stuck)}</div></div>` +
    `<div class="ra">${button}${park}</div></div>`
  );
}

/** A tile: a number, its word, and what belongs under it. */
const tile = (value: number, word: string, under = "") =>
  `<div class="grp"><div class="tl"><span class="v">${count(value)}</span><span class="w">${escapeHtml(word)}</span>${under ? `<div class="tlu">${under}</div>` : ""}</div></div>`;

function tiles(map: Roadmap): string {
  const { tiles: t } = map;
  const names = [...new Set(t.agents)];
  return (
    `<div class="tg">` +
    `<div class="grp">${statTile({ value: count(t.moving), word: "Epics moving", trend: t.movingDays.map((day) => day.value) })}</div>` +
    tile(t.agents.length, "Agents on them", names.length ? `<span class="avs">${names.slice(0, 4).map((name) => face(name, true, true, true)).join("")}</span>` : "") +
    tile(t.ready.length, "Ready to land", t.ready.length ? `<a class="btn gh sm" href="/pulls">Queue all</a>` : "") +
    // "See", not "Fix": the page lists what is stuck, and each row says its own fix.
    tile(t.stuck, START_WORD.stuck, t.stuck ? `<a class="btn gh sm" href="${stallsHref()}" aria-label="See what is stuck">See</a>` : "") +
    `</div>`
  );
}

function tabs(map: Roadmap, view: RoadmapView): string {
  const total: Record<RoadmapTab, number> = { active: map.activeTotal, quiet: map.quietTotal, finished: map.finishedTotal };
  return (
    `<span class="seg" role="group" aria-label="Epics">` +
    ROADMAP_TABS.map((tab) => {
      const on = tab === view.tab;
      return `<a href="${roadmapHref({ tab, all: false })}"${on ? ' class="on" aria-current="page"' : ""}>${TAB_WORD[tab]}<span class="n">${count(total[tab])}</span></a>`;
    }).join("") +
    `</span>`
  );
}

/** "Show all 31", when the list was cut. */
const showAll = (view: RoadmapView, shown: number, total: number) =>
  total > shown && !view.all ? `<a href="${roadmapHref({ ...view, all: true })}">Show all ${count(total)}</a>` : "";

function body(viewer: Viewer, map: Roadmap, view: RoadmapView, now: Date, canPark: boolean): string {
  const back = roadmapHref(view);
  if (view.tab === "quiet") {
    return (
      `<section class="st"><div class="sec">${TAB_WORD.quiet} <span class="n">${count(map.quietTotal)}</span><span class="fa sm">Nothing moved in a week</span>${showAll(view, map.quiet.length, map.quietTotal)}</div>` +
      `<div class="grp">${map.quiet.length ? map.quiet.map((epic) => quietRow(viewer, epic, back, now, canPark)).join("") : emptyRow("No epic is idle.")}</div></section>`
    );
  }
  if (view.tab === "finished") {
    const more = map.finishedTotal > map.finished.length ? `<span class="fa sm tail">The newest ${count(map.finished.length)}</span>` : "";
    const row = (epic: Roadmap["finished"][number]) =>
      `<a class="r" href="/issues/${epic.number}">${status("ok", "Finished")}<span class="mono fa">#${epic.number}</span><span class="tt el fx">${escapeHtml(epic.title)}</span>` +
      (epic.closedAt ? `<span class="fa sm nw">${escapeHtml(ago(epic.closedAt, now))}</span>` : "") +
      `</a>`;
    return (
      `<section class="st"><div class="sec">Finished <span class="n">${count(map.finishedTotal)}</span>${more}</div>` +
      `<div class="grp">${map.finished.length ? map.finished.map(row).join("") : emptyRow("No epic is finished yet.")}</div></section>`
    );
  }
  return (
    tiles(map) +
    `<section class="st"><div class="sec">Active <span class="n">${count(map.activeTotal)}</span>${legend()}${showAll(view, map.active.length, map.activeTotal)}</div>` +
    (map.active.length ? `<div class="ecg">${map.active.map((epic) => epicCard(viewer, epic, back)).join("")}</div>` : `<div class="grp">${emptyRow("No epic moved this week.")}</div>`) +
    `</section>`
  );
}

export function roadmapPage(viewer: Viewer, map: Roadmap, view: RoadmapView, read: { copied: boolean; readAt: Date | null }, now: Date, canPark: boolean): string {
  return shell(
    ROADMAP_PATH,
    viewer,
    "Roadmap",
    workHeader("roadmap", tabs(map, view) + findButton("issues", "Search issues"), read.readAt, now),
    read.copied ? `<div class="stack">${body(viewer, map, view, now, canPark)}</div>` : notCopied(),
  );
}

/** The page's own rules, added to the console's one stylesheet (styles.ts). */
export const ROADMAP_STYLES = `
.ecg{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.ecd{display:flex;flex-direction:column;gap:10px;min-width:0;padding:14px;background:var(--card);border:1px solid var(--line);border-radius:14px}
.ech{display:flex;align-items:baseline;gap:8px;min-width:0}
.ech .tt{font-size:15px;color:#f5f5f5}
.mtr.sgb{height:8px;border-radius:4px}
.mtr.sgb svg{height:8px}
.mtr.sgb.thin,.mtr.sgb.thin svg{height:4px}
.ecm{display:flex;align-items:center;flex-wrap:wrap;gap:6px 10px;min-width:0}
.spk{flex:none;width:164px;height:28px;stroke:none;color:var(--s1)}
.spk .z{color:var(--line2)}
.avs{display:inline-flex;gap:2px;margin-right:6px}
.rmc{gap:0}
.rnx{display:flex;align-items:center;gap:10px;min-width:0;padding-top:10px;border-top:1px solid var(--line)}
.rnx .lb{margin:0;font-size:12px;font-weight:600;color:var(--mut2);text-transform:uppercase;letter-spacing:.04em;flex:none}
.rnxw{flex:1 1 auto;min-width:0;display:flex;gap:6px}
.rinl{display:inline-flex}
.qr .qm{display:flex;align-items:center;gap:10px;margin-top:6px;min-width:0}
.qr .qm .sgb{width:120px;flex:none}
.qr .ra{display:flex;gap:8px;flex:none}
.tlu{margin-top:6px;display:flex;align-items:center;gap:8px;min-height:28px}
.rml{margin-left:auto;margin-right:12px}
.sec .rml+a{margin-left:0}
@media (max-width:820px){
.ecg{grid-template-columns:minmax(0,1fr)}
.qr .qm .sgb{width:72px}
}
`;
