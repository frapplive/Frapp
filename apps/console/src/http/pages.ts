import { areasForPage } from "../changes.js";
import { HUB_ENABLED } from "../hub-switch.js";
import type { ConsoleConfig } from "../config.js";
import { dayIn, ZONE } from "../day.js";
import { START_WORD, type Symbol } from "../facts.js";
import { BACKUP_LATE_HOURS } from "../backup.js";
import type { Granted } from "../github-app.js";
import { FULL_COPY_HOURS, type CopyState } from "../github-copy.js";
import { githubUrl, type Deploy, type Incident, type Loaded, type RepoHealth } from "../github.js";
import { MARK_PNG_SIZE } from "../mark-raster.js";
import { meter } from "./charts.js";
import { markOf } from "./marks.js";
import type { InvestigateView } from "../investigate-view.js";
import type { Session } from "../sessions.js";
import { MONTHLY_CAP_USD, type MonthSpend } from "../manager/spend.js";
import { AT_A_TIME_LEAST, AT_A_TIME_MOST, HOURS_LEAST, HOURS_MOST, type StallSettings } from "../settings.js";
import type { Timings } from "../timing.js";
import type { SpeedRead } from "../speed.js";
import type { UptimeRow } from "../uptime.js";
import { statusChips, uptimeSection } from "./uptime-pages.js";
import { newOnce } from "../once.js";
import type { Notice } from "./notice.js";

import { count, escapeHtml } from "./text.js";

export { count, escapeHtml };

/**
 * A form that changes something: the session's token rides in it, and the server takes it from nowhere else. A
 * one-time value made as the form is drawn rides with it, so the same press received twice does its work once (once.ts).
 */
export const post = (session: Pick<Session, "csrfToken">, action: string, inner: string, attributes = "") =>
  `<form method="post" action="${action}"${attributes}><input type="hidden" name="csrf" value="${escapeHtml(session.csrfToken)}">` +
  `<input type="hidden" name="once" value="${newOnce()}" autocomplete="off">${inner}</form>`;

/** "December 4, 2026 at 1:30 PM Eastern": dates are written out, in the owner's time zone. */
export function writtenDate(date: Date): string {
  const formatted = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeStyle: "short", timeZone: ZONE }).format(date);
  return `${formatted} Eastern`;
}

const dayNumber = (date: Date) => Math.floor(Date.parse(`${dayIn(date)}T00:00:00Z`) / 86_400_000);

/** How long ago, the way a person would say it: "12m ago", "Yesterday", "Monday", "November 18". */
export function ago(date: Date, now: Date): string {
  const minutes = Math.floor((now.getTime() - date.getTime()) / 60_000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  const days = dayNumber(now) - dayNumber(date);
  if (days <= 0 || minutes < 12 * 60) return `${Math.floor(minutes / 60)}h ago`;
  if (days === 1) return "Yesterday";
  if (days < 7) return new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: ZONE }).format(date);
  const sameYear = date.getUTCFullYear() === now.getUTCFullYear();
  return new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", ...(sameYear ? {} : { year: "numeric" }), timeZone: ZONE }).format(date);
}

/** `ago` for the middle of a sentence: "Changed yesterday", but still "Changed Monday". */
export const agoInline = (date: Date, now: Date) => ago(date, now).replace(/^(Yesterday|Just now)$/, (text) => text.toLowerCase());

const ICONS = {
  home: "M4 11l8-7 8 7v8a1 1 0 01-1 1h-4v-6h-6v6H5a1 1 0 01-1-1z",
  inbox: "M4 13l2.5-8h11l2.5 8v5a1 1 0 01-1 1H5a1 1 0 01-1-1zM4 13h4.5l1 2h5l1-2H20",
  issues: "M12 21a9 9 0 100-18 9 9 0 000 18zM12 12.5a.5.5 0 100-1 .5.5 0 000 1z",
  roadmap: "M4 6h9M8 12h12M4 18h7",
  pulls: "M6 8a2 2 0 100-4 2 2 0 000 4zM6 20a2 2 0 100-4 2 2 0 000 4zM18 20a2 2 0 100-4 2 2 0 000 4zM6 8v8M18 16V9a2 2 0 00-2-2h-3M15 4l-3 3 3 3",
  agents: "M12 3v4M6 7h12a2 2 0 012 2v8a2 2 0 01-2 2H6a2 2 0 01-2-2V9a2 2 0 012-2zM9 12.5v1.5M15 12.5v1.5",
  work: "M4 6h10M4 12h10M4 18h6M15 17l2 2 4-4.5",
  hub: "M5 5h14a1 1 0 011 1v9a1 1 0 01-1 1h-7l-4 3.5V16H5a1 1 0 01-1-1V6a1 1 0 011-1z",
  playbook: "M7 3h11a1 1 0 011 1v16H7a2 2 0 01-2-2V5a2 2 0 012-2zM5 18a2 2 0 012-2h12M9 7.5h6",
  health: "M3 12h4l2.5-6 4 12 2.5-6h5",
  metrics: "M4 20h16M7 16v-4M12 16V6M17 16v-7",
  settings:
    "M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 11-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 11-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 110-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 112.83-2.83l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 114 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 112.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 110 4h-.09a1.65 1.65 0 00-1.51 1z",
  gateway: "M9 3v5M15 3v5M6 8h12v3a6 6 0 01-12 0zM12 17v4",
  signout: "M10 4H6a1 1 0 00-1 1v14a1 1 0 001 1h4M15 8l4 4-4 4M19 12H10",
  mark: "M6 8l4 4-4 4M13 16h5",
  find: "M17.5 11a6.5 6.5 0 11-13 0 6.5 6.5 0 0113 0zM16 16l4.5 4.5",
  filter: "M4 6h16M7 12h10M10 18h4",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  back: "M15 5l-7 7 7 7",
  open: "M9 6l6 6-6 6",
  plus: "M12 5v14M5 12h14",
  close: "M6 6l12 12M18 6L6 18",
  out: "M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 01-1 1H5a1 1 0 01-1-1V7a1 1 0 011-1h5",
  send: "M12 19V5M6 11l6-6 6 6",
  copy: "M10 9h9a1 1 0 011 1v9a1 1 0 01-1 1h-9a1 1 0 01-1-1v-9a1 1 0 011-1zM5 15H4.5A1.5 1.5 0 013 13.5V5a1 1 0 011-1h9a1 1 0 011 1v1",
  github:
    "M9 19c-4.3 1.4-4.3-2.5-6-3m12 5v-3.5c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 00-1.3-3.2 4.2 4.2 0 00-.1-3.2s-1.1-.3-3.5 1.3a12.3 12.3 0 00-6.2 0C6.5 2.8 5.4 3.1 5.4 3.1a4.2 4.2 0 00-.1 3.2A4.6 4.6 0 004 9.5c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.2-.5 2V21",
} as const;

