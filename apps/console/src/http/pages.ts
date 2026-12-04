import type { ConsoleConfig } from "../config.js";
import { BACKUP_LATE_HOURS } from "../backup.js";
import { FULL_COPY_HOURS, type CopyState } from "../github-copy.js";
import { BACKLOG_ROWS, REPOSITORY, type Deploy, type Loaded, type RepoHealth, type WorkData, type WorkItem } from "../github.js";
import type { Session } from "../sessions.js";

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

/** Every value that reaches a page goes through this. */
export const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (character) => ESCAPES[character] ?? character);

const ZONE = "America/New_York";

/** "December 4, 2026 at 1:30 PM Eastern": dates are written out, in the owner's time zone. */
export function writtenDate(date: Date): string {
  const formatted = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeStyle: "short", timeZone: ZONE }).format(date);
  return `${formatted} Eastern`;
}

const dayNumber = (date: Date) => {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
  return Math.floor(Date.parse(`${parts}T00:00:00Z`) / 86_400_000);
};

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
const agoInline = (date: Date, now: Date) => ago(date, now).replace(/^(Yesterday|Just now)$/, (text) => text.toLowerCase());

const ICONS = {
  agents: "M12 3v4M6 7h12a2 2 0 012 2v8a2 2 0 01-2 2H6a2 2 0 01-2-2V9a2 2 0 012-2zM9 12.5v1.5M15 12.5v1.5",
  work: "M4 6h10M4 12h10M4 18h6M15 17l2 2 4-4.5",
  hub: "M5 5h14a1 1 0 011 1v9a1 1 0 01-1 1h-7l-4 3.5V16H5a1 1 0 01-1-1V6a1 1 0 011-1z",
  health: "M3 12h4l2.5-6 4 12 2.5-6h5",
  settings: "M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4",
  mark: "M6 8l4 4-4 4M13 16h5",
  plus: "M12 5v14M5 12h14",
} as const;

const icon = (name: keyof typeof ICONS) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`;

export const SECTIONS = [
  { path: "/agents", title: "Agents", icon: "agents" },
  { path: "/work", title: "Work", icon: "work" },
  { path: "/hub", title: "Hub", icon: "hub" },
  { path: "/health", title: "Health", icon: "health" },
  { path: "/settings", title: "Settings", icon: "settings" },
] as const;

export type SectionPath = (typeof SECTIONS)[number]["path"];

/** The same face colour for the same name, every time. */
function face(name: string, small = true): string {
  let sum = 0;
  for (const character of name) sum = (sum + character.charCodeAt(0)) % 6;
  return `<span class="av${small ? " s2" : ""} c${sum + 1}" aria-hidden="true">${escapeHtml(name.slice(0, 1).toUpperCase())}</span>`;
}

/** A status is a symbol; its word is its title. */
const status = (kind: "ok" | "wt" | "bad" | "run" | "idle" | "dr", word: string) =>
  `<span class="s ${kind}" role="img" aria-label="${escapeHtml(word)}" title="${escapeHtml(word)}"></span>`;

function document(title: string, body: string): string {
  return (
    `<!doctype html><html lang="en"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width, initial-scale=1">` +
    `<meta name="robots" content="noindex">` +
    `<title>${escapeHtml(title)}</title><link rel="stylesheet" href="/assets/console.css"></head>` +
    `<body><div class="wash" aria-hidden="true"><i></i><i></i><i></i></div>${body}</body></html>`
  );
}

function door(title: string, inner: string): string {
  return document(
    title,
    `<main class="door"><div class="card"><span class="mk" aria-hidden="true">${icon("mark")}</span>${inner}</div></main>`,
  );
}

export function signInPage(notice = ""): string {
  return door(
    "Frapp Console",
    `<h1>Frapp Console</h1>${notice ? `<p class="mu">${escapeHtml(notice)}</p>` : ""}` +
      `<a class="btn" href="/auth/login">Sign in with GitHub</a>`,
  );
}

export function notAvailablePage(): string {
  return door("Not available", `<h1>Not available</h1><p class="mu">This console isn't available for this account.</p>`);
}

export function messagePage(title: string, message: string): string {
  return door(title, `<h1>${escapeHtml(title)}</h1><p class="mu">${escapeHtml(message)}</p>`);
}

