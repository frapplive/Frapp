/**
 * All issues, the Roadmap's fourth tab (#7181): the list that was Issues' own page, as the words the React page draws
 * (web/pages/issues-tab.tsx). Every state word, chip, count and address is written here, so none is typed in the
 * browser; the filters' addresses are web/routes.ts's, so a link here and the page's own read name the same view.
 */

import { START_WORD, STATE_SYMBOL, STATE_WORD } from "../facts.js";
import { REPOSITORY } from "../github.js";
import { ROWS_ALONE, type IssueBoard, type IssueFilter, type IssueRow, type Section } from "../work.js";
import { issuesHref, type IssueFilterKey, type IssueQuery, type IssueRowData, type IssuesData, type IssueSectionData } from "../../web/routes.js";
import { ago, agoInline, count } from "./pages.js";

export const PRIORITY_WORD: Record<string, string> = { P1: "Urgent", P2: "High", P3: "Normal", P4: "Low" };

/** Whether the person reading can file an issue from the console, and why not when they cannot. */
export interface Filing {
  can: boolean;
  why: string;
}

/** Where New issue is: a page of its own, so it works without script and keeps what was typed on a refusal. */
export const NEW_ISSUE_PATH = "/issues/new";

const EMPTY: Record<Section, string> = {
  in_review: "Nothing is in review.",
  in_progress: "Nothing is in progress.",
  backlog: "Nothing is waiting in the backlog.",
  triage: "Nothing is waiting for triage.",
  parked: "Nothing is parked.",
};

/** The filter as its address spells it (the inverse of work.ts `parseFilter`). */
function queryOfFilter(filter: IssueFilter): IssueQuery {
  return {
    ...(filter.priority ? { priority: filter.priority } : {}),
    ...(filter.area ? { area: filter.area } : {}),
    ...(filter.epic !== undefined ? { epic: String(filter.epic) } : {}),
    ...(filter.askedBy ? { asked: filter.askedBy } : {}),
    ...(filter.onIt ? { on: filter.onIt } : {}),
    ...(filter.show ? { show: filter.show } : {}),
  };
}

/** One row: its state, number and title with its chips, its epic, who is on it, its pull request, who asked and when it changed. */
function issueRowOf(issue: IssueRow, now: Date, stuck: boolean): IssueRowData {
  const chips = [
    ...(issue.incident ? [{ words: "Incident", bad: true }] : []),
    // Held with no activity past the flag time (stalls.ts): its row of Work's Needs you, or its own page, unsticks it.
    ...(stuck ? [{ words: START_WORD.stuck, bad: false }] : []),
    ...(issue.priority === "P1" || issue.priority === "P2" ? [{ words: PRIORITY_WORD[issue.priority] as string, bad: false }] : []),
    ...(issue.byHand ? [{ words: "By hand", bad: false }] : []),
    ...(issue.isEpic ? [{ words: "Epic", bad: false }] : []),
  ];
  const on = issue.assignees[0] ?? issue.claimedBy;
  return {
    number: issue.number,
    title: issue.title,
    href: `/issues/${issue.number}`,
    symbol: STATE_SYMBOL[issue.state],
    word: STATE_WORD[issue.state],
    chips,
    epic: issue.epic ? { words: issue.epic.title, none: false } : { words: "None", none: true },
    on: on ? { words: on, none: false } : { words: "No one yet", none: true },
    pull: issue.pull ? { words: `#${issue.pull}`, none: false } : { words: "None", none: true },
    askedBy: issue.askedBy,
    changed: ago(issue.changedAt, now),
  };
}