export const icon = (name: keyof typeof ICONS, extra = "") =>
  `<svg${extra ? ` class="${extra}"` : ""} viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`;

/**
 * The mark as a browser tab draws it: the same square and prompt as the
 * mark beside "Frapp Console", with its colours written in, because a tab
 * icon reads no stylesheet.
 */
export const TAB_ICON =
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="10" fill="#ddb844"/>` +
  `<path d="${ICONS.mark}" transform="translate(2 2) scale(1.1667)" fill="none" stroke="#0b0a0d" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

/**
 * The sidebar's places, top to bottom. Settings, the MCP gateway and the
 * playbook are in the user's menu instead (`MENU`), and the agents at work
 * are listed under the places (`Sidebar`). The Hub's row is drawn only
 * while the console has a Hub (hub-switch.ts `HUB_ENABLED`, #7172): `sidebarNav`.
 */
export const SECTIONS = [
  { path: "/hub", title: "Hub", icon: "hub" },
  { path: "/issues", title: "Issues", icon: "issues" },
  { path: "/roadmap", title: "Roadmap", icon: "roadmap" },
  { path: "/pulls", title: "Pull requests", icon: "pulls" },
  { path: "/metrics", title: "Metrics", icon: "metrics" },
  { path: "/health", title: "Health", icon: "health" },
] as const;

type SectionPath = (typeof SECTIONS)[number]["path"];

/** The pages that sit in the user's menu, in its order. */
const MENU = [
  { path: "/settings", title: "Settings", icon: "settings" },
  { path: "/settings/gateway", title: "MCP gateway", icon: "gateway" },
  { path: "/playbook", title: "Playbook", icon: "playbook" },
] as const;

/**
 * Where a page belongs: one of the places, the Inbox, the
 * Agents page or one agent's, Find, or a page from the user's menu. It decides what the sidebar
 * marks as current and what the page listens to (changes.ts).
 */
export type Where = SectionPath | "/inbox" | "/agents" | `/agents/${string}` | "/find" | (typeof MENU)[number]["path"];

/** One running agent, as the sidebar lists it. */
export interface SidebarAgent {
  id: string;
  /** The Claude account's name. */
  label: string;
  /** One line of what it is on. */
  on: string;
  /** What is true of its work, as one sentence, and its symbol (facts.ts `stateSentence`). */
  words: string;
  symbol: Symbol;
  /** When its running symbol lapses (facts.ts `stateSentence`), so the page draws itself again then. */
  until?: Date | null;
  /** Something waits on a person this viewer can act for: a plan for a yes, a blocked agent's question, a merge. */
  needsPerson: boolean;
}

/** What the sidebar shows that changes: its counts and the agents at work. Read once per page (sidebar.ts). */
export interface Sidebar {
  /** What waits on this person alone, one row each on the Inbox: cards, merges, agents, gaps, accounts that need them (home.ts `inboxCount`). */
  inbox: number;
  /** Unread Hub messages meant for this person: an @mention, or a reply under their own message (hub.ts `unreadForYou`). Null while the console has no Hub (#7172): its row is not drawn. */
  hub: number | null;
  /** While one of this person's own `@Claude` messages waits on its answer: when that start stops counting as on its way (#7024). */
  hubAnswering?: Date | null;
  /** Open pull requests ready to merge; 0 for the owner, whose ready ones are Inbox rows instead (#7076). */
  pulls: number;
  /** True while any incident is open: Health's red dot, with no number (#7076). */
  incident?: boolean;
  /** The agents that need a person or are working (facts.ts `SESSION_STATES`), the first few of them. */
  agents: readonly SidebarAgent[];
  /** Those agents past the ones listed. */
  moreAgents: number;
}

/**
 * A signed-in person's session, with the sidebar the server read for this page. A page made without it draws the sidebar
 * without its counts or agents. `notice` is how the last write ended (notice.ts), drawn once by the frame.
 */
export type Viewer = Session & { sidebar?: Sidebar; notice?: Notice | null };

/**
 * The same face colour for the same name, every time. A circle is a person,
 * with the first letter of their name. A rounded square is an agent's
 * account, with two letters from its name that tell it from the other
 * connected accounts (marks.ts): "Burner Account" is BA and "Frapp Devs
 * Admin" is FD. The square carries the account's full name as its title.
 * `alone` is for a square with no name written beside it: the name is then
 * also what a screen reader says, where otherwise it would be said twice.
 */
export function face(name: string, small = true, square = false, alone = false): string {
  let sum = 0;
  for (const character of name) sum = (sum + character.charCodeAt(0)) % 6;
  const classes = `av${small ? " s2" : ""}${square ? " sq" : ""} c${sum + 1}`;
  if (square) return `<span class="${classes}" ${alone ? `role="img" aria-label="${escapeHtml(name)}"` : 'aria-hidden="true"'} title="${escapeHtml(name)}">${escapeHtml(markOf(name))}</span>`;
  return `<span class="${classes}" aria-hidden="true">${escapeHtml([...name].slice(0, 1).join("").toUpperCase())}</span>`;
}

/** "start 14 · ", leading the row of an agent the console started: the number a person can say (#6880). Nothing for a session it did not start. */
export const startLead = (agent: { start: number | null }) => (agent.start === null ? "" : `start ${agent.start} · `);

/**
 * The state symbols. `run` is the only one that moves, and it means
 * something is happening right now (#6950): an agent calling the console,
 * a start not yet checked in, checks running, a first read under way. `hand`
 * is the board's In progress: someone holds it, which says nothing about
 * whether anyone is at work on it this minute.
 */
export type { Symbol };

/**
 * A status is a symbol; its word is its title. `until` is when a running
 * symbol stops being true if nothing else happens (an agent's last call
 * plus `LIVE_MINUTES`): an open page draws itself again then (script.ts),
 * since nothing is announced when an agent goes quiet.
 */
export const status = (kind: Symbol, word: string, until: Date | null = null) =>
  `<span class="s ${kind}" role="img" aria-label="${escapeHtml(word)}" title="${escapeHtml(word)}"${until ? ` data-until="${until.getTime()}"` : ""}></span>`;