function shell(current: SectionPath, session: Session, header: string, body: string): string {
  const section = SECTIONS.find((candidate) => candidate.path === current);
  const title = section?.title ?? "Console";
  const nav = SECTIONS.map(
    (item) =>
      `<a class="rw${item.path === current ? " on" : ""}" href="${item.path}"${item.path === current ? ' aria-current="page"' : ""}>${icon(item.icon)}${item.title}</a>`,
  ).join("");
  return document(
    `${title} · Frapp Console`,
    `<nav class="sd glass" aria-label="Console">` +
      `<div class="mid top"><span class="mk" aria-hidden="true">${icon("mark")}</span><span>Frapp Console</span></div>` +
      nav +
      `<span class="fx"></span>` +
      `<div class="mid me">${face(session.login, false)}<div class="bx"><div class="tt el">${escapeHtml(session.login)}</div><div class="mt">Owner</div></div>` +
      `<form method="post" action="/auth/logout"><input type="hidden" name="csrf" value="${escapeHtml(session.csrfToken)}">` +
      `<button class="btn gh sm" type="submit">Sign out</button></form></div></nav>` +
      `<main class="pane"><div class="hd"><h1>${title}</h1><span class="fx"></span>${header}</div><div class="col">${body}</div></main>`,
  );
}

const section = (title: string, rows: string, { count, link }: { count?: number; link?: string } = {}) =>
  `<section class="st"><div class="sec">${title}${count === undefined ? "" : ` <span class="n">${count}</span>`}${link ?? ""}</div><div class="grp">${rows}</div></section>`;

const emptyRow = (text: string) => `<div class="r"><span class="mu">${escapeHtml(text)}</span></div>`;

/** When the page's GitHub data was read, and whether the newest read failed. */
function synced(loaded: Loaded<unknown>): string {
  const when = loaded.syncedAt ? `Last synced ${writtenDate(loaded.syncedAt)}` : "Last synced: never";
  return `<p class="note">${escapeHtml(loaded.problem ? `${when}. GitHub could not be read just now: ${loaded.problem}.` : when)}</p>`;
}

// ── Work ─────────────────────────────────────────────────────────────────────

const STATE_SYMBOL = {
  in_review: status("wt", "In review"),
  in_progress: status("run", "In progress"),
  backlog: status("idle", "Backlog"),
  triage: status("dr", "Triage"),
} as const;

const PRIORITY_WORD: Record<string, string> = { P1: "Urgent", P2: "High" };

function workRow(item: WorkItem, now: Date): string {
  const chips =
    (item.incident ? `<span class="chip bad">Incident</span>` : "") +
    (item.priority && PRIORITY_WORD[item.priority] ? `<span class="chip">${PRIORITY_WORD[item.priority]}</span>` : "");
  const epic = item.epic ? escapeHtml(item.epic.title ?? `#${item.epic.number}`) : "None";
  const onIt = item.assignees[0]
    ? `<span class="who x-on">${face(item.assignees[0])}<span class="el">${escapeHtml(item.assignees[0])}</span></span>`
    : `<span class="fa x-on">No one yet</span>`;
  return (
    `<a class="tb" href="${escapeHtml(item.url)}" rel="noreferrer">${STATE_SYMBOL[item.state]}` +
    `<span class="mono mu">#${item.number}</span>` +
    `<span class="ttl"><span class="tt el">${escapeHtml(item.title)}</span>${chips}</span>` +
    `<span class="${item.epic ? "mu" : "fa"} el x-epic">${epic}</span>` +
    onIt +
    (item.pullRequest ? `<span class="mono x-pr">#${item.pullRequest}</span>` : `<span class="fa x-pr">None</span>`) +
    `<span class="who x-ask">${face(item.askedBy)}<span class="el">${escapeHtml(item.askedBy)}</span></span>` +
    `<span class="fa x-when">${escapeHtml(ago(item.changedAt, now))}</span></a>`
  );
}

function workBody(loaded: Loaded<WorkData>, now: Date): string {
  const work = loaded.data;
  if (!work) return section("Issues", emptyRow("No work is loaded.")) + synced(loaded);
  const rows = (items: WorkItem[]) => items.map((item) => workRow(item, now)).join("");
  const group = (title: string, items: WorkItem[], empty: string, extra: { count?: number; link?: string } = {}) =>
    section(title, items.length ? rows(items) : emptyRow(empty), { count: extra.count ?? items.length, link: extra.link });
  const backlogUrl = `https://github.com/${REPOSITORY}/issues?q=${encodeURIComponent("is:issue is:open -label:triage -label:in-progress -label:in-review -label:routine-state -label:incident")}`;
  return (
    `<div class="wk stack">` +
    `<div class="tb th"><span></span><span></span><span>Issue</span><span class="x-epic">Epic</span><span class="x-on">On it</span><span class="x-pr">Pull request</span><span class="x-ask">Asked by</span><span class="x-when">Changed</span></div>` +
    group("In review", work.inReview, "Nothing is in review.") +
    group("In progress", work.inProgress, "Nothing is in progress.") +
    group(
      "Backlog",
      work.backlog.slice(0, BACKLOG_ROWS),
      "No urgent or high issue is waiting.",
      { count: work.backlogTotal, link: `<a href="${escapeHtml(backlogUrl)}" rel="noreferrer">Show all</a>` },
    ) +
    group("Triage", work.triage, "Nothing is waiting for triage.") +
    `</div>` +
    synced(loaded)
  );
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
}

