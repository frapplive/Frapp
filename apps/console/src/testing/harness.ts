import { randomBytes } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";

import { PGlite, type Transaction } from "@electric-sql/pglite";

import type { ConsoleConfig } from "../config.js";
import type { Db } from "../db.js";
import { challengeFor } from "../auth/pkce.js";
import type { GithubApp } from "../github-app.js";
import type { WebAssets } from "../http/app-shell.js";
import { createApp, type AppOptions } from "../http/server.js";
import { migrate, readMigrations } from "../migrate.js";
import { behindSettled } from "../drain.js";

/** What a test's App is beyond its reads, when the test is not about writing: granted read alone, and refusing every write. */
export const READ_ONLY: Pick<GithubApp, "send" | "allowed" | "login"> = {
  send: () => Promise.reject(new Error("This test's App does not write.")),
  allowed: () => Promise.resolve({ issues: "read" }),
  login: () => "frapp-console[bot]",
};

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

/**
 * The console's migrations applied once per test worker, kept as a data
 * directory each test's database starts from (#7688). Starting a PGlite and
 * replaying every migration cost about two seconds a test, and the suite's
 * four hundred database tests ran past CI's limit; a copy of a migrated
 * database starts in about a quarter of a second, with the same rows.
 */
let migrated: Promise<Blob> | null = null;

function migratedDataDir(): Promise<Blob> {
  migrated ??= (async () => {
    const pglite = new PGlite();
    await migrate(dbOf(pglite), readMigrations(MIGRATIONS));
    const dataDir = await pglite.dumpDataDir("none");
    await pglite.close();
    return dataDir;
  })();
  // A failed template is not kept, so the next test tries again and reports its own error.
  migrated.catch(() => {
    migrated = null;
  });
  return migrated;
}

