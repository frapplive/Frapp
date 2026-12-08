/**
 * What the Health page reads from GitHub that the console's own copy does not
 * hold: deploys, the checks on main, and the open incidents. Read-only, and
 * public data only, so it needs no token: the repository is public and GitHub
 * answers anyone. (Issues and pull requests are read from the copy the
 * GitHub App keeps, src/github-copy.ts.)
 *
 * Without a token GitHub allows 60 requests an hour from one address, so
 * this is a handful of narrow requests (a deploy's status is read once it is
 * new, and kept once it has settled), the answer is kept for fifteen
 * minutes, and when GitHub refuses or is down the last answer is shown with
 * the time it was read.
 *
 * A page never waits on GitHub when there is an answer under an hour old: it
 * shows that one and the newer one is read behind it, for the next look.
 */

import { GITHUB_API, githubHeaders } from "./github-http.js";

export const REPOSITORY = "frapplive/Frapp";

/** Where an issue or a pull request is on GitHub. */
export const githubUrl = (number: number, isPull = false) => `https://github.com/${REPOSITORY}/${isPull ? "pull" : "issues"}/${number}`;
const FRESH_MS = 15 * 60_000;
const RETRY_MS = 60_000;
/** An answer older than this is not shown while a newer one is read: the page waits for it. */
const SHOWABLE_MS = 60 * 60_000;
const REQUEST_MS = 8_000;
/** How many deploys each environment lists, one a commit, and how many of GitHub's records are read to find them. */
export const RECENT_DEPLOYS = 5;
const DEPLOYMENTS_READ = 30;

/** Where a commit is on GitHub: a deploy's link when its status names no run. */
export const commitUrl = (sha: string) => `https://github.com/${REPOSITORY}/commit/${sha}`;

const DEPLOY_STATE: Record<string, DeployState> = {
  success: "deployed",
  // GitHub marks a deploy inactive once a newer one in its environment succeeds.
  inactive: "deployed",
  failure: "failed",
  error: "failed",
  in_progress: "deploying",
  queued: "deploying",
  pending: "deploying",
  waiting: "deploying",
};
/** A status in one of these states will not change: its answer is kept for good. */
const SETTLED: ReadonlySet<DeployState> = new Set(["deployed", "failed"]);

