/**
 * Word that something a page shows has changed, so an open page fetches
 * itself again instead of waiting for a reload. This is the one place a
 * change is announced, and it says which pages care; every page also
 * listens for the sidebar's own areas (`SIDEBAR_AREAS`, http/pages.ts).
 *
 * What is sent is small on purpose: the kinds of thing that changed, never
 * the thing itself. A page that hears its kind asks the server for its own
 * markup again (script.ts), so what it shows is always what a load would
 * show, read with the person's own session, and no page needs a renderer of
 * its own for the stream. It rides on the console's live stream (live.ts).
 */

import type { Live } from "./live.js";

/** The kinds of thing a page shows that change while it is open. */
export const AREAS = ["agents", "plans", "cards", "gaps", "stalls", "talk", "issues", "pulls", "health", "playbook", "errors"] as const;
export type Area = (typeof AREAS)[number];

/** What one announcement carries. */
export interface Change {
  areas: readonly Area[];
  /** The issue or pull request it was about, when one was named. */
  issue?: number;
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

/** Tells every open page that listens to any of `areas`. Never throws (live.ts). */
export function announce(live: Live, areas: readonly Area[], issue?: number | null): void {
  if (areas.length === 0) return;
  const change: Change = issue ? { areas, issue } : { areas };
  // What is kept is dropped before any page hears, so the page that fetches itself again reads it fresh.
  for (const heard of watchers.get(live) ?? []) heard(change);
  live.publish<Change>(CHANGES_TOPIC, change);
}

const TRACKER: readonly Area[] = ["issues", "pulls", "agents"];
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
  // A reply in the Hub is talk, which the Hub's page listens to.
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

/**
 * What the GitHub copy changed (github-copy.ts): issues and pull requests
 * themselves, or only pull requests' checks, reviews and the merge queue.
 * Health shows the copy's state either way.
 */
export const areasForCopy = (items: boolean): readonly Area[] => (items ? ["issues", "pulls", "health", "agents"] : ["pulls", "health"]);

/** What each place's pages show. Every page also listens for the sidebar's own counts and agents (pages.ts). */
const BY_PAGE: Record<string, readonly Area[]> = {
  // The Hub is its channel (#6948): messages and replies are talk, an answer's start is an agent's, and a #1234 reference shows its issue's or pull request's state.
  "/hub": ["talk", "agents", "issues", "pulls"],
  // "pulls" since the owner's ready pull requests are its rows (#7076): one whose checks just went green appears at once.
  "/inbox": ["cards", "gaps", "stalls", "plans", "agents", "issues", "pulls"],
  // A pull request going green or merging changes what an agent's row says (facts.ts `stateSentence`).
  "/agents": ["agents", "gaps", "plans", "talk", "issues", "pulls"],
  "/issues": ["issues", "pulls", "plans", "talk", "agents", "stalls"],
  "/roadmap": ["issues", "pulls"],
  "/pulls": ["issues", "pulls", "agents"],
  // Counts by day: a merge or a closed issue comes as "issues" (a checks-only read is "pulls" alone and changes nothing here);
  // a start or a tool call comes as "agents", which every page hears anyway, so the server keeps the numbers 30 seconds.
  "/metrics": ["issues", "agents"],
  "/playbook": ["playbook"],
  "/health": ["health", "errors", "issues", "pulls"],
  "/settings": ["agents", "gaps", "plans", "stalls"],
  "/settings/gateway": ["agents"],
  "/find": ["issues", "pulls"],
};

/** The areas a page in a section listens to. A section this does not know listens to everything. */
export const areasForPage = (section: string): readonly Area[] => BY_PAGE[section] ?? AREAS;

/** The areas a page asked for in its stream's address; unknown words are dropped. */
export function parseAreas(text: string | null): Area[] {
  const asked = new Set((text ?? "").split(",").map((word) => word.trim()));
  return AREAS.filter((area) => asked.has(area));
}