function document(title: string, body: string, { script = false, door = false, head = "" }: { script?: boolean; door?: boolean; head?: string } = {}): string {
  return (
    `<!doctype html><html lang="en"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width, initial-scale=1">` +
    `<meta name="robots" content="noindex">` +
    `<title>${escapeHtml(title)}</title><link rel="icon" href="/assets/mark.svg" type="image/svg+xml">` +
    `<link rel="icon" href="/assets/mark.png" type="image/png" sizes="${MARK_PNG_SIZE}x${MARK_PNG_SIZE}"><link rel="apple-touch-icon" href="/assets/mark-touch.png">` +
    `<link rel="stylesheet" href="/assets/console.css">` +
    (script ? `<script src="/assets/console.js" defer></script>` : "") +
    head +
    `</head><body><div class="wash${door ? " all" : ""}" aria-hidden="true"><i></i><i></i><i></i></div>${body}</body></html>`
  );
}

/**
 * The page someone without a session sees: the mark, the screen's name, and
 * one thing to do. It is a tool's door, so it carries no description of the
 * tool; a line of text appears only when there is something to know.
 */
export function door(title: string, inner: string, head = ""): string {
  return document(
    title,
    `<main class="door"><span class="mk" aria-hidden="true">${icon("mark")}</span><h1>${escapeHtml(title)}</h1>${inner}</main>`,
    { door: true, head },
  );
}

export function signInPage(notice = ""): string {
  return door(
    "Frapp Console",
    `<a class="btn" href="/auth/login">${icon("github")}Continue with GitHub</a>` +
      (notice ? `<p class="say" role="status">${status("wt", "Notice")}<span>${escapeHtml(notice)}</span></p>` : ""),
  );
}

export function notAvailablePage(): string {
  return door("Not available", `<p class="mu">This console isn't available for this account.</p><a class="btn gh" href="/auth/login">Use another account</a>`);
}

export function messagePage(title: string, message: string): string {
  return door(title, `<p class="mu">${escapeHtml(message)}</p><a class="btn gh" href="/">Back to the console</a>`);
}

/** A menu that opens from a round button. It is a `details`, so it opens without any script. */
export const menu = (label: string, button: string, items: string, { up = false, wide = false }: { up?: boolean; wide?: boolean } = {}) =>
  `<details class="menu${up ? " up" : ""}"><summary class="ib" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}">${button}</summary>` +
  `<div class="pop${wide ? " wide" : ""}">${items}</div></details>`;

/**
 * Find, as it sits in every page: closed until the script opens it. The
 * same question can be asked without the script, at `/find`.
 */
const FIND_DIALOG =
  `<dialog class="dlg find" id="find" aria-label="Find">` +
  `<form class="cmdin" method="get" action="/find" role="search">${icon("find")}` +
  `<input name="q" type="search" autocomplete="off" spellcheck="false" placeholder="Find an issue or a pull request" aria-label="Find" role="combobox" aria-expanded="true" aria-autocomplete="list" aria-controls="find-list">` +
  `<button class="kbd" type="button" data-close>esc</button></form>` +
  `<div class="mid kinds" role="group" aria-label="Show">` +
  `<button class="chip on" type="button" data-kind="all" aria-pressed="true">All</button>` +
  `<button class="chip" type="button" data-kind="issues" aria-pressed="false">Issues</button>` +
  `<button class="chip" type="button" data-kind="pulls" aria-pressed="false">Pull requests</button></div>` +
  `<div class="cg" id="find-list" role="listbox" aria-label="Found"></div>` +
  `<div class="cft"><span class="mid"><span class="kbd">&#8593;</span><span class="kbd">&#8595;</span>Move</span>` +
  `<span class="mid"><span class="kbd">&#8629;</span>Open</span></div>` +
  `</dialog>`;

/** Says nothing while the pane is live; "Reconnecting" and then "Not live" when its stream is down. */
const LIVE_STATE =
  `<span class="lv mid" data-page-live hidden title="This page is not updating by itself. It catches up when the connection is back, or reload it."><span class="dot" aria-hidden="true"></span><span></span></span>`;

/**
 * The Inbox's address, and the Stuck page's (#7173): everything stuck, where the Roadmap's Stuck tile and chips lead,
 * and under it where "Release it" posts (card-http.ts). Here, below every page module, so none imports another for them.
 */
export const CARDS_PATH = "/inbox";
export const STALLS_PATH = `${CARDS_PATH}/stalls`;

/** The Stuck page's address: everything stuck, or what is under one epic. */
export const stallsHref = (epic?: number | null) => (epic ? `${STALLS_PATH}?epic=${epic}` : STALLS_PATH);

/** An epic's number as the Stuck page's address carries it. */
const STALLS_EPIC = /^[1-9]\d{0,8}$/;

/** The epic a Stuck page address names in `?epic=`; undefined for anything else, which is everything stuck. */
export const stallsEpicIn = (query: URLSearchParams) => {
  const value = query.get("epic") ?? "";
  return STALLS_EPIC.test(value) ? Number(value) : undefined;
};

/**
 * Where a release pressed on the Stuck page may send the person back to: that page exactly as `stallsHref` writes it,
 * and nothing else, so a form cannot send anyone elsewhere.
 */
export const isStallsBack = (value: string) => {
  if (value === STALLS_PATH) return true;
  const lead = `${STALLS_PATH}?epic=`;
  return value.startsWith(lead) && STALLS_EPIC.test(value.slice(lead.length));
};

/** The sidebar's own part of what a page listens to: its counts and its agents change on every page. */
// Plans are announced with "cards" and "agents" too. A pull request's checks ("pulls" alone) are left out on purpose:
// they land many times an hour while CI runs, so the ready count catches up on the next page instead (the server's
// few seconds of a kept sidebar are dropped by any change, that one included).
// "talk" redraws the Hub's number when a message mentions or answers someone, and "issues" Health's dot when an incident opens (#7076).
// New errors ("errors") are in no count since #7076, so a Sentry change no longer redraws every page.
export const SIDEBAR_AREAS = ["agents", "cards", "gaps", "stalls", "talk", "issues"] as const;

/** How many agents the sidebar lists before it says how many more. */
export const SIDEBAR_AGENTS = 8;

const placeRow = (title: string, path: string, iconName: keyof typeof ICONS, current: Where, total?: number, extra = "", mark = "") =>
  `<a class="rw${extra}${path === current ? " on" : ""}" href="${path}"${path === current ? ' aria-current="page"' : ""}>${icon(iconName)}<span class="el">${title}</span>${mark}` +
  (total ? `<span class="ct" title="${total}">${total > 99 ? "99+" : total}</span>` : "") +
  `</a>`;

