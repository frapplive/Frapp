/**
 * GitHub as the console's App sees it, in memory, for the tests that write:
 * it takes the writes the console makes and answers the reads that follow.
 */

import { GithubRefused, type GithubApp, type Granted } from "../github-app.js";
import type { GithubIssue } from "../github-copy.js";
import type { GithubCheckRun, GithubPull, GithubPullFile, GithubReview } from "../github-pulls.js";

export type Stored = GithubIssue & { id: number };

export function issue(number: number, over: Partial<GithubIssue> & { labelled?: string[]; parent?: number } = {}): Stored {
  const { labelled = [], parent, ...rest } = over;
  return {
    id: 1000 + number,
    number,
    title: `Issue ${number}`,
    state: "open",
    user: { login: "octo-author" },
    assignees: [],
    labels: labelled.map((name) => ({ name, color: "ededed" })),
    comments: 0,
    body: "",
    created_at: "2026-11-01T12:00:00Z",
    updated_at: "2026-12-04T16:00:00Z",
    ...(parent ? { parent_issue_url: `https://api.github.com/repos/frapplive/Frapp/issues/${parent}` } : {}),
    ...rest,
  };
}

export const labelsOf = (stored: GithubIssue | undefined) => (stored?.labels ?? []).map((label) => (typeof label === "string" ? label : label.name)).sort();

/** GitHub as the App sees it, in memory: it takes the writes the console makes and answers the reads that follow. */
export function fakeGithub(items: Stored[], granted: Granted | null = { issues: "write", pull_requests: "read" }) {
  const issues = new Map(items.map((item) => [item.number, structuredClone(item)]));
  const comments = new Map<number, { user: { login: string }; body: string; created_at: string }[]>();
  const sent: { method: string; path: string; body: unknown }[] = [];
  /** Every read, by path. */
  const read: string[] = [];
  /** What `GET /pulls/{n}` adds to a pull request's issue: its head and base. Its state and merge are the issue's. */
  const pulls = new Map<number, { head: string; base: string }>();
  /** What `GET /compare/{a}...{b}` answers, by "a...b" (a is a commit or a branch). One not here is a 404. */
  const compares = new Map<string, { status: string; ahead_by: number; behind_by: number }>();
  /**
   * `refuse` answers every write with that status; `refuseCompare` every compare;
   * `hold` keeps New issue, and a new comment, waiting until it is called, the way a slow GitHub would.
   */
  const state: { refuse: number | null; refuseCompare: number | null; hold: Promise<void> | null } = { refuse: null, refuseCompare: null, hold: null };
  const stamp = "2026-12-04T17:00:01Z";
  const app: GithubApp = {
    get<T>(path: string) {
      const reply = (body: unknown) => Promise.resolve({ status: 200, body: body as T, remaining: 4000, resetAt: null });
      read.push(path);
      const pull = /^\/pulls\/(\d+)$/.exec(path);
      if (pull) {
        const found = issues.get(Number(pull[1]));
        const extra = pulls.get(Number(pull[1]));
        if (!found?.pull_request || !extra) return Promise.reject(new GithubRefused(404, `GET ${path}`));
        return reply({ number: found.number, state: found.state, merged_at: found.pull_request.merged_at ?? null, head: { sha: extra.head }, base: { ref: extra.base } });
      }
      const compare = /^\/compare\/([^/.]+)\.\.\.([0-9a-f]+)\?per_page=1$/.exec(path);
      if (compare) {
        if (state.refuseCompare) return Promise.reject(new GithubRefused(state.refuseCompare, `GET ${path}`));
        const found = compares.get(`${decodeURIComponent(compare[1] ?? "")}...${compare[2]}`);
        return found ? reply(structuredClone(found)) : Promise.reject(new GithubRefused(404, `GET ${path}`));
      }
      const list = /^\/issues\/(\d+)\/comments/.exec(path);
      if (list) return reply(comments.get(Number(list[1])) ?? []);
      const one = /^\/issues\/(\d+)$/.exec(path);
      const found = one ? issues.get(Number(one[1])) : undefined;
      return found ? reply(structuredClone(found)) : Promise.reject(new GithubRefused(404, `GET ${path}`));
    },
    async send<T>(method: "POST" | "PATCH" | "PUT" | "DELETE", path: string, body?: unknown): Promise<T> {
      if (state.refuse) throw new GithubRefused(state.refuse, `${method} ${path}`);
      sent.push({ method, path, body });
      if (state.hold && method === "POST" && (path === "/issues" || path.endsWith("/comments"))) await state.hold;
      const given = (body ?? {}) as { title?: string; body?: string; labels?: string[]; state?: string; state_reason?: string; sub_issue_id?: number };
      if (method === "POST" && path === "/issues") {
        const number = Math.max(0, ...issues.keys()) + 1;
        const made = issue(number, { title: given.title ?? "", body: given.body ?? "", labelled: given.labels ?? [], user: { login: "frapp-console[bot]" }, created_at: stamp, updated_at: stamp });
        issues.set(number, made);
        return Promise.resolve(structuredClone(made) as T);
      }
      const under = /^\/issues\/(\d+)\/sub_issues$/.exec(path);
      if (under) {
        const child = [...issues.values()].find((candidate) => candidate.id === given.sub_issue_id);
        if (!child) return Promise.reject(new GithubRefused(404, `${method} ${path}`));
        child.parent_issue_url = `https://api.github.com/repos/frapplive/Frapp/issues/${under[1]}`;
        return Promise.resolve({} as T);
      }
      const said = /^\/issues\/(\d+)\/comments$/.exec(path);
      const edited = /^\/issues\/(\d+)$/.exec(path);
      const labelled = /^\/issues\/(\d+)\/labels(?:\/(.+))?$/.exec(path);
      const target = issues.get(Number((said ?? edited ?? labelled)?.[1]));
      if (!target) return Promise.reject(new GithubRefused(404, `${method} ${path}`));
      target.updated_at = stamp;
      if (said) {
        comments.set(target.number, [...(comments.get(target.number) ?? []), { user: { login: "frapp-console[bot]" }, body: given.body ?? "", created_at: stamp }]);
        target.comments = (target.comments ?? 0) + 1;
        return Promise.resolve({} as T);
      }
      if (labelled) {
        // One label on, or one label off, the way GitHub's own two addresses for it work.
        const has = labelsOf(target);
        const name = labelled[2] === undefined ? null : decodeURIComponent(labelled[2]);
        if (method === "DELETE" && name !== null) {
          if (!has.includes(name)) return Promise.reject(new GithubRefused(404, `${method} ${path}`));
          target.labels = has.filter((label) => label !== name).map((label) => ({ name: label, color: "ededed" }));
        } else if (method === "POST" && name === null) {
          target.labels = [...new Set([...has, ...(given.labels ?? [])])].map((label) => ({ name: label, color: "ededed" }));
        } else return Promise.reject(new GithubRefused(404, `${method} ${path}`));
        return Promise.resolve(structuredClone(target.labels) as T);
      }
      // The whole set is never written back: a label someone else changed meanwhile would be undone.
      if (given.labels) return Promise.reject(new GithubRefused(422, `${method} ${path} with every label`));
      if (given.state) {
        target.state = given.state;
        target.state_reason = given.state_reason ?? (given.state === "open" ? "reopened" : null);
        target.closed_at = given.state === "closed" ? stamp : null;
      }
      return Promise.resolve(structuredClone(target) as T);
    },
    allowed: () => Promise.resolve(granted),
    login: () => "frapp-console[bot]",
  };
  return { app, issues, comments, sent, read, pulls, compares, state };
}