/** A link GitHub gave, kept only when it is an https address. */
const httpsOr = (url: string | null | undefined, fallback: string) => (url && /^https:\/\//.test(url) ? url : fallback);

export interface Incident {
  number: number;
  title: string;
  changedAt: Date;
}

/** How a deploy went, from its newest status on GitHub; "unknown" when that status could not be read. */
export type DeployState = "deployed" | "failed" | "deploying" | "unknown";

export interface Deploy {
  id: number;
  sha: string;
  at: Date;
  state: DeployState;
  /** Where it ran: its status's log, else its target, else the commit on GitHub. */
  href: string;
}

export interface RepoHealth {
  incidents: Incident[];
  /** The newest deploy of each, the first of its `…Recent`. */
  staging: Deploy | null;
  production: Deploy | null;
  /** The newest `RECENT_DEPLOYS` of each, newest first. */
  stagingRecent: Deploy[];
  productionRecent: Deploy[];
  /** Commits on main past production's newest deploy that went out; null when it could not be counted. */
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
  health(): Promise<Loaded<RepoHealth>>;
  /** Reads once, so the first person to open Health does not wait. Never rejects. */
  warm(): Promise<void>;
  /** The answer kept now, however old, without asking GitHub: what a page shows when it will not wait (server.ts `healthSoon`). */
  last?(): Loaded<RepoHealth>;
}

interface ApiIssue {
  number: number;
  title: string;
  updated_at: string;
  pull_request?: unknown;
}

export function createGithub({
  fetchImpl = fetch,
  now = () => new Date(),
  loaded = () => {},
}: {
  fetchImpl?: typeof fetch;
  now?: () => Date;
  /** Called when a read has landed, so a page that was shown the answer before it can fetch itself again (changes.ts). */
  loaded?: () => void;
} = {}): Github {
  async function get<T>(path: string): Promise<T> {
    const response = await fetchImpl(`${GITHUB_API}${path}`, {
      headers: githubHeaders(),
      signal: AbortSignal.timeout(REQUEST_MS),
    });
    if (response.status === 403 || response.status === 429) throw new Error("GitHub's hourly limit for this machine is used up");
    if (!response.ok) throw new Error(`GitHub answered HTTP ${response.status}`);
    return (await response.json()) as T;
  }

  // A deploy's newest status, kept for good once it has settled (deployed or failed); one still deploying is read again
  // on each read of Health, at most every fifteen minutes (an unauthenticated machine has 60 requests an hour).
  const settled = new Map<number, { state: DeployState; href: string }>();
  async function statusOf(id: number, sha: string): Promise<{ state: DeployState; href: string }> {
    const known = settled.get(id);
    if (known) return known;
    // A refusal fails the whole read, like every other one here, so the page keeps its last answer and says why.
    const [status] = await get<{ state: string; log_url?: string | null; target_url?: string | null }[]>(`/repos/${REPOSITORY}/deployments/${id}/statuses?per_page=1`);
    const found = { state: (status && DEPLOY_STATE[status.state]) ?? "unknown", href: httpsOr(status?.log_url || status?.target_url, commitUrl(sha)) };
    if (SETTLED.has(found.state)) settled.set(id, found);
    return found;
  }

  async function loadHealth(): Promise<RepoHealth> {
    const recent = async (environment: string): Promise<Deploy[]> => {
      const records = await get<{ id: number; sha: string; created_at: string }[]>(
        `/repos/${REPOSITORY}/deployments?environment=${environment}&per_page=${DEPLOYMENTS_READ}`,
      );
      // Each job that names the environment is a record of its own: a release writes several, and jobs that ship nothing
      // (the nightly backups, Vercel's prune) write more at the commit already out. One row per commit, from its first
      // record: the release that brought it. GitHub lists them newest first.
      const first = new Map<string, (typeof records)[number]>();
      for (const record of records) first.set(record.sha, record);
      const commits = [...first.keys()].slice(0, RECENT_DEPLOYS);
      return Promise.all(
        commits.map(async (sha) => {
          const deploy = first.get(sha)!;
          return { id: deploy.id, sha, at: new Date(deploy.created_at), ...(await statusOf(deploy.id, sha)) };
        }),
      );
    };
    const [incidents, stagingRecent, productionRecent, runs] = await Promise.all([
      get<ApiIssue[]>(`/repos/${REPOSITORY}/issues?state=open&labels=incident&sort=updated&per_page=100`),
      recent("staging"),
      recent("production"),
      get<{ workflow_runs: { head_sha: string; status: string; conclusion: string | null; updated_at: string }[] }>(
        `/repos/${REPOSITORY}/actions/workflows/ci.yml/runs?branch=main&event=push&per_page=1`,
      ),
    ]);
    const staging = stagingRecent[0] ?? null;
    const production = productionRecent[0] ?? null;
    // What production runs is its newest deploy that went out: not one waiting for approval or one that failed.
    const live = productionRecent.find((deploy) => deploy.state === "deployed") ?? null;
    let waiting: number | null = null;
    if (live) {
      try {
        waiting = (await get<{ ahead_by: number }>(`/repos/${REPOSITORY}/compare/${live.sha}...main`)).ahead_by;
      } catch {
        // The rest of the page is still true without the count.
      }
    }
    const run = runs.workflow_runs[0];
    return {
      incidents: incidents
        .filter((issue) => !issue.pull_request)
        .map((issue) => ({ number: issue.number, title: issue.title, changedAt: new Date(issue.updated_at) })),
      staging,
      production,
      stagingRecent,
      productionRecent,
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
  function kept<T>(load: () => Promise<T>): { read: () => Promise<Loaded<T>>; last: () => Loaded<T> } {
    let state: Loaded<T> = { data: null, syncedAt: null, problem: null };
    let checkedAt: number | null = null;
    let running: Promise<Loaded<T>> | null = null;
    const last = () => state;
    const read = () => {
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
        try {
          loaded();
        } catch {
          // Word to the pages is never the reader's trouble.
        }
        return state;
      })();
      // What is already known is shown at once while it is recent enough to
      // be worth reading; the read above lands for the next look.
      const recent = shown.syncedAt !== null && now().getTime() - shown.syncedAt.getTime() < SHOWABLE_MS;
      return recent ? Promise.resolve(shown) : running;
    };
    return { read, last };
  }

  const { read: health, last } = kept(loadHealth);
  return {
    health,
    last,
    warm: async () => {
      await health();
    },
  };
}