function agentRow(agent: SidebarAgent, current: Where): string {
  const href = `/agents/${agent.id}`;
  return (
    `<a class="sbr" href="${href}"${href === current ? ' aria-current="page"' : ""}>${status(agent.symbol, agent.words, agent.until ?? null)}` +
    `<span class="bx"><span class="tt el">${escapeHtml(agent.label)}</span><span class="mt el">${escapeHtml(agent.on)}</span></span>` +
    (agent.needsPerson ? `<span class="sbd" role="img" aria-label="Waiting on you" title="Waiting on you"></span>` : "") +
    `</a>`
  );
}

/**
 * The sidebar under Find: "Inbox", the places, then the agents at work.
 * It is one block with `data-sidebar`, so an open page swaps it whole when it
 * fetches itself again (script.ts). On a phone the places are one row and
 * the agents list gives way to "Agents" at the row's end (styles.ts).
 */
function sidebarNav(current: Where, sidebar: Sidebar | undefined): string {
  // No Hub row while the console has no Hub (#7172). A page drawn without its sidebar's counts goes by the constant.
  const hub = sidebar ? sidebar.hub !== null : HUB_ENABLED;
  const places =
    placeRow("Inbox", "/inbox", "inbox", current, sidebar?.inbox) +
    SECTIONS.filter((item) => hub || item.path !== "/hub").map((item) =>
      placeRow(
        item.title,
        item.path,
        item.icon,
        current,
        item.path === "/hub" ? (sidebar?.hub ?? undefined) : item.path === "/pulls" ? sidebar?.pulls : undefined,
        "",
        // An answer on its way to the person's own @Claude turns on the Hub's row, as Remote says "Thinking" in its chat list.
        // An open incident puts a red dot on Health's row: no number, and its words for a screen reader (#7076).
        item.path === "/hub" && sidebar?.hubAnswering
          ? status("run", "Claude is answering you", sidebar.hubAnswering)
          : item.path === "/health" && sidebar?.incident
            ? `<span class="sbd bad" role="img" aria-label="Open incident" title="Open incident"></span>`
            : "",
      ),
    ).join("") +
    placeRow("Agents", "/agents", "agents", current, sidebar ? sidebar.agents.length + sidebar.moreAgents : undefined, " phone");
  const agents = sidebar?.agents ?? [];
  const listed =
    `<div class="sba"><a class="sbh${current.startsWith("/agents") ? " on" : ""}" href="/agents"${current === "/agents" ? ' aria-current="page"' : ""}>Agents` +
    (sidebar ? ` <span class="n">${agents.length + sidebar.moreAgents}</span>` : "") +
    `</a><div class="sbl">` +
    agents.map((agent) => agentRow(agent, current)).join("") +
    (sidebar && sidebar.moreAgents > 0 ? `<a class="sbr more" href="/agents"><span class="mu">${sidebar.moreAgents} more</span></a>` : "") +
    (sidebar && agents.length === 0 ? `<span class="sbr mu">None running</span>` : "") +
    `</div></div>`;
  return `<div class="nv" data-sidebar><div class="sbp">${places}</div>${listed}</div>`;
}

/**
 * How the last write ended (notice.ts): one line with its symbol, what was done, and the thing it was done to as a link.
 * It floats over the bottom of the pane, outside what the pane swaps when it fetches itself again, so a live refresh
 * keeps it. A done line leaves by itself; a refused one stays until it is closed (script.ts).
 */
export function noticeLine(notice: Notice | null | undefined): string {
  if (!notice) return "";
  let words = escapeHtml(notice.words);
  if (notice.link) {
    const shown = escapeHtml(notice.link.text);
    const at = words.indexOf(shown);
    const anchor = `<a href="${escapeHtml(notice.link.href)}">${shown}</a>`;
    words = at === -1 ? `${words} ${anchor}` : words.slice(0, at) + anchor + words.slice(at + shown.length);
  }
  const bad = notice.kind === "bad";
  return (
    // A refusal is said at once, as the inline lines it replaced were; a done line waits its turn.
    `<div class="ntc${bad ? " bad" : ""}" role="${bad ? "alert" : "status"}" data-notice="${bad ? "stay" : "go"}">${status(bad ? "bad" : "ok", bad ? "Not done" : "Done")}` +
    `<span class="fx">${words}</span><button class="ib" type="button" data-notice-close aria-label="Close" title="Close">${icon("close")}</button></div>`
  );
}

/**
 * The signed-in window: the sidebar, and one pane. `header` is what sits in
 * the pane's top row, starting with its `h1`. `over` is a dialog drawn over
 * the window, for a page that is one.
 */
export function shell(current: Where, session: Viewer, pageTitle: string, header: string, body: string, over = ""): string {
  // With something drawn over the window, what is behind it takes no click and no key.
  const behind = over ? " inert" : "";
  const nav = sidebarNav(current, session.sidebar);
  // The pane fetches itself again when something it shows changes (changes.ts, script.ts). Not under a dialog,
  // which is a form being filled in.
  const place = current.startsWith("/agents/") ? "/agents" : current;
  const live = over ? "" : ` data-live-areas="${[...new Set([...areasForPage(place), ...SIDEBAR_AREAS])].join(",")}"`;
  const mine = MENU.map(
    (item) => `<a class="mi" href="${item.path}"${item.path === current ? ' aria-current="page"' : ""}>${icon(item.icon)}${item.title}</a>`,
  ).join("");
  return document(
    `${pageTitle} · Frapp Console`,
    `<nav class="sd glass" aria-label="Console"${behind}>` +
      `<div class="mid top"><span class="mk" aria-hidden="true">${icon("mark")}</span><span>Frapp Console</span></div>` +
      `<div class="mid acts"><a class="fld" href="/find" data-find="all">${icon("find")}<span class="fx">Find</span><span class="kbd" aria-hidden="true">/</span></a></div>` +
      nav +
      `<div class="mid me">${face(session.login, false)}<div class="bx"><div class="tt el">${escapeHtml(session.login)}</div></div>` +
      menu("Your menu", icon("more", "dots"), mine, { up: true }) +
      `</div></nav>` +
      `<main class="pane"${behind}${live}><div class="hd">${header}${live ? LIVE_STATE : ""}</div><div class="col">${body}</div></main>` +
      noticeLine(session.notice) +
      over +
      FIND_DIALOG,
    { script: true },
  );
}

/**
 * What a detail page is, as the first thing in its top row: the sidebar's
 * icon for the kind and its word, then its number. One per page header.
 */
