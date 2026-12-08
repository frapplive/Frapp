/**
 * Word that something a page shows has changed, so an open page fetches
 * itself again instead of waiting for a reload. This is the one place a
 * change is announced, and it says which pages care; every page also
 * listens for the sidebar's own areas (`SIDEBAR_AREAS`, http/pages.ts).
 *
 * What is sent is small on purpose: what changed, never the thing itself.
 * It is said two ways while the server pages last (#7186):
 * - `areas`, the kinds of thing that changed. A server page that hears its
 *   kind asks the server for its own markup again (script.ts).
 * - `facts` (#7186, step 12a), what the React pages and the kept reads
 *   (fact-cache.ts) go by: a list that changed ("issues": an issue joined,
 *   left or moved in a list) or one item (`issue:7`: something on #7
 *   alone, such as a comment). A change to one item names its list only
 *   when the item can have joined, left or moved in it, so a comment
 *   refetches the item's own reads and no list.
 * Either way what a page shows is what a load would show, read with the
 * person's own session. It rides on the console's live stream (live.ts).
 */

import type { Live } from "./live.js";

/** The kinds of thing a page shows that change while it is open. */
export const AREAS = ["agents", "plans", "cards", "gaps", "stalls", "talk", "issues", "pulls", "health", "playbook", "errors", "journeys"] as const;
export type Area = (typeof AREAS)[number];

/**
 * One fact a read depends on: a list (an area's name) or one issue or pull
 * request (`issue:N`; GitHub numbers both in one series, so one form names
 * either).
 */
export type Fact = Area | `issue:${number}`;

/** The fact for one issue or pull request. */
export const itemFact = (number: number): Fact => `issue:${number}`;

/** The item a fact names, or null for a list. */
export function itemOf(fact: string): number | null {
  const found = /^issue:(\d{1,9})$/.exec(fact);
  return found ? Number(found[1]) : null;
}

/** What one announcement carries. */
export interface Change {
  /** What the server pages listen to (script.ts), until they are gone (#7186). */
  areas: readonly Area[];
  /** The issue or pull request it was about, when one was named. */
  issue?: number;
  /** What changed, by fact: what the kept reads and the React pages go by. */
  facts: readonly Fact[];
}

/** The live stream's topic for changes. */
export const CHANGES_TOPIC = "changes";

/** What in this process keeps something a change makes stale (the sidebar's few seconds, http/server.ts), by stream. */
const watchers = new WeakMap<Live, Set<(change: Change) => void>>();

/** Calls `heard` with each change announced on `live`, in this process, until the returned function is called. */
export function onAnnounce(live: Live, heard: (change: Change) => void): () => void {
  const set = watchers.get(live) ?? new Set();
  watchers.set(live, set);
  set.add(heard);
  return () => void set.delete(heard);
}

/**
 * Tells every open page that listens to any of `areas`. Never throws (live.ts).
 * `lists` are the lists the change can have moved, when not every one of
 * `areas`: `[]` for a change to the named issue alone.
 */
export function announce(live: Live, areas: readonly Area[], issue?: number | null, lists: readonly Area[] = areas): void {
  if (areas.length === 0) return;
  const facts: Fact[] = [...lists, ...(issue ? [itemFact(issue)] : [])];
  const change: Change = issue ? { areas, issue, facts } : { areas, facts };
  // What is kept is dropped before any page hears, so the page that fetches itself again reads it fresh.
  for (const heard of watchers.get(live) ?? []) heard(change);
  live.publish<Change>(CHANGES_TOPIC, change);
}

const TRACKER: readonly Area[] = ["issues", "pulls", "agents"];
/**
 * Tools that change the issue they name and no list: what they write shows
 * only on that issue's own reads (a comment is on no list, Agents row or
 * count), so they name `issue:N` alone as a fact (#7186).
 */