/** A PGlite as the console's `Db`, its transactions included. */
function dbOf(pglite: PGlite): Db {
  return wrap(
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
}

/** A real Postgres, in this process, with the console's migrations applied. */
export async function testDatabase(): Promise<Db> {
  return dbOf(new PGlite({ loadDataDir: await migratedDataDir() }));
}

/** The session's token in the first form on a page that has one. */
/** The session's token in a page: a server page's form field, or the meta a React page's shell carries (src/http/app-shell.ts). */
export const csrfOf = (html: string) => /name="csrf" value="([^"]+)"/.exec(html)?.[1] ?? /name="console-csrf" content="([^"]+)"/.exec(html)?.[1] ?? "";

/** The text of a page with its tags taken out, so a test reads what a person would. */
export const textOf = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");

/**
 * Gives a connection what signing in leaves it: an unspent refresh token
 * (agent-door.ts), so starts.ts `accountFlag` does not call its account signed
 * out. Only the hash is kept, as there.
 */
export async function signedIn(db: Db, connectionId: number, until = new Date("2099-01-01T00:00:00Z")): Promise<void> {
  const hash = randomBytes(32);
  await db.query("insert into console.agent_tokens (token_hash, family, connection_id, kind, expires_at) values ($1, $1, $2, 'refresh', $3)", [hash, connectionId, until]);
}

/** A stand-in for the React pages' bundle, so no spec needs a build. */
export const WEB: WebAssets = {
  script: { path: "/assets/app-TESTHASH.js", body: Buffer.from("// the pages' script") },
  style: { path: "/assets/app-TESTHASH.css", body: Buffer.from("/* the pages' styles */") },
};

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
  /** Every request made to GitHub's repository endpoints, as path and query. */
  repositoryRequests: string[];
  /** What Anthropic serves at an address: a client's description of itself, by its URL. */
  documents: Map<string, unknown>;
}

/** An open incident as GitHub lists it; the Health page reads nothing else of an issue. */
interface FakeIssue {
  number: number;
  title: string;
  labels?: string[];
  updatedAt?: string;
}

interface FakeRepository {
  issues: FakeIssue[];
  /** Newest first, by environment. An id is made up from the place when left out; `status` is its newest status, a success when left out. */
  deployments: Record<string, { id?: number; sha: string; created_at: string; status?: { state: string; log_url?: string | null; target_url?: string | null } }[]>;
  aheadBy: number;
  runs: { head_sha: string; status: string; conclusion: string | null; updated_at: string }[];
  /** Answers every repository request with this status instead, as when the hourly limit is used up. */
  failWith: number | null;
}

const REPO = "/repos/frapplive/Frapp";

/** GitHub's answer for one repository request, or null when the path is not one the Health page reads. */
function repositoryAnswer(repository: FakeRepository, url: URL): unknown {
  const path = url.pathname;
  const query = url.searchParams;
  if (path === `${REPO}/issues`) {
    return repository.issues
      .filter((issue) => (issue.labels ?? []).includes(query.get("labels") ?? ""))
      .map((issue) => ({ number: issue.number, title: issue.title, updated_at: issue.updatedAt ?? "2026-12-04T11:00:00Z" }));
  }
  const deployments = Object.entries(repository.deployments).flatMap(([env, list]) => list.map((one, index) => ({ env, ...one, id: one.id ?? (env === "staging" ? 1000 : 2000) + index })));
  if (path === `${REPO}/deployments`) return deployments.filter((one) => one.env === (query.get("environment") ?? "")).slice(0, Number(query.get("per_page") ?? 30)).map(({ id, sha, created_at }) => ({ id, sha, created_at }));
  const statuses = /^\/repos\/frapplive\/Frapp\/deployments\/(\d+)\/statuses$/.exec(path);
  if (statuses) {
    const one = deployments.find((deploy) => deploy.id === Number(statuses[1]));
    return one ? [one.status ?? { state: "success" }] : [];
  }
  if (path.startsWith(`${REPO}/compare/`)) return { ahead_by: repository.aheadBy };
  if (path === `${REPO}/actions/workflows/ci.yml/runs`) return { workflow_runs: repository.runs.slice(0, 1) };
  return null;
}

/** Supabase Auth's two endpoints and GitHub's `/user`, as the console sees them. */
function fakeProviders(fetchFor?: (url: URL, init?: RequestInit) => Response | null): FakeProviders {
  const codes = new Map<string, { account: { id: number; login: string }; challenge: string }>();
  const tokens = new Map<string, { id: number; login: string }>();
  let counter = 0;
  const providers: FakeProviders = {
    signedOutOfSupabase: [],
    githubDown: false,
    repository: { issues: [], deployments: {}, aheadBy: 0, runs: [], failWith: null },
    repositoryRequests: [],
    documents: new Map(),
    codeFor(account, codeChallenge) {
      const code = `code-${++counter}`;
      codes.set(code, { account, challenge: codeChallenge });
      return code;
    },
    fetchImpl: (async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : input);
      // A test's own provider (Sentry, PostHog) answers first.
      const own = fetchFor?.(url, init);
      if (own) return own;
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
      if (url.hostname === "claude.ai" || url.hostname === "claude.com") {
        return providers.documents.has(url.href) ? json(200, providers.documents.get(url.href)) : json(404, {});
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

export interface Browser {
  get(path: string, headers?: Record<string, string>): Promise<Response>;
  post(path: string, form: Record<string, string>, headers?: Record<string, string>): Promise<Response>;
  cookies: Map<string, string>;
  /** Walks the whole sign-in for an account, as GitHub and Supabase would. */
  signIn(account: { id: number; login: string }): Promise<Response>;
  /** The signed-in session's token, read from Settings' shell, which every person can open. */
  csrf(): Promise<string>;
}

export async function start(
  overrides: Partial<ConsoleConfig> & { db?: Db; now?: () => Date; backups?: boolean; copy?: AppOptions["copy"]; copyBlocked?: AppOptions["copyBlocked"]; githubState?: AppOptions["githubState"]; fire?: AppOptions["fire"]; startKey?: AppOptions["startKey"]; live?: AppOptions["live"]; manager?: AppOptions["manager"]; sentry?: AppOptions["sentry"]; sentryBlocked?: AppOptions["sentryBlocked"]; sentrySource?: AppOptions["sentrySource"]; sentryToken?: AppOptions["sentryToken"]; vercelSource?: AppOptions["vercelSource"]; connectionKey?: AppOptions["connectionKey"]; connectionsChanged?: AppOptions["connectionsChanged"]; fetchFor?: (url: URL, init?: RequestInit) => Response | null; keptMs?: number; savedState?: boolean; github?: AppOptions["github"]; timings?: AppOptions["timings"]; web?: AppOptions["web"]; runQueue?: AppOptions["runQueue"]; cli?: AppOptions["cli"] } = {},
): Promise<Running> {
  const { db: givenDb, now, backups = false, copy, copyBlocked, githubState, fire, startKey, live, manager, sentry, sentryBlocked, sentrySource, sentryToken, vercelSource, connectionKey, connectionsChanged, fetchFor, keptMs = 0, savedState = false, github, timings, web = WEB, runQueue, cli, ...configOverrides } = overrides;
  const db = givenDb ?? (await testDatabase());
  const providers = fakeProviders(fetchFor);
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
      web,
      backups,
      ...(copy ? { copy } : {}),
      ...(copyBlocked ? { copyBlocked } : {}),
      ...(githubState ? { githubState } : {}),
      ...(fire ? { fire } : {}),
      ...(startKey ? { startKey } : {}),
      ...(live ? { live } : {}),
      ...(runQueue ? { runQueue } : {}),
      ...(cli ? { cli } : {}),
      ...(manager ? { manager } : {}),
      ...(sentry ? { sentry } : {}),
      ...(sentryBlocked ? { sentryBlocked } : {}),
      ...(sentrySource ? { sentrySource } : {}),
      ...(sentryToken ? { sentryToken } : {}),
      ...(vercelSource ? { vercelSource } : {}),
      ...(connectionKey ? { connectionKey } : {}),
      ...(connectionsChanged ? { connectionsChanged } : {}),
      ...(github ? { github } : {}),
      ...(timings ? { timings } : {}),
      now,
      log: (line) => logs.push(line),
      // Tests write the database behind the console's back, which no announcement follows: nothing is kept and no state is saved,
      // unless a test about the cache or the saved state turns them on.
      keptMs,
      savedState,
      roundTripEveryMs: 0,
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
      async get(path, headers = {}) {
        return remember(await fetch(origin + path, { redirect: "manual", headers: { ...headers, Cookie: cookieHeader() } }));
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
      async csrf() {
        return csrfOf(await (await self.get("/settings")).text());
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
      // A stream a failed test left open would hold the server's close for ever.
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      // Work a request left running behind its answer (drain.ts) finishes before the database closes, as on a deploy.
      await behindSettled();
      if (!givenDb) await db.close();
    },
  };
}

/** One event a stream sent. */
export interface Heard {
  event: string;
  data: unknown;
  at: number;
}

/**
 * Listens to one of the console's event streams as a signed-in browser
 * would. `next` waits for the next event of a name, and gives up after
 * `ms` with null, which is how a test says that nothing was sent.
 */
export async function listen(origin: string, browser: Browser, path: string) {
  const response = await fetch(origin + path, { redirect: "manual", headers: { Cookie: [...browser.cookies].map(([name, value]) => `${name}=${value}`).join("; ") } });
  const reader = response.body?.getReader();
  const heard: Heard[] = [];
  let text = "";
  let reading: Promise<void> | null = null;
  const pump = () =>
    (reading ??= (async () => {
      if (!reader) return;
      const { value, done } = await reader.read();
      reading = null;
      if (done) throw new Error("the stream ended");
      text += new TextDecoder().decode(value);
      let end: number;
      while ((end = text.indexOf("\n\n")) >= 0) {
        const frame = text.slice(0, end);
        text = text.slice(end + 2);
        const event = /^event: (.*)$/m.exec(frame)?.[1];
        const data = /^data: (.*)$/m.exec(frame)?.[1];
        if (event && data !== undefined) heard.push({ event, data: JSON.parse(data) as unknown, at: performance.now() });
      }
    })());
  return {
    response,
    /** The next event called `event`, or null when none came within `ms`. */
    async next(event: string, ms = 2_000): Promise<Heard | null> {
      const until = performance.now() + ms;
      for (;;) {
        const index = heard.findIndex((one) => one.event === event);
        if (index >= 0) return heard.splice(index, 1)[0] ?? null;
        const left = until - performance.now();
        if (left <= 0) return null;
        let timer: NodeJS.Timeout | undefined;
        await Promise.race([pump(), new Promise((resolve) => (timer = setTimeout(resolve, left)))]).finally(() => clearTimeout(timer));
      }
    },
    /** Forgets whatever was sent until the stream has been quiet for `ms`. */
    async drop(ms = 300) {
      for (;;) {
        heard.splice(0);
        let timer: NodeJS.Timeout | undefined;
        const quiet = await Promise.race([pump().then(() => false), new Promise<boolean>((resolve) => (timer = setTimeout(() => resolve(true), ms)))]).finally(() => clearTimeout(timer));
        if (quiet && heard.length === 0) return;
      }
    },
    close: () => reader?.cancel().catch(() => {}),
  };
}