export const kindMark = (iconName: keyof typeof ICONS, word: string, number?: number) =>
  `<span class="kd">${icon(iconName)}<span>${escapeHtml(word)}</span>${number === undefined ? "" : `<span class="mono">#${number}</span>`}</span>`;

/** A pane's top row for one of the five sections: its name, then whatever the page adds. */
export const heading = (title: string, rest = "") => `<h1>${escapeHtml(title)}</h1>${rest || `<span class="fx"></span>`}`;

export const section = (title: string, rows: string, { count, link }: { count?: number; link?: string } = {}) =>
  `<section class="st"><div class="sec">${title}${count === undefined ? "" : ` <span class="n">${count}</span>`}${link ?? ""}</div><div class="grp">${rows}</div></section>`;

export const emptyRow = (text: string) => `<div class="r"><span class="mu">${escapeHtml(text)}</span></div>`;

/** When the page's GitHub data was read, and whether the newest read failed. */
function synced(loaded: Loaded<unknown>): string {
  const when = loaded.syncedAt ? `Last synced ${writtenDate(loaded.syncedAt)}` : "Last synced: never";
  return `<p class="note">${escapeHtml(loaded.problem ? `${when}. GitHub could not be read just now: ${loaded.problem}.` : when)}</p>`;
}

// ── Health ───────────────────────────────────────────────────────────────────

interface HealthView {
  release: string;
  databaseReachable: boolean;
  databaseVerified: boolean;
  startedAt: Date;
  sessions: number;
  /** When the newest backup was made; `off` where this machine keeps none. */
  lastBackup: Date | null | "off";
  /** Where the console's copy of GitHub stands; null until its App is connected. */
  copy: CopyState | null;
  /** Why the copy could not be started although its App's values are stored; null when that is not the case. */
  copyBlocked: string | null;
  /** The open incidents the copy holds, which have a page in the console; any other opens on GitHub. */
  incidentsCopied: ReadonlySet<number>;
  /** What each copied incident's row draws for "Investigate" (#7059, investigations.ts); left out, no row draws one. */
  investigations?: ReadonlyMap<number, NonNullable<InvestigateView>>;
  /** What GitHub granted the console's App; null when it is not connected or GitHub has not said. */
  granted: Granted | null;
  /** The manager (#6877): off with why, or this month's spend; null where the page did not read it. */
  manager: ManagerHealth | null;
  /** Sentry's lines under the Console chip, and the "New errors" group, already drawn (error-pages.ts). */
  sentry?: string;
  errors?: string;
  /** Where requests' time went since this process started (timing.ts); only Health reads it. */
  speed?: Speed;
  /** A line for each Claude account not picking up starts (#7087), already drawn (start-pages.ts `silentLines`). */
  silent?: string;
  /** Each service's uptime (#7071, uptime.ts), for the chips and the Uptime card; left out, the console's chip alone is drawn, grey. */
  uptime?: readonly UptimeRow[];
  /** How each speed source's last read went (#7111, speed.ts `speedReads`); left out, no "Speed data" line. */
  speedReads?: readonly SpeedRead[];
}

type Speed = ReturnType<Timings["read"]>;

const ms = (value: number) => `${value < 10 ? value.toFixed(1) : Math.round(value)} ms`;

/**
 * "Speed": one database round trip first and large, since every wave of
 * queries a page makes pays it; then the slowest pages, each with its median,
 * worst and queries per load, and how many loads were an open tab fetching
 * itself again. Round trips in a row, database wall time, what was left and
 * the event loop's delay ride along as data (#7074) for #7071's bars to draw.
 */
function speedSection(speed: Speed): string {
  // On the first row whatever it is, so the loop's delay is there before a round trip is sampled too.
  const loop = speed.loop ? ` data-loop-p99-ms="${speed.loop.p99Ms}" data-loop-max-ms="${speed.loop.maxMs}"` : "";
  const trip = (
    speed.roundTrip
      ? `<div class="r d"><span class="lb">One database round trip</span><span class="va"><span class="big num">${ms(speed.roundTrip.median)}</span> <span class="mu sm num">now ${ms(speed.roundTrip.latest)} · ${speed.roundTrip.samples} samples</span></span></div>`
      : emptyRow("No round trip sampled yet.")
  ).replace(/^<div class="r( d)?"/, (opening) => opening + loop);
  const pages = speed.slowest.length
    ? speed.slowest
        .map(
          (row) =>
            `<div class="r d" data-waves="${row.waves}" data-db-wall-ms="${row.dbWallMs}" data-other-ms="${row.otherMs}"><span class="lb mono el">${escapeHtml(row.path)}</span><span class="mu sm va num">${ms(row.medianMs)} median · ${ms(row.worstMs)} worst · ${row.queries} queries · ${row.loads} loads</span></div>`,
        )
        .join("")
    : emptyRow("No pages timed yet.");
  const live = speed.liveShare === null ? "" : `<div class="r d"><span class="lb">Refetches</span><span class="mu sm va num">${Math.round(speed.liveShare * 100)}% of the last ${speed.requests} loads</span></div>`;
  return section("Speed", trip + pages + live);
}

type ManagerHealth = { on: false; blocked: string | null } | ({ on: true; blocked: string | null } & MonthSpend);

const shortSha = (sha: string) => (/^[0-9a-f]{40}$/.test(sha) ? sha.slice(0, 7) : sha);

function deployRow(name: string, deploy: Deploy | null, now: Date): string {
  return deploy
    ? `<div class="r t">${status("ok", "Live")}<div class="bx"><div class="tt">${name}</div><div class="mt el"><span class="mono">${escapeHtml(shortSha(deploy.sha))}</span> · ${escapeHtml(ago(deploy.at, now))}</div></div></div>`
    : `<div class="r t">${status("idle", "No deploy found")}<div class="bx"><div class="tt">${name}</div><div class="mt">No deploy found</div></div></div>`;
}

const line = (symbol: string, label: string, value: string) =>
  // The label keeps its width and the value takes the rest, so a long reason wraps beside its label and never over it.
  `<div class="r d">${symbol}<span class="lb">${label}</span><span class="mu sm va">${value}</span></div>`;

/** The newest backup, late when it is older than a day and a half. */
function backupLine(lastBackup: HealthView["lastBackup"], now: Date): string {
  if (lastBackup === "off") return line(status("idle", "Off"), "Last backup", "Off on this machine");
  if (!lastBackup) return line(status("wt", "None yet"), "Last backup", "None yet");
  const late = now.getTime() - lastBackup.getTime() > BACKUP_LATE_HOURS * 3_600_000;
  return line(late ? status("bad", "Late") : status("ok", "Made"), "Last backup", escapeHtml(writtenDate(lastBackup)));
}