const ITEM_ONLY: ReadonlySet<string> = new Set(["add_comment"]);
const BY_TOOL: Record<string, readonly Area[]> = {
  // What an agent is on, and how far along, is the Agents page. Starting also hands it lessons, which counts them.
  check_in: ["agents", "playbook", "gaps"],
  // What an agent could not reach waits on a person (gaps.ts).
  report_gap: ["gaps", "agents"],
  post_plan: ["plans", "cards", "agents"],
  // A card answered with a yes starts a build, which is a start and a plan built.
  answer_card: ["cards", "plans", "agents"],
  start_agent: ["plans", "agents"],
  queue_add: ["plans", "agents"],
  // A fix is a start on a pull request: its row on Pull requests turns to Fixing.
  fix_conflicts: ["pulls", "agents"],
  investigate: ["agents"],
  // Talk also moves the dot that says an agent needs someone.
  send_message: ["talk", "agents"],
  post_note: ["talk", "agents"],
  read_inbox: ["talk", "agents"],
  // A reply to a Hub message is talk.
  post_reply: ["talk", "agents"],
  // A test's get_start, or any start's that reports the prompt's version, marks which prompt its account runs, which Settings shows.
  get_start: ["agents"],
  create_issue: TRACKER,
  add_comment: TRACKER,
  set_priority: TRACKER,
  set_state: TRACKER,
  close_issue: TRACKER,
  reopen_issue: TRACKER,
  add_lesson: ["playbook"],
  confirm_lesson: ["playbook"],
  dispute_lesson: ["playbook"],
};

/**
 * What a tool that writes changes. A writing tool this map does not name
 * changes everything: an extra refresh costs less than a missed one.
 */
export const areasForTool = (name: string): readonly Area[] => BY_TOOL[name] ?? AREAS;

/** The lists a tool that writes can move: its areas, or none for a tool that changes only the issue it names. */
export const listsForTool = (name: string): readonly Area[] => (ITEM_ONLY.has(name) ? [] : areasForTool(name));

/**
 * What the GitHub copy changed (github-copy.ts): issues and pull requests
 * themselves, or only pull requests' checks, reviews and the merge queue.
 * Health shows the copy's state either way.
 */
export const areasForCopy = (items: boolean): readonly Area[] => (items ? ["issues", "pulls", "health", "agents"] : ["pulls", "health"]);

/** What each place's pages show. Every page also listens for the sidebar's own counts and agents (pages.ts). */
const BY_PAGE: Record<string, readonly Area[]> = {
  // A pull request going green or merging changes what an agent's row says (facts.ts `stateSentence`).
  "/agents": ["agents", "gaps", "plans", "talk", "issues", "pulls"],
  // An issue's page sits under the Roadmap, whose All issues tab is the list it came from (#7181).
  "/roadmap": ["issues", "pulls", "plans", "talk", "agents", "stalls"],
  "/pulls": ["issues", "pulls", "agents"],
  "/playbook": ["playbook"],
  "/health": ["health", "errors", "issues", "pulls"],
  "/settings": ["agents", "gaps", "plans", "stalls"],
  "/settings/gateway": ["agents"],
};

/** The areas a page in a section listens to. A section this does not know listens to everything. */
export const areasForPage = (section: string): readonly Area[] => BY_PAGE[section] ?? AREAS;

/** The areas a page asked for in its stream's address; unknown words are dropped. */
export function parseAreas(text: string | null): Area[] {
  const asked = new Set((text ?? "").split(",").map((word) => word.trim()));
  return AREAS.filter((area) => asked.has(area));
}

/** The facts a page or a read names: the lists it knows, then the items, each once; unknown words are dropped. */
export function parseFacts(words: string | readonly string[] | null): Fact[] {
  const asked = (typeof words === "string" ? words.split(",") : (words ?? [])).map((word) => word.trim());
  const items = new Set<Fact>();
  for (const word of asked) {
    const number = itemOf(word);
    if (number !== null && number > 0) items.add(itemFact(number));
  }
  return [...parseAreas(asked.join(",")), ...items];
}
