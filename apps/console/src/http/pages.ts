import type { ConsoleConfig } from "../config.js";
import type { Session } from "../sessions.js";

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

/** Every value that reaches a page goes through this. */
export const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (character) => ESCAPES[character] ?? character);

/** "December 4, 2026 at 1:30 PM Eastern": dates are written out, in the owner's time zone. */
export function writtenDate(date: Date): string {
  const formatted = new Intl.DateTimeFormat("en-US", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "America/New_York",
  }).format(date);
  return `${formatted} Eastern`;
}

export const SECTIONS = [
  { path: "/agents", title: "Agents", empty: "No agents are connected." },
  { path: "/work", title: "Work", empty: "No work is loaded." },
  { path: "/hub", title: "Hub", empty: "No messages." },
  { path: "/health", title: "Health", empty: "" },
  { path: "/settings", title: "Settings", empty: "" },
] as const;

export type SectionPath = (typeof SECTIONS)[number]["path"];

function layout(title: string, body: string, signedIn?: { session: Session; current: string }): string {
  const header = signedIn
    ? `<header><span class="name">Frapp Console</span><nav aria-label="Sections">${SECTIONS.map(
        (section) =>
          `<a href="${section.path}"${section.path === signedIn.current ? ' aria-current="page"' : ""}>${section.title}</a>`,
      ).join("")}</nav><form method="post" action="/auth/logout"><input type="hidden" name="csrf" value="${escapeHtml(
        signedIn.session.csrfToken,
      )}"><button type="submit">Sign out</button></form></header>`
    : "";
  return (
    `<!doctype html><html lang="en"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width, initial-scale=1">` +
    `<meta name="robots" content="noindex">` +
    `<title>${escapeHtml(title)}</title><link rel="stylesheet" href="/assets/console.css"></head>` +
    `<body>${header}<main>${body}</main></body></html>`
  );
}

export function signInPage(notice = ""): string {
  return layout(
    "Frapp Console",
    `<div class="center"><h1>Frapp Console</h1>${notice ? `<p class="muted">${escapeHtml(notice)}</p>` : ""}` +
      `<p><a class="button primary" href="/auth/login">Sign in with GitHub</a></p></div>`,
  );
}

export function notAvailablePage(): string {
  return layout(
    "Not available",
    `<div class="center"><h1>Not available</h1><p class="muted">This console isn't available for this account.</p></div>`,
  );
}

export function messagePage(title: string, message: string): string {
  return layout(title, `<div class="center"><h1>${escapeHtml(title)}</h1><p class="muted">${escapeHtml(message)}</p></div>`);
}

export interface HealthView {
  release: string;
  databaseReachable: boolean;
  databaseVerified: boolean;
}

function panelFor(path: SectionPath, session: Session, config: ConsoleConfig, health: HealthView): string {
  if (path === "/health") {
    return (
      `<section class="panel"><h2>Console</h2><dl>` +
      `<dt>Release</dt><dd>${escapeHtml(health.release)}</dd>` +
      `<dt>Database</dt><dd>${health.databaseReachable ? "Reachable" : "Unreachable"}</dd>` +
      `<dt>Database connection</dt><dd>${health.databaseVerified ? "Encrypted, server verified" : "Encrypted, server not verified"}</dd>` +
      `</dl></section>`
    );
  }
  if (path === "/settings") {
    return (
      `<section class="panel"><h2>Session</h2><dl>` +
      `<dt>Signed in as</dt><dd>${escapeHtml(session.login)}</dd>` +
      `<dt>Ends</dt><dd>${escapeHtml(writtenDate(session.expiresAt))}</dd></dl></section>` +
      `<section class="panel"><h2>Who can sign in</h2><dl>${config.allowlist
        .map((account) => `<dt>GitHub</dt><dd>${escapeHtml(account.login)}</dd>`)
        .join("")}</dl></section>`
    );
  }
  const section = SECTIONS.find((candidate) => candidate.path === path);
  return `<section class="panel"><p class="muted">${escapeHtml(section?.empty ?? "")}</p><p class="synced">Last synced: never</p></section>`;
}

export function sectionPage(path: SectionPath, session: Session, config: ConsoleConfig, health: HealthView): string {
  const section = SECTIONS.find((candidate) => candidate.path === path);
  const title = section?.title ?? "Console";
  return layout(`${title} · Frapp Console`, `<h1>${title}</h1>${panelFor(path, session, config, health)}`, {
    session,
    current: path,
  });
}