/** The manager's spend against its cap, or why it is off. A refused read while a key is held is said beside the spend. */
function managerLine(manager: ManagerHealth): string {
  if (!manager.on) {
    return manager.blocked
      ? line(status("bad", "Can't read key"), "Manager", `Off: ${escapeHtml(manager.blocked)}`)
      : line(status("idle", "Off"), "Manager", "Off (no key stored)");
  }
  // Whole cents rounded down by Postgres from the exact sum: $39.999 reads $39.99, never a $40.00 that is not yet the cap.
  const dollars = `${Math.floor(manager.spentCents / 100)}.${String(manager.spentCents % 100).padStart(2, "0")}`;
  const spent = `$${dollars} of $${MONTHLY_CAP_USD} this month · <span class="num">${manager.calls}</span> ${manager.calls === 1 ? "call" : "calls"}`;
  const refused = manager.blocked ? `. Can't re-read the key, still using the one read before: ${escapeHtml(manager.blocked)}` : "";
  // The spend against the cap, drawn by the chart kit under the words.
  const used = meter({ used: manager.spentCents, of: MONTHLY_CAP_USD * 100, said: `$${dollars} of the $${MONTHLY_CAP_USD} monthly cap spent` });
  if (manager.spentUsd >= MONTHLY_CAP_USD) return line(status("wt", "At the cap"), "Manager", `At the cap: ${spent}${refused}${used}`);
  return manager.blocked ? line(status("wt", "Can't re-read key"), "Manager", spent + refused + used) : line(status("ok", "On"), "Manager", spent + used);
}

const SPEED_SOURCE = { api: "API (Sentry)", web: "Web (Vercel)" } as const;
/** A pass every five minutes; three missed in a row is behind. */
const SPEED_BEHIND_MS = 15 * 60_000 + 60_000;

/**
 * "Speed data" (#7111): per source, its last good read, or why it is not reading: a key not stored (by name) or the
 * provider's refusal. Red when a source is failing, amber when one is behind, grey while a key is not stored (as the
 * manager's missing key is, so it never opens the console's chip by itself), green when both read.
 */
export function speedDataLine(reads: readonly SpeedRead[], now: Date): string {
  if (!reads.length) return line(status("idle", "Not read yet"), "Speed data", "Not read yet");
  const RANK = { ok: 0, idle: 1, wt: 2, bad: 3 } as const;
  let worst: keyof typeof RANK = "ok";
  const worse = (kind: keyof typeof RANK) => {
    if (RANK[kind] > RANK[worst]) worst = kind;
  };
  const parts = (["api", "web"] as const).map((source) => {
    const mine = reads.filter((read) => read.source === source);
    const unstored = (read: SpeedRead) => /^[A-Z_]+ not stored$/.test(read.reason ?? "");
    const missing = mine.find((read) => !read.ok && unstored(read));
    const failing = mine.find((read) => !read.ok && !unstored(read));
    if (failing) {
      worse("bad");
      return `${SPEED_SOURCE[source]} failing in ${failing.env}: ${escapeHtml(failing.reason ?? "")}`;
    }
    if (missing) {
      worse("idle");
      return `${SPEED_SOURCE[source]} not reading: <span class="mono">${escapeHtml((missing.reason ?? "").replace(/ not stored$/, ""))}</span> not stored`;
    }
    if (!mine.length) {
      worse("idle");
      return `${SPEED_SOURCE[source]} not read yet`;
    }
    const oldest = mine.reduce((a, b) => (a.at < b.at ? a : b));
    const behind = now.getTime() - oldest.at.getTime() > SPEED_BEHIND_MS;
    if (behind) worse("wt");
    return `${SPEED_SOURCE[source]} ${behind ? "behind, " : ""}read ${escapeHtml(agoInline(oldest.at, now))}`;
  });
  const WORD = { ok: "Current", idle: "Not reading", wt: "Behind", bad: "Failing" } as const;
  return line(status(worst, WORD[worst]), "Speed data", parts.join(" · "));
}

/** The console's copy of GitHub: whether it exists, how current it is, and when GitHub last called. */
export function copyLines(copy: CopyState | null, now: Date, blocked: string | null = null): string {
  if (!copy) {
    return blocked
      ? line(status("bad", "Can't connect"), "GitHub copy", `Can't connect: ${escapeHtml(blocked)}`)
      : line(status("idle", "Not connected"), "GitHub copy", "Not connected");
  }
  const count = `<span class="num">${copy.items.toLocaleString("en-US")}</span> issues and pull requests`;
  const read = copy.lastReadAt ? `, read ${escapeHtml(agoInline(copy.lastReadAt, now))}` : "";
  // An error no good read has cleared: something is not being kept, and the reason is the console's own wording.
  // (A catch-up read leaves a failed whole copy's error in place, with its own moment.)
  const failing = copy.lastError !== null && copy.lastErrorAt !== null && (!copy.lastReadAt || copy.lastErrorAt >= copy.lastReadAt);
  // Twice the daily interval with no whole copy.
  const overdue = copy.fullCopyAt !== null && now.getTime() - copy.fullCopyAt.getTime() > 2 * FULL_COPY_HOURS * 3_600_000;
  const state = failing
    ? line(status("bad", "Failing"), "GitHub copy", `Failing: ${escapeHtml(copy.lastError ?? "")} Holding ${count}${read}`)
    : !copy.fullCopyAt
      ? line(status("run", "Copying"), "GitHub copy", `First copy under way, ${count} so far`)
      : overdue
        ? line(status("bad", "Behind"), "GitHub copy", `Behind: ${count}${read}`)
        : line(status("ok", "Current"), "GitHub copy", `${count}${read}`);
  const delivery = copy.lastDeliveryAt
    ? line(status("ok", "Received"), "Last GitHub delivery", escapeHtml(writtenDate(copy.lastDeliveryAt)))
    : line(status("wt", "None yet"), "Last GitHub delivery", "None yet");
  // Checks, reviews and the merge queue are read by themselves (src/github-pulls.ts), so they fail by themselves.
  const pullsRead = copy.pullsReadAt ? `read ${escapeHtml(agoInline(copy.pullsReadAt, now))}` : "not read yet";
  const pulls =
    copy.pullsError !== null
      ? line(status("bad", "Failing"), "Pull request details", `Failing: ${escapeHtml(copy.pullsError)} Last ${pullsRead}`)
      : copy.pullsReadAt && now.getTime() - copy.pullsReadAt.getTime() > PULLS_BEHIND_MINUTES * 60_000
        ? line(status("wt", "Behind"), "Pull request details", `Behind: last ${pullsRead}`)
        : copy.pullsReadAt
        ? line(status("ok", "Current"), "Pull request details", `Checks, reviews and the merge queue, ${pullsRead}`)
        : line(status("idle", "Not read yet"), "Pull request details", "Not read yet");
  return state + pulls + delivery;
}

