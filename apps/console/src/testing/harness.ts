import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";

import { PGlite, type Transaction } from "@electric-sql/pglite";

import type { ConsoleConfig } from "../config.js";
import type { Db } from "../db.js";
import { challengeFor } from "../auth/pkce.js";
import { createApp, type AppOptions } from "../http/server.js";
import { migrate, readMigrations } from "../migrate.js";

export const MIGRATIONS = fileURLToPath(new URL("../../migrations", import.meta.url));

type Queryable = Pick<PGlite | Transaction, "query" | "exec">;

function wrap(queryable: Queryable, transaction: Db["transaction"], close: Db["close"]): Db {
  return {
    async query<R>(text: string, params?: readonly unknown[]) {
      const result = await queryable.query<R>(text, params as unknown[] | undefined);
      return { rows: result.rows };
    },
    async exec(sql) {
      await queryable.exec(sql);
    },
    transaction,
    close,
  };
}

/** A real Postgres, in this process, with the console's migrations applied. */
export async function testDatabase(): Promise<Db> {
  const pglite = new PGlite();
  const db = wrap(
    pglite,
    (work) =>
      pglite.transaction((tx) =>
        work(
          wrap(
            tx,
            () => Promise.reject(new Error("nested transaction")),
            async () => {},
          ),
        ),
      ) as Promise<never>,
    () => pglite.close(),
  );
  await migrate(db, readMigrations(MIGRATIONS));
  return db;
}

export const OWNER = { id: 187889249, login: "octo-owner" };
export const STRANGER = { id: 4242, login: "octo-stranger" };
const SUPABASE_URL = "https://consoleref.supabase.co";

interface FakeProviders {
  fetchImpl: typeof fetch;
  /** Starts a GitHub sign-in the way Supabase would: returns the code it would send back. */
  codeFor(account: { id: number; login: string }, codeChallenge: string): string;
  signedOutOfSupabase: string[];
  githubDown: boolean;
  /** The repository as GitHub's public API would describe it; a test fills in what it needs. */
  repository: FakeRepository;
  /** Every request made to GitHub's repository and search endpoints, as path and query. */
  repositoryRequests: string[];
}

interface FakeIssue {
  number: number;
  title: string;
  labels?: string[];
  body?: string;
  author?: string;
  assignees?: string[];
  parent?: number;
  updatedAt?: string;
  pullRequest?: boolean;
}

interface FakeRepository {
  issues: FakeIssue[];
  pulls: { number: number; body: string }[];
  deployments: Record<string, { sha: string; created_at: string }[]>;
  aheadBy: number;
  runs: { head_sha: string; status: string; conclusion: string | null; updated_at: string }[];
  /** Answers every repository request with this status instead, as when the hourly limit is used up. */
  failWith: number | null;
}

const REPO = "/repos/frapplive/Frapp";
const STATE_LABELS = ["triage", "in-progress", "in-review", "routine-state", "incident"];

function apiIssue(issue: FakeIssue) {
  return {
    number: issue.number,
    title: issue.title,
    html_url: `https://github.com/frapplive/Frapp/issues/${issue.number}`,
    body: issue.body ?? "",
    updated_at: issue.updatedAt ?? "2026-12-04T11:00:00Z",
    user: { login: issue.author ?? "octo-owner" },
    assignees: (issue.assignees ?? []).map((login) => ({ login })),
    labels: (issue.labels ?? []).map((name) => ({ name })),
    parent_issue_url: issue.parent ? `https://api.github.com/repos/frapplive/Frapp/issues/${issue.parent}` : null,
    ...(issue.pullRequest ? { pull_request: {} } : {}),
  };
}

/** GitHub's answer for one repository or search request, or null when the path is not one the console reads. */
function repositoryAnswer(repository: FakeRepository, url: URL): unknown {
  const path = url.pathname;
  const query = url.searchParams;
  if (path === `${REPO}/issues`) {
    return repository.issues.filter((issue) => (issue.labels ?? []).includes(query.get("labels") ?? "")).map(apiIssue);
  }
  if (path === "/search/issues") {
    const q = query.get("q") ?? "";
    const backlog = repository.issues.filter(
      (issue) => !issue.pullRequest && !(issue.labels ?? []).some((label) => STATE_LABELS.includes(label)),
    );
    const matching = q.includes("label:P1,P2")
      ? backlog.filter((issue) => (issue.labels ?? []).some((label) => label === "P1" || label === "P2"))
      : backlog;
    return { total_count: matching.length, items: matching.slice(0, Number(query.get("per_page") ?? 30)).map(apiIssue) };
  }
  if (path.startsWith(`${REPO}/issues/`)) {
    const issue = repository.issues.find((candidate) => String(candidate.number) === path.slice(`${REPO}/issues/`.length));
    return issue ? apiIssue(issue) : null;
  }
  if (path === `${REPO}/pulls`) return repository.pulls;
  if (path === `${REPO}/deployments`) return (repository.deployments[query.get("environment") ?? ""] ?? []).slice(0, 1);
  if (path.startsWith(`${REPO}/compare/`)) return { ahead_by: repository.aheadBy };
  if (path === `${REPO}/actions/workflows/ci.yml/runs`) return { workflow_runs: repository.runs.slice(0, 1) };
  return null;
}