const shortSha = (sha: string) => (/^[0-9a-f]{40}$/.test(sha) ? sha.slice(0, 7) : sha);

function deployRow(name: string, deploy: Deploy | null, now: Date): string {
  return deploy
    ? `<div class="r t">${status("ok", "Live")}<div class="bx"><div class="tt">${name}</div><div class="mt el"><span class="mono">${escapeHtml(shortSha(deploy.sha))}</span> · ${escapeHtml(ago(deploy.at, now))}</div></div></div>`
    : `<div class="r t">${status("idle", "No deploy found")}<div class="bx"><div class="tt">${name}</div><div class="mt">No deploy found</div></div></div>`;
}

const line = (symbol: string, label: string, value: string) =>
  `<div class="r d">${symbol}<span class="fx">${label}</span><span class="mu sm">${value}</span></div>`;

/** The newest backup, late when it is older than a day and a half. */
function backupLine(lastBackup: HealthView["lastBackup"], now: Date): string {
  if (lastBackup === "off") return line(status("idle", "Off"), "Last backup", "Off on this machine");
  if (!lastBackup) return line(status("wt", "None yet"), "Last backup", "None yet");
  const late = now.getTime() - lastBackup.getTime() > BACKUP_LATE_HOURS * 3_600_000;
  return line(late ? status("bad", "Late") : status("ok", "Made"), "Last backup", escapeHtml(writtenDate(lastBackup)));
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
  return state + delivery;
}

function healthBody(health: HealthView, loaded: Loaded<RepoHealth>, now: Date): string {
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
    line(status("idle", "Count"), "Signed-in sessions", `<span class="num">${health.sessions}</span>`);

  const incidents = repo
    ? repo.incidents.length
      ? repo.incidents
          .map(
            (item) =>
              `<a class="r t" href="${escapeHtml(item.url)}" rel="noreferrer">${status("bad", "Open incident")}<div class="bx"><div class="tt el">${escapeHtml(item.title)}</div><div class="mt el">Changed ${escapeHtml(agoInline(item.changedAt, now))} · <span class="mono">#${item.number}</span></div></div></a>`,
          )
          .join("")
      : `<div class="r">${status("ok", "None open")}<span class="mu">No open incidents.</span></div>`
    : emptyRow("Not loaded.");

  const waiting =
    repo && repo.waiting !== null && repo.waiting > 0
      ? `<div class="r t"><div class="bx"><div class="tt">${repo.waiting} ${repo.waiting === 1 ? "commit" : "commits"} waiting</div><div class="mt el">On main, not in production</div></div></div>`
      : "";
  const deploys = repo ? deployRow("Staging", repo.staging, now) + deployRow("Production", repo.production, now) + waiting : emptyRow("Not loaded.");

  const checkSymbol = { passing: status("ok", "Passing"), failing: status("bad", "Failing"), running: status("run", "Running") } as const;
  const builds = repo?.checks
    ? line(checkSymbol[repo.checks.state], "Checks on main", `<span class="mono">${escapeHtml(shortSha(repo.checks.sha))}</span> · ${escapeHtml(ago(repo.checks.at, now))}`)
    : emptyRow(repo ? "No run found." : "Not loaded.");

  return (
    `<div class="g21"><div class="stack">` +
    section("Incidents", incidents, repo ? { count: repo.incidents.length } : {}) +
    section("This console", consoleRows) +
    `</div><div class="stack">` +
    section("Deploys", deploys) +
    section("Builds", builds) +
    `</div></div>` +
    synced(loaded)
  );
}

// ── Settings and the pages not built yet ─────────────────────────────────────

function settingsBody(session: Session, config: ConsoleConfig): string {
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
    `</div></div>`
  );
}

export interface PageData {
  now: Date;
  health: HealthView;
  work?: Loaded<WorkData>;
  repo?: Loaded<RepoHealth>;
}

const NEVER: Loaded<never> = { data: null, syncedAt: null, problem: null };

export function sectionPage(path: SectionPath, session: Session, config: ConsoleConfig, data: PageData): string {
  if (path === "/work") {
    const newIssue = `<a class="btn gh" href="https://github.com/${REPOSITORY}/issues/new/choose" rel="noreferrer">${icon("plus")}New issue</a>`;
    return shell(path, session, newIssue, workBody(data.work ?? NEVER, data.now));
  }
  if (path === "/health") return shell(path, session, "", healthBody(data.health, data.repo ?? NEVER, data.now));
  if (path === "/settings") return shell(path, session, "", settingsBody(session, config));
  const empty = path === "/agents" ? "No agents are connected." : "No messages.";
  return shell(path, session, "", section(path === "/agents" ? "Sessions" : "Messages", emptyRow(empty)));
}