/** A pass reads them every five minutes; three missed in a row is behind. */
const PULLS_BEHIND_MINUTES = 20;

/** What the console's App may do on GitHub, by GitHub's own account: this is what decides whether an issue can be filed from the console. */
function grantedLine(granted: Granted | null): string {
  if (!granted) return line(status("wt", "Not known"), "GitHub App", "GitHub has not said what it may do");
  return granted.issues === "write"
    ? line(status("ok", "Allowed"), "GitHub App", "Reads the repository, writes issues")
    : line(status("wt", "Read only"), "GitHub App", "Reads the repository. Not allowed to write issues");
}

/**
 * "Investigate" on an incident (#7059, investigations.ts `investigateView`): the row's one state symbol and its
 * trailing part. The press while none is under way; "Investigating" with the running symbol until the finding
 * posts; then "Finding ready", a link to its card (`findingHref`); or who else is on it.
 */
export function investigateParts(view: NonNullable<InvestigateView>, session: Pick<Session, "csrfToken">, number: number, back: string, findingHref: string): { symbol: string; action: string } {
  const incident = status("bad", "Open incident");
  if (view.kind === "investigating") return { symbol: status("run", "Investigating"), action: `<span class="fa sm">Investigating</span>` };
  if (view.kind === "finding") return { symbol: incident, action: `<a class="btn gh sm" href="${escapeHtml(findingHref)}">Finding ready</a>` };
  if (view.kind === "on") return { symbol: incident, action: `<span class="fa sm el">${escapeHtml(view.words)}</span>` };
  const press = post(
    session,
    `/issues/${number}/investigate`,
    `<input type="hidden" name="back" value="${escapeHtml(back)}"><button class="btn gh sm" type="submit" aria-label="Investigate #${number}">Investigate</button>`,
    " data-once",
  );
  return { symbol: incident, action: press };
}

/** Where a finding's card is: its card on the Inbox, or the Inbox when the card is gone. */
export const findingHref = (view: { card: number | null }) => (view.card !== null ? `/inbox#card-${view.card}` : "/inbox");

function incidentRow(incident: Incident, now: Date, copied: boolean, session: Pick<Session, "csrfToken"> | null, view: NonNullable<InvestigateView> | null): string {
  const href = copied ? `href="/issues/${incident.number}"` : `href="${githubUrl(incident.number)}" rel="noreferrer"`;
  const title = escapeHtml(incident.title);
  const meta = `<div class="mt el">Changed ${escapeHtml(agoInline(incident.changedAt, now))} · <span class="mono">#${incident.number}</span></div>`;
  if (!view || !session || !copied) return `<a class="r t" ${href}>${status("bad", "Open incident")}<div class="bx"><div class="tt el">${title}</div>${meta}</div></a>`;
  // A row with an action can't be one link: the title is the link, and the press drops under the words on a phone (styles.ts `.ac`, `.ra`).
  const parts = investigateParts(view, session, incident.number, "/health", view.kind === "finding" ? findingHref(view) : "/inbox");
  return `<div class="r t ac">${parts.symbol}<div class="bx"><div class="tt el"><a ${href}>${title}</a></div>${meta}</div><div class="ra">${parts.action}</div></div>`;
}

/** How the checks on main are drawn on Health. */
const CHECK_SYMBOL = { passing: status("ok", "Passing"), failing: status("bad", "Failing"), running: status("run", "Running") } as const;

function healthBody(health: HealthView, loaded: Loaded<RepoHealth>, now: Date, session: Pick<Session, "csrfToken"> | null = null): string {
  const repo = loaded.data;
  const consoleRows =
    line(status("ok", "Running"), "Release", `<span class="mono">${escapeHtml(shortSha(health.release))}</span>`) +
    line(
      health.databaseReachable ? status("ok", "Reachable") : status("bad", "Unreachable"),
      "Database",
      health.databaseReachable ? "Reachable" : "Unreachable",
    ) +
    line(
      health.databaseVerified ? status("ok", "Verified") : status("wt", "Not verified"),
      "Database connection",
      health.databaseVerified ? "Encrypted, server verified" : "Encrypted, server not verified",
    ) +
    line(status("ok", "Running"), "Running since", escapeHtml(writtenDate(health.startedAt))) +
    backupLine(health.lastBackup, now) +
    copyLines(health.copy, now, health.copyBlocked) +
    (health.copy ? grantedLine(health.granted) : "") +
    (health.manager ? managerLine(health.manager) : "") +
    (health.sentry ?? "") +
    (health.speedReads ? speedDataLine(health.speedReads, now) : "") +
    (health.silent ?? "") +
    line(status("idle", "Count"), "Signed-in sessions", `<span class="num">${health.sessions}</span>`);

  const incidents = repo
    ? repo.incidents.length
      ? repo.incidents.map((incident) => incidentRow(incident, now, health.incidentsCopied.has(incident.number), session, health.investigations?.get(incident.number) ?? null)).join("")
      : `<div class="r">${status("ok", "None open")}<span class="mu">No open incidents.</span></div>`
    : emptyRow("Not loaded.");

  const waiting =
    repo && repo.waiting !== null && repo.waiting > 0
      ? `<div class="r t"><div class="bx"><div class="tt">${repo.waiting} ${repo.waiting === 1 ? "commit" : "commits"} waiting</div><div class="mt el">On main, not in production</div></div></div>`
      : "";
  const deploys = repo ? deployRow("Staging", repo.staging, now) + deployRow("Production", repo.production, now) + waiting : emptyRow("Not loaded.");

  const builds = repo?.checks
    ? line(CHECK_SYMBOL[repo.checks.state], "Checks on main", `<span class="mono">${escapeHtml(shortSha(repo.checks.sha))}</span> · ${escapeHtml(ago(repo.checks.at, now))}`)
    : emptyRow(repo ? "No run found." : "Not loaded.");

  // The console's rows fold into its chip at the top (#7071); an amber or red one opens it (`status` writes every symbol).
  const top = statusChips(health.uptime ?? [], consoleRows, { trouble: /class="s (?:bad|wt)"/.test(consoleRows) });
  return (
    top +
    `<div class="g21"><div class="stack">` +
    (health.uptime ? uptimeSection(health.uptime) : "") +
    section("Incidents", incidents, repo ? { count: repo.incidents.length } : {}) +
    (health.errors ?? "") +
    `</div><div class="stack">` +
    section("Deploys", deploys) +
    section("Builds", builds) +
    (health.speed ? speedSection(health.speed) : "") +
    `</div></div>` +
    synced(loaded)
  );
}