/** Supabase Auth's two endpoints and GitHub's `/user`, as the console sees them. */
function fakeProviders(): FakeProviders {
  const codes = new Map<string, { account: { id: number; login: string }; challenge: string }>();
  const tokens = new Map<string, { id: number; login: string }>();
  let counter = 0;
  const providers: FakeProviders = {
    signedOutOfSupabase: [],
    githubDown: false,
    repository: { issues: [], pulls: [], deployments: {}, aheadBy: 0, runs: [], failWith: null },
    repositoryRequests: [],
    codeFor(account, codeChallenge) {
      const code = `code-${++counter}`;
      codes.set(code, { account, challenge: codeChallenge });
      return code;
    },
    fetchImpl: (async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : input);
      const headers = new Headers(init?.headers);
      const json = (status: number, body: unknown) =>
        new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
      if (url.origin === SUPABASE_URL && url.pathname === "/auth/v1/token") {
        if (headers.get("apikey") !== "sb_publishable_test") return json(401, { message: "no api key" });
        if (url.searchParams.get("grant_type") !== "pkce") return json(400, { message: "unsupported grant" });
        const body = JSON.parse(String(init?.body)) as { auth_code: string; code_verifier: string };
        const pending = codes.get(body.auth_code);
        codes.delete(body.auth_code);
        if (!pending || challengeFor(body.code_verifier) !== pending.challenge) {
          return json(400, { message: "invalid flow state" });
        }
        const token = `gh-${++counter}`;
        tokens.set(token, pending.account);
        return json(200, { access_token: `sb-${counter}`, provider_token: token });
      }
      if (url.origin === SUPABASE_URL && url.pathname === "/auth/v1/logout") {
        providers.signedOutOfSupabase.push(headers.get("authorization") ?? "");
        return new Response(null, { status: 204 });
      }
      if (url.href === "https://api.github.com/user") {
        if (providers.githubDown) return json(503, {});
        const account = tokens.get((headers.get("authorization") ?? "").replace("Bearer ", ""));
        return account ? json(200, account) : json(401, { message: "Bad credentials" });
      }
      if (url.origin === "https://api.github.com") {
        providers.repositoryRequests.push(`${url.pathname}${url.search}`);
        if (providers.repository.failWith) return json(providers.repository.failWith, { message: "refused" });
        const answer = repositoryAnswer(providers.repository, url);
        return answer === null ? json(404, { message: "Not Found" }) : json(200, answer);
      }
      throw new Error(`unexpected request to ${url.href}`);
    }) as typeof fetch,
  };
  return providers;
}

export interface Running {
  origin: string;
  server: Server;
  providers: FakeProviders;
  db: Db;
  logs: string[];
  /** A browser with a cookie jar that never follows a redirect by itself. */
  browser(): Browser;
  stop(): Promise<void>;
}

interface Browser {
  get(path: string): Promise<Response>;
  post(path: string, form: Record<string, string>, headers?: Record<string, string>): Promise<Response>;
  cookies: Map<string, string>;
  /** Walks the whole sign-in for an account, as GitHub and Supabase would. */
  signIn(account: { id: number; login: string }): Promise<Response>;
}

export async function start(
  overrides: Partial<ConsoleConfig> & { db?: Db; now?: () => Date; backups?: boolean; copy?: AppOptions["copy"]; copyBlocked?: AppOptions["copyBlocked"] } = {},
): Promise<Running> {
  const { db: givenDb, now, backups = false, copy, copyBlocked, ...configOverrides } = overrides;
  const db = givenDb ?? (await testDatabase());
  const providers = fakeProviders();
  const logs: string[] = [];
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const config: ConsoleConfig = {
    publicUrl: origin,
    supabaseUrl: SUPABASE_URL,
    gcpProjectId: "console-test",
    allowlist: [OWNER],
    backupsBucket: null,
    release: "test-release",
    port: 0,
    ...configOverrides,
  };
  server.on(
    "request",
    createApp({
      config,
      secrets: { supabasePublishableKey: "sb_publishable_test" },
      db,
      databaseVerified: true,
      fetchImpl: providers.fetchImpl,
      font: Buffer.from("a font"),
      backups,
      ...(copy ? { copy } : {}),
      ...(copyBlocked ? { copyBlocked } : {}),
      now,
      log: (line) => logs.push(line),
    }),
  );

  const browser = (): Browser => {
    const cookies = new Map<string, string>();
    const remember = (response: Response) => {
      for (const header of response.headers.getSetCookie()) {
        const [pair = "", ...attributes] = header.split(";");
        const index = pair.indexOf("=");
        const name = pair.slice(0, index);
        const expired = attributes.some((attribute) => attribute.trim() === "Max-Age=0");
        if (expired) cookies.delete(name);
        else cookies.set(name, pair.slice(index + 1));
      }
      return response;
    };
    const cookieHeader = () => [...cookies].map(([name, value]) => `${name}=${value}`).join("; ");
    const self: Browser = {
      cookies,
      async get(path) {
        return remember(await fetch(origin + path, { redirect: "manual", headers: { Cookie: cookieHeader() } }));
      },
      async post(path, form, headers = { Origin: origin }) {
        return remember(
          await fetch(origin + path, {
            method: "POST",
            redirect: "manual",
            headers: { Cookie: cookieHeader(), "Content-Type": "application/x-www-form-urlencoded", ...headers },
            body: new URLSearchParams(form).toString(),
          }),
        );
      },
      async signIn(account) {
        const started = await self.get("/auth/login");
        const authorize = new URL(started.headers.get("location") ?? "");
        const code = providers.codeFor(account, authorize.searchParams.get("code_challenge") ?? "");
        return self.get(`/auth/callback?code=${code}`);
      },
    };
    return self;
  };

  return {
    origin,
    server,
    providers,
    db,
    logs,
    browser,
    async stop() {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      if (!givenDb) await db.close();
    },
  };
}
