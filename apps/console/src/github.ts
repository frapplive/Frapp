/**
 * What the Health page reads from GitHub that the console's own copy does not
 * hold: deploys, the checks on main, and the open incidents. Read-only, and
 * public data only, so it needs no token: the repository is public and GitHub
 * answers anyone. (Issues and pull requests are read from the copy the
 * GitHub App keeps, src/github-copy.ts.)
 *
 * Without a token GitHub allows 60 requests an hour from one address, so
 * this is a handful of narrow requests, the answer is kept for fifteen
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

export interface Incident {
  number: number;
  title: string;
  changedAt: Date;
}

export interface Deploy {
  sha: string;
  at: Date;
}

export interface RepoHealth {
  incidents: Incident[];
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

  async function loadHealth(): Promise<RepoHealth> {
    const latest = async (environment: string): Promise<Deploy | null> => {
      const [deploy] = await get<{ sha: string; created_at: string }[]>(
        `/repos/${REPOSITORY}/deployments?environment=${environment}&per_page=1`,
      );
      return deploy ? { sha: deploy.sha, at: new Date(deploy.created_at) } : null;
    };
    const [incidents, staging, production, runs] = await Promise.all([
      get<ApiIssue[]>(`/repos/${REPOSITORY}/issues?state=open&labels=incident&sort=updated&per_page=100`),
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
      incidents: incidents
        .filter((issue) => !issue.pull_request)
        .map((issue) => ({ number: issue.number, title: issue.title, changedAt: new Date(issue.updated_at) })),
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