/** All issues for a filter: its views, its menu and chips, and its sections, each word as the page shows it. */
export function issuesData(board: IssueBoard, filter: IssueFilter, now: Date, filing: Filing, stuck: ReadonlySet<number>): IssuesData {
  const query = queryOfFilter(filter);
  const href = (change: Partial<Record<IssueFilterKey, string | null>> = {}) => issuesHref(query, change);
  const row = (issue: IssueRow) => issueRowOf(issue, now, stuck.has(issue.number));

  const choice = (key: IssueFilterKey, value: string, label: string, current: string | undefined) => ({ label, on: current === value, href: href({ [key]: current === value ? null : value }) });
  const group = (title: string, choices: ReturnType<typeof choice>[]) => (choices.length ? [{ title, choices }] : []);
  const menu = [
    ...group(
      "Priority",
      Object.entries(PRIORITY_WORD).map(([value, label]) => choice("priority", value, label, filter.priority)),
    ),
    ...group(
      "Area",
      board.choices.areas.map((area) => choice("area", area, area, filter.area)),
    ),
    ...group(
      "Epic",
      board.choices.epics.map((epic) => choice("epic", String(epic.number), epic.title, filter.epic === undefined ? undefined : String(filter.epic))),
    ),
    ...group(
      "Asked by",
      board.choices.askedBy.map((name) => choice("asked", name, name, filter.askedBy)),
    ),
    ...group("On it", [choice("on", "none", "No one yet", filter.onIt), ...board.choices.onIt.map((login) => choice("on", login, login, filter.onIt))]),
  ];

  const chip = (key: IssueFilterKey, label: string) => ({ label, href: href({ [key]: null }) });
  const chips = [
    ...(filter.priority ? [chip("priority", PRIORITY_WORD[filter.priority] ?? filter.priority)] : []),
    ...(filter.area ? [chip("area", filter.area)] : []),
    ...(filter.epic !== undefined ? [chip("epic", board.epicTitle ?? `#${filter.epic}`)] : []),
    ...(filter.askedBy ? [chip("asked", `Asked by ${filter.askedBy}`)] : []),
    ...(filter.onIt ? [chip("on", filter.onIt === "none" ? "No one on it" : `On it: ${filter.onIt}`)] : []),
  ];

  const view = (key: "by_hand" | "triage", word: string) => {
    const on = filter.show === key;
    return { key, word, count: count(board.views[key]), on, href: href({ show: on ? null : key }) };
  };

  const hand = board.byHand;
  const sections = board.sections.map(({ state, total, rows }): IssueSectionData => {
    const cut = total > rows.length;
    return {
      key: state,
      word: STATE_WORD[state],
      total: count(total),
      rows: rows.map(row),
      empty: EMPTY[state],
      more: cut && !filter.show ? { words: `Show all ${count(total)}`, href: href({ show: state }) } : cut ? { words: `The first ${count(ROWS_ALONE)}`, href: null } : null,
      // A section held back to its count (Parked, among the others) is its heading alone.
      headOnly: rows.length === 0 && total > 0,
    };
  });

  return {
    copied: board.copied,
    notCopied: "Nothing has been copied from GitHub yet. Health says why.",
    copiedAt: board.readAt ? `Copied from GitHub ${agoInline(board.readAt, now)}` : "Not copied from GitHub yet",
    file: { href: NEW_ISSUE_PATH, can: filing.can, why: filing.why },
    words: { newIssue: "New issue", search: "Search issues", filter: "Filter", filterGroup: "Filter issues", clear: "Clear filters", allSections: "All sections", remove: "Remove the filter", more: "More for All issues" },
    github: [
      { label: "New issue on GitHub", href: `https://github.com/${REPOSITORY}/issues/new/choose` },
      { label: "Open the tracker on GitHub", href: `https://github.com/${REPOSITORY}/issues` },
    ],
    views: [view("by_hand", "By hand"), view("triage", "Triage")],
    menu,
    chips,
    clear: chips.length ? issuesHref(filter.show ? { show: filter.show } : {}) : null,
    allSections: filter.show ? href({ show: null }) : null,
    columns: { issue: "Issue", epic: "Epic", on: "On it", pull: "Pull request", asked: "Asked by", changed: "Changed" },
    byHand: hand
      ? {
          key: "by_hand",
          word: "By hand",
          total: count(hand.total),
          rows: hand.rows.map(row),
          empty: "Nothing waits to be done by hand.",
          more: hand.total > hand.rows.length ? { words: `The first ${count(ROWS_ALONE)}`, href: null } : null,
          headOnly: false,
        }
      : null,
    sections,
  };
}
