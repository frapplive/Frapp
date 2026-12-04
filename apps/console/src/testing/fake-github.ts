/**
 * GitHub as the console's App sees it, in memory, for the tests that write:
 * it takes the writes the console makes and answers the reads that follow.
 */

import { GithubRefused, type GithubApp, type Granted } from "../github-app.js";
import type { GithubIssue } from "../github-copy.js";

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
  /** `refuse` answers every write with that status; `hold` keeps New issue waiting until it is called, the way a slow GitHub would. */
  const state: { refuse: number | null; hold: Promise<void> | null } = { refuse: null, hold: null };
  const stamp = "2026-12-04T17:00:01Z";
  const app: GithubApp = {
    get<T>(path: string) {
      const reply = (body: unknown) => Promise.resolve({ status: 200, body: body as T, remaining: 4000, resetAt: null });
      const list = /^\/issues\/(\d+)\/comments/.exec(path);
      if (list) return reply(comments.get(Number(list[1])) ?? []);
      const one = /^\/issues\/(\d+)$/.exec(path);
      const found = one ? issues.get(Number(one[1])) : undefined;
      return found ? reply(structuredClone(found)) : Promise.reject(new GithubRefused(404, `GET ${path}`));
    },
    async send<T>(method: "POST" | "PATCH" | "PUT" | "DELETE", path: string, body?: unknown): Promise<T> {
      if (state.refuse) throw new GithubRefused(state.refuse, `${method} ${path}`);
      sent.push({ method, path, body });
      if (state.hold && path === "/issues") await state.hold;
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
  return { app, issues, comments, sent, state };
}
