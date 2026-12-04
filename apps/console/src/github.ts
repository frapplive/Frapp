/**
 * What the Work and Health pages read from GitHub: the repository's issues,
 * pull requests, deploys and checks. Read-only, and public data only, so it
 * needs no token: the repository is public and GitHub answers anyone.
 *
 * Without a token GitHub allows 60 requests an hour from one address (and 10
 * searches a minute), so nothing here pages through the whole tracker. Each
 * page of the console is a handful of narrow requests, the answer is kept for
 * fifteen minutes, and when GitHub refuses or is down the last answer is shown
 * with the time it was read.
 *
 * A page never waits on GitHub when there is an answer under an hour old: it
 * shows that one and the newer one is read behind it, for the next look.
 */

export const REPOSITORY = "frapplive/Frapp";
const API = "https://api.github.com";
const FRESH_MS = 15 * 60_000;
const RETRY_MS = 60_000;
/** An answer older than this is not shown while a newer one is read: the page waits for it. */
const SHOWABLE_MS = 60 * 60_000;
const REQUEST_MS = 8_000;
/** How many backlog rows the Work page shows; the count beside it is the whole backlog. */
export const BACKLOG_ROWS = 25;
/** Epic titles looked up in one refresh; the rest show their number until the next. */
const EPIC_LOOKUPS = 12;

type WorkState = "in_review" | "in_progress" | "backlog" | "triage";

export interface WorkItem {
  number: number;
  title: string;
  url: string;
  state: WorkState;
  /** `P1` to `P4`, when the issue has one. */
  priority: string | null;
  incident: boolean;
  epic: { number: number; title: string | null } | null;
  assignees: string[];
  pullRequest: number | null;
  askedBy: string;
  changedAt: Date;
}

export interface WorkData {
  inReview: WorkItem[];
  inProgress: WorkItem[];
  backlog: WorkItem[];
  backlogTotal: number;
  triage: WorkItem[];
}

export interface Deploy {
  sha: string;
  at: Date;
}

export interface RepoHealth {
  incidents: WorkItem[];
  staging: Deploy | null;
  production: Deploy | null;
  /** Commits on main that production does not have; null when it could not be counted. */
  waiting: number | null;
  checks: { state: "passing" | "failing" | "running"; sha: string; at: Date } | null;
}

/** An answer with when it was read. `data` is null only when nothing has ever been read. */
export interface Loaded<T> {
  data: T | null;
  syncedAt: Date | null;
  /** Set when the newest attempt failed, so `data` is the answer before it. */
  problem: string | null;
}

export interface Github {
  work(): Promise<Loaded<WorkData>>;
  health(): Promise<Loaded<RepoHealth>>;
  /** Reads both once, so the first person to open a page does not wait. Never rejects. */
  warm(): Promise<void>;
}

interface ApiIssue {
  number: number;
  title: string;
  html_url: string;
  body?: string | null;
  updated_at: string;
  user?: { login?: string } | null;
  assignees?: { login: string }[];
  labels?: (string | { name?: string })[];
  parent_issue_url?: string | null;
  pull_request?: unknown;
}

const labelsOf = (issue: ApiIssue) => (issue.labels ?? []).map((label) => (typeof label === "string" ? label : (label.name ?? "")));