/** A pull request as `GET /pulls/{n}` answers, with the check runs on its head commit and its reviews. */
export type PullFixture = GithubPull & { runs?: GithubCheckRun[]; reviews?: GithubReview[]; files?: GithubPullFile[] };

export const SHA = (letter: string) => letter.repeat(40);

/** A pull request GitHub would merge: no conflict, and its one check passed. */
export function pullFixture(letter: string, over: PullFixture = {}): PullFixture {
  return {
    head: { sha: SHA(letter), ref: `claude/branch-${letter}` },
    base: { ref: "main" },
    additions: 212,
    deletions: 38,
    changed_files: 9,
    mergeable: true,
    mergeable_state: "clean",
    auto_merge: null,
    runs: [{ name: "lint-and-typecheck", status: "completed", conclusion: "success" }],
    reviews: [],
    ...over,
  };
}

/**
 * What GitHub answers about pull requests beyond its list of issues: one
 * pull request, a commit's check runs, a pull request's reviews, and the
 * merge queue's branches. `refuse` answers a kind of read with that status,
 * the way a permission the App was not given does. Returns undefined for a
 * path that is none of these.
 */
export function pullAnswers(pulls: Map<number, PullFixture>, state: { queue: number[]; refuse: Partial<Record<"pull" | "checks" | "reviews" | "queue", number>> }) {
  return (path: string): unknown => {
    const refuse = (kind: "pull" | "checks" | "reviews" | "queue") => {
      const status = state.refuse[kind];
      if (status) throw new GithubRefused(status, `GET /repos/frapplive/Frapp${path.split("?")[0]}`);
    };
    const one = /^\/pulls\/(\d+)$/.exec(path);
    if (one) {
      refuse("pull");
      const found = pulls.get(Number(one[1]));
      if (!found) throw new GithubRefused(404, `GET ${path}`);
      const pull = structuredClone(found);
      delete pull.runs;
      delete pull.reviews;
      delete pull.files;
      return pull;
    }
    const files = /^\/pulls\/(\d+)\/files\?per_page=100&page=(\d+)$/.exec(path);
    if (files) {
      const page = Number(files[2]);
      return structuredClone((pulls.get(Number(files[1]))?.files ?? []).slice((page - 1) * 100, page * 100));
    }
    const reviews = /^\/pulls\/(\d+)\/reviews\?per_page=100&page=(\d+)$/.exec(path);
    if (reviews) {
      refuse("reviews");
      const page = Number(reviews[2]);
      return structuredClone((pulls.get(Number(reviews[1]))?.reviews ?? []).slice((page - 1) * 100, page * 100));
    }
    const checks = /^\/commits\/([0-9a-f]+)\/check-runs\?per_page=100&page=(\d+)$/.exec(path);
    if (checks) {
      refuse("checks");
      const runs = [...pulls.values()].find((pull) => pull.head?.sha === checks[1])?.runs ?? [];
      const page = Number(checks[2]);
      return { total_count: runs.length, check_runs: structuredClone(runs.slice((page - 1) * 100, page * 100)) };
    }
    if (path === "/git/matching-refs/heads/gh-readonly-queue?per_page=100") {
      refuse("queue");
      return state.queue.map((number) => ({ ref: `refs/heads/gh-readonly-queue/main/pr-${number}-${SHA("e")}` }));
    }
    return undefined;
  };
}