// ── Settings ─────────────────────────────────────

export const STALL_SETTINGS_PATH = "/settings/stalls";

/**
 * "Stuck": the two times of the rule (facts.ts `stuckOf`, stalls.ts), which the owner
 * sets here and everyone else reads. A refusal is the frame's notice line (notice.ts).
 */
function stallSettingsSection(session: Session, settings: StallSettings | undefined, owner: boolean): string {
  if (!settings) return "";
  const field = (name: string, label: string, value: number, note: string) =>
    `<div class="fd"><label class="lbl" for="${name}">${label}</label>` +
    `<span class="fld"><input id="${name}" name="${name}" type="number" inputmode="numeric" min="${HOURS_LEAST}" max="${HOURS_MOST}" step="1" required value="${value}"${owner ? "" : " disabled"}></span>` +
    `<p class="note">${note}</p></div>`;
  const fields =
    field("flag_hours", "Flag after, in hours", settings.flagHours, "An issue in progress or in review with no activity this long is stuck: it is listed on the Roadmap's Stuck page. The Agents page calls a session stuck after the same time.") +
    field("release_hours", "Release after, in hours", settings.releaseHours, "Still stuck this long, it goes back on the board with a comment naming its branch and pull request. Nothing is closed or deleted.");
  const inner = owner
    ? post(session, STALL_SETTINGS_PATH, `<div class="dbd">${fields}</div><div class="ft"><span class="fx"></span><button class="btn" type="submit">Save</button></div>`, " data-once")
    : `<div class="dbd">${fields}<p class="note">Only the owner changes these.</p></div>`;
  return `<section class="st" id="stalls"><div class="sec">${START_WORD.stuck}</div><div class="grp pad">${inner}</div></section>`;
}

export const QUEUE_SETTINGS_PATH = "/settings/queue";

/** "Start queue": how many agents run at once across every account (queue.ts, #7018), which the owner sets here and everyone else reads. */
function queueSettingsSection(session: Session, atATime: number, owner: boolean): string {
  const field =
    `<div class="fd"><label class="lbl" for="at_a_time">At a time</label>` +
    `<span class="fld"><input id="at_a_time" name="at_a_time" type="number" inputmode="numeric" min="${AT_A_TIME_LEAST}" max="${AT_A_TIME_MOST}" step="1" required value="${atATime}"${owner ? "" : " disabled"}></span>` +
    `<p class="note">How many agents run at once across every account. Every other start waits in line and starts on its own when one finishes. The hour's limit of each account still applies.</p></div>`;
  const inner = owner
    ? post(session, QUEUE_SETTINGS_PATH, `<div class="dbd">${field}</div><div class="ft"><span class="fx"></span><button class="btn" type="submit">Save</button></div>`, " data-once")
    : `<div class="dbd">${field}<p class="note">Only the owner changes this.</p></div>`;
  return `<section class="st" id="queue"><div class="sec">Start queue</div><div class="grp pad">${inner}</div></section>`;
}

function settingsBody(session: Session, config: ConsoleConfig, connections: number, startable: number, stalls: string): string {
  return (
    `<div class="g21"><div class="stack">` +
    `<section class="st"><div class="sec">Session</div><div class="grp pad"><dl class="kv">` +
    `<dt>Signed in as</dt><dd>${escapeHtml(session.login)}</dd>` +
    `<dt>Ends</dt><dd>${escapeHtml(writtenDate(session.expiresAt))}</dd></dl></div></section>` +
    section(
      "Who can sign in",
      config.allowlist
        .map((account) => `<div class="r">${face(account.login, false)}<div class="bx"><div class="tt el">${escapeHtml(account.login)}</div><div class="mt">GitHub</div></div></div>`)
        .join(""),
      { count: config.allowlist.length },
    ) +
    `</div><div class="stack">` +
    section(
      "Agents",
      `<a class="r t" href="/settings/gateway">${icon("gateway")}<div class="bx"><div class="tt">MCP gateway</div>` +
        `<div class="mt el">${connections === 1 ? "1 Claude account connected" : `${connections} Claude accounts connected`}</div></div>${icon("open")}</a>` +
        `<a class="r t" href="/settings/accounts">${icon("agents")}<div class="bx"><div class="tt">Starting agents</div>` +
        `<div class="mt el">${startable === 1 ? "1 Claude account can be started" : `${startable} Claude accounts can be started`}</div></div>${icon("open")}</a>`,
    ) +
    stalls +
    `</div></div>` +
    // Signing out is rare, so it is the page's last row and no button; it is how a phone signs out too.
    `<section class="st">${post(
      session,
      "/auth/logout",
      `<div class="grp"><button class="r t so" type="submit">${icon("signout")}<span class="bx tt">Sign out</span><span class="mt el">${escapeHtml(session.login)}</span></button></div>`,
    )}</section>`
  );
}

export interface PageData {
  now: Date;
  health: HealthView;
  repo?: Loaded<RepoHealth>;
  /** How many Claude accounts an agent can be started in, for Settings. */
  startable?: number;
  /** How many Claude accounts are connected, for Settings. */
  connections?: number;
  /** The stuck rule's two times, for Settings, whether the reader may change them, and why a change was refused. */
  stalls?: { settings: StallSettings; owner: boolean; atATime: number };
}

const NEVER: Loaded<never> = { data: null, syncedAt: null, problem: null };

/** Health and Settings, which are one page each. The Hub is in `hub-pages.ts`; Issues, Roadmap and Pull requests in `work-pages.ts`; Metrics in `metrics-pages.ts`; Agents in `agent-view-pages.ts`; the playbook in `playbook-pages.ts`. */
export function sectionPage(path: "/health" | "/settings", session: Viewer, config: ConsoleConfig, data: PageData, over = ""): string {
  if (path === "/health") return shell(path, session, "Health", heading("Health"), healthBody(data.health, data.repo ?? NEVER, data.now, session), over);
  const stalls = data.stalls ? stallSettingsSection(session, data.stalls.settings, data.stalls.owner) + queueSettingsSection(session, data.stalls.atATime, data.stalls.owner) : "";
  return shell(path, session, "Settings", heading("Settings"), settingsBody(session, config, data.connections ?? 0, data.startable ?? 0, stalls));
}