/** The name on an issue's "Asked by: Paul, 2026-12-04" line, or null when it has none. */
export function askedByLine(body: string | null | undefined): string | null {
  const match = /^\s*(?:\*\*)?Asked by:?(?:\*\*)?:?\s*([^,\n(]+)/im.exec(body ?? "");
  const name = match?.[1]?.trim().replace(/[*_`]/g, "") ?? "";
  return name && name.length <= 40 ? name : null;
}

/** Who wanted an issue: the name on its "Asked by:" line, else its author. */
export const askedBy = (body: string | null | undefined, author: string) => askedByLine(body) ?? author;

/** The issues a pull request says it closes: "Fixes #12", "closes #3", "Resolves #9". */
export function closedBy(body: string | null | undefined): number[] {
  const found: number[] = [];
  for (const match of (body ?? "").matchAll(/\b(?:fix(?:e[sd])?|close[sd]?|resolve[sd]?)\s+#(\d+)/gi)) found.push(Number(match[1]));
  return found;
}

function toItem(issue: ApiIssue, state: WorkState, pulls: Map<number, number>, epics: Map<number, string>): WorkItem {
  const labels = labelsOf(issue);
  const parent = /\/issues\/(\d+)$/.exec(issue.parent_issue_url ?? "");
  const epicNumber = parent ? Number(parent[1]) : null;
  return {
    number: issue.number,
    title: issue.title,
    url: issue.html_url,
    state,
    priority: labels.find((label) => /^P[1-4]$/.test(label)) ?? null,
    incident: labels.includes("incident"),
    epic: epicNumber === null ? null : { number: epicNumber, title: epics.get(epicNumber) ?? null },
    assignees: (issue.assignees ?? []).map((assignee) => assignee.login),
    pullRequest: pulls.get(issue.number) ?? null,
    askedBy: askedBy(issue.body, issue.user?.login ?? "unknown"),
    changedAt: new Date(issue.updated_at),
  };
}

const byPriorityThenChange = (a: WorkItem, b: WorkItem) =>
  (a.priority ?? "P9").localeCompare(b.priority ?? "P9") || b.changedAt.getTime() - a.changedAt.getTime();

export function createGithub({ fetchImpl = fetch, now = () => new Date() }: { fetchImpl?: typeof fetch; now?: () => Date } = {}): Github {
  const epicTitles = new Map<number, string>();

  async function get<T>(path: string): Promise<T> {
    const response = await fetchImpl(`${API}${path}`, {
      headers: { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "frapp-console" },
      signal: AbortSignal.timeout(REQUEST_MS),
    });
    if (response.status === 403 || response.status === 429) throw new Error("GitHub's hourly limit for this machine is used up");
    if (!response.ok) throw new Error(`GitHub answered HTTP ${response.status}`);
    return (await response.json()) as T;
  }

  const issuesLabelled = async (label: string) =>
    (await get<ApiIssue[]>(`/repos/${REPOSITORY}/issues?state=open&labels=${label}&sort=updated&per_page=100`)).filter(
      (issue) => !issue.pull_request,
    );

  async function loadWork(): Promise<WorkData> {
    // The backlog is every open issue with no state label. It is far too long
    // to list, so it is searched: the most urgent rows, and the whole count.
    const backlogQuery = `repo:${REPOSITORY} is:issue is:open -label:triage -label:in-progress -label:in-review -label:routine-state -label:incident`;
    const [review, progress, triage, urgent, pullRequests] = await Promise.all([
      issuesLabelled("in-review"),
      issuesLabelled("in-progress"),
      issuesLabelled("triage"),
      get<{ total_count: number; items: ApiIssue[] }>(
        `/search/issues?q=${encodeURIComponent(`${backlogQuery} label:P1,P2`)}&sort=updated&order=desc&per_page=${BACKLOG_ROWS}`,
      ),
      get<{ number: number; body?: string | null }[]>(`/repos/${REPOSITORY}/pulls?state=open&sort=updated&direction=desc&per_page=100`),
    ]);
    const all = await get<{ total_count: number }>(`/search/issues?q=${encodeURIComponent(backlogQuery)}&per_page=1`);

    const pulls = new Map<number, number>();
    for (const pull of pullRequests) for (const issue of closedBy(pull.body)) if (!pulls.has(issue)) pulls.set(issue, pull.number);

    const everything = [...review, ...progress, ...triage, ...urgent.items];
    const parents = new Set<number>();
    for (const issue of everything) {
      const parent = /\/issues\/(\d+)$/.exec(issue.parent_issue_url ?? "");
      if (parent && !epicTitles.has(Number(parent[1]))) parents.add(Number(parent[1]));
    }
    // An epic's title is one request each, so only a few are looked up per
    // refresh, and one that fails just shows its number.
    await Promise.all(
      [...parents].slice(0, EPIC_LOOKUPS).map(async (number) => {
        try {
          epicTitles.set(number, (await get<{ title: string }>(`/repos/${REPOSITORY}/issues/${number}`)).title.replace(/^\[Epic\]\s*|^Epic:\s*/i, ""));
        } catch {
          // Shown by number until a later refresh reads it.
        }
      }),
    );

    const shown = (issues: ApiIssue[], state: WorkState) =>
      issues.filter((issue) => !labelsOf(issue).includes("routine-state")).map((issue) => toItem(issue, state, pulls, epicTitles));
    return {
      inReview: shown(review, "in_review"),
      inProgress: shown(progress, "in_progress"),
      backlog: shown(urgent.items, "backlog").sort(byPriorityThenChange),
      backlogTotal: all.total_count,
      triage: shown(triage, "triage"),
    };
  }

  async function loadHealth(): Promise<RepoHealth> {
    const latest = async (environment: string): Promise<Deploy | null> => {
      const [deploy] = await get<{ sha: string; created_at: string }[]>(
        `/repos/${REPOSITORY}/deployments?environment=${environment}&per_page=1`,
      );
      return deploy ? { sha: deploy.sha, at: new Date(deploy.created_at) } : null;
    };
    const [incidents, staging, production, runs] = await Promise.all([
      issuesLabelled("incident"),
      latest("staging"),
      latest("production"),
      get<{ workflow_runs: { head_sha: string; status: string; conclusion: string | null; updated_at: string }[] }>(
        `/repos/${REPOSITORY}/actions/workflows/ci.yml/runs?branch=main&event=push&per_page=1`,
      ),
    ]);
    let waiting: number | null = null;
    if (production) {
      try {
        waiting = (await get<{ ahead_by: number }>(`/repos/${REPOSITORY}/compare/${production.sha}...main`)).ahead_by;
      } catch {
        // The rest of the page is still true without the count.
      }
    }
    const run = runs.workflow_runs[0];
    return {
      incidents: incidents.map((issue) => toItem(issue, "triage", new Map(), epicTitles)),
      staging,
      production,
      waiting,
      checks: run
        ? {
            state: run.status !== "completed" ? "running" : run.conclusion === "success" ? "passing" : "failing",
            sha: run.head_sha,
            at: new Date(run.updated_at),
          }
        : null,
    };
  }

  /** Keeps one answer, refreshes it when it is old, and never asks twice at once. */
  function kept<T>(load: () => Promise<T>): () => Promise<Loaded<T>> {
    let state: Loaded<T> = { data: null, syncedAt: null, problem: null };
    let checkedAt: number | null = null;
    let running: Promise<Loaded<T>> | null = null;
    return () => {
      // A failure is tried again after a minute, not on every page load, so
      // reloading cannot spend the hour's allowance.
      const wait = state.problem ? RETRY_MS : FRESH_MS;
      if (checkedAt !== null && now().getTime() - checkedAt < wait) return Promise.resolve(state);
      const shown = state;
      running ??= (async () => {
        try {
          state = { data: await load(), syncedAt: now(), problem: null };
        } catch (error) {
          state = { ...state, problem: (error as Error).message };
        } finally {
          checkedAt = now().getTime();
          running = null;
        }
        return state;
      })();
      // What is already known is shown at once while it is recent enough to
      // be worth reading; the read above lands for the next look.
      const recent = shown.syncedAt !== null && now().getTime() - shown.syncedAt.getTime() < SHOWABLE_MS;
      return recent ? Promise.resolve(shown) : running;
    };
  }

  const work = kept(loadWork);
  const health = kept(loadHealth);
  return {
    work,
    health,
    warm: async () => {
      await Promise.all([work(), health()]);
    },
  };
}
