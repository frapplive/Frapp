/**
 * The agent door: who a Claude session is when it calls the console. The row
 * written for every call is call-log.ts.
 *
 * A Claude account is let in by a person. They add the console to Claude as
 * a connector; Claude sends them to `/connect`, which is the console's own
 * page behind the console's own sign-in and allowlist; they give the
 * connection a name ("Account A") and approve it. That is OAuth 2.1 with
 * PKCE, in the shape Claude's connector documentation asks for
 * (claude.com/docs/connectors/building/authentication, read 2026-12-04): a
 * `401` that names the metadata, the two metadata documents, an
 * authorization page, and a token endpoint whose refresh tokens are traded
 * for new ones.
 *
 * There is no open registration. A client is either one of Claude's own
 * Client ID Metadata Documents, which are read from Anthropic's addresses
 * and nowhere else, or the one client id registered here, whose only
 * redirect addresses are Claude's. So nothing but Claude can be handed a
 * code, whoever approves it.
 *
 * Every token is kept as its sha256 only. An agent acts as the person who
 * approved its connection, for as long as that person is on the allowlist
 * and the connection has not been ended.
 */

import { createHash, randomBytes } from "node:crypto";

import type { Actor } from "./audit.js";
import { challengeFor } from "./auth/pkce.js";
import { CALLS_KEPT_DAYS, sweepCalls } from "./call-log.js";
import { withdrawAsked } from "./card-answers.js";
import type { Db } from "./db.js";

export const MCP_PATH = "/agent/mcp";
export const TOKEN_PATH = "/agent/token";
export const CONNECT_PATH = "/connect";
/** What a person types as the client id when Claude's own description of itself is not used. */
export const REGISTERED_CLIENT = "frapp-console";
const SCOPE = "console";
/** Where Claude's hosted apps receive a code. The second is where the first is said to be moving. */
const CLAUDE_CALLBACKS: readonly string[] = ["https://claude.ai/api/mcp/auth_callback", "https://claude.com/api/mcp/auth_callback"];
/** The only hosts a client's description of itself is read from. */
const CLIENT_HOSTS: ReadonlySet<string> = new Set(["claude.ai", "claude.com"]);

export const CODE_SECONDS = 300;
const ACCESS_SECONDS = 3600;
const REFRESH_DAYS = 60;
/** A refresh token already traded still works this long, for a client whose first try got no answer. */
const REFRESH_GRACE_SECONDS = 120;
const CLIENT_FRESH_MS = 3_600_000;
const CLIENT_BYTES = 64 * 1024;

const hash = (token: string) => createHash("sha256").update(token).digest();
const fresh = () => randomBytes(32).toString("base64url");
const isToken = (value: string) => /^[A-Za-z0-9_-]{43}$/.test(value);
/** A PKCE verifier as RFC 7636 allows one: a client makes its own, and may use every unreserved character. */
const isVerifier = (value: string) => /^[A-Za-z0-9._~-]{43,128}$/.test(value);

const resourceOf = (publicUrl: string) => `${publicUrl}${MCP_PATH}`;
/** Where RFC 9728 puts a resource's metadata: the well-known part goes before the resource's own path. */
export const RESOURCE_METADATA_PATH = `/.well-known/oauth-protected-resource${MCP_PATH}`;
export const SERVER_METADATA_PATH = "/.well-known/oauth-authorization-server";

export function protectedResource(publicUrl: string) {
  return {
    resource: resourceOf(publicUrl),
    authorization_servers: [publicUrl],
    scopes_supported: [SCOPE],
    bearer_methods_supported: ["header"],
    resource_name: "Frapp Console",
  };
}

export function authorizationServer(publicUrl: string) {
  return {
    issuer: publicUrl,
    authorization_endpoint: `${publicUrl}${CONNECT_PATH}`,
    token_endpoint: `${publicUrl}${TOKEN_PATH}`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    // Claude picks its metadata document over registering itself when it sees these two together.
    token_endpoint_auth_methods_supported: ["none"],
    client_id_metadata_document_supported: true,
    scopes_supported: [SCOPE],
    authorization_response_iss_parameter_supported: true,
  };
}

// ── Clients ──────────────────────────────────────────────────────────────────

export interface Client {
  id: string;
  name: string;
  redirectUris: readonly string[];
}

const isLoopback = (url: URL) => url.protocol === "http:" && (url.hostname === "localhost" || url.hostname === "127.0.0.1");

/** A redirect address is one the client declared, to the letter; a loopback address may differ in its port (RFC 8252). */
export function redirectAllowed(client: Client, redirectUri: string): boolean {
  if (client.redirectUris.includes(redirectUri)) return true;
  let asked: URL;
  try {
    asked = new URL(redirectUri);
  } catch {
    return false;
  }
  if (!isLoopback(asked)) return false;
  return client.redirectUris.some((declared) => {
    try {
      const url = new URL(declared);
      return isLoopback(url) && url.hostname === asked.hostname && url.pathname === asked.pathname && !asked.search && !asked.hash;
    } catch {
      return false;
    }
  });
}

export interface Clients {
  /** The client behind an id, or null when it is not one the console lets in. */
  find(clientId: string): Promise<Client | null>;
}

export function createClients({ fetchImpl = fetch, now = () => new Date() }: { fetchImpl?: typeof fetch; now?: () => Date } = {}): Clients {
  const kept = new Map<string, { at: number; client: Client }>();
  return {
    async find(clientId) {
      if (clientId === REGISTERED_CLIENT) return { id: clientId, name: "Claude", redirectUris: CLAUDE_CALLBACKS };
      let url: URL;
      try {
        url = new URL(clientId);
      } catch {
        return null;
      }
      // A document's address is its id, so it has a path and nothing after it, and it is one of Anthropic's.
      if (url.protocol !== "https:" || !CLIENT_HOSTS.has(url.hostname) || url.port || url.username || url.pathname === "/" || url.search || url.hash) return null;
      const before = kept.get(clientId);
      if (before && now().getTime() - before.at < CLIENT_FRESH_MS) return before.client;
      let document: { client_id?: unknown; client_name?: unknown; redirect_uris?: unknown };
      try {
        const response = await fetchImpl(clientId, { headers: { Accept: "application/json" }, redirect: "error", signal: AbortSignal.timeout(5_000) });
        if (!response.ok) return null;
        const text = await response.text();
        if (text.length > CLIENT_BYTES) return null;
        document = JSON.parse(text) as typeof document;
      } catch {
        return null;
      }
      const uris = document.redirect_uris;
      if (document.client_id !== clientId || !Array.isArray(uris) || uris.length === 0 || uris.length > 20 || !uris.every((uri) => typeof uri === "string")) return null;
      const name = typeof document.client_name === "string" && document.client_name.trim() ? document.client_name.trim().slice(0, 80) : url.hostname;
      const client: Client = { id: clientId, name, redirectUris: uris as string[] };
      kept.set(clientId, { at: now().getTime(), client });
      return client;
    },
  };
}

// ── Letting a connection in ──────────────────────────────────────────────────

/** What Claude asks of the authorization page. */
export interface ConnectRequest {
  clientId: string;
  redirectUri: string;
  state: string;
  challenge: string;
}

/** Reads an authorization request, or says what is wrong with it in words for the page. */
export function readConnect(params: URLSearchParams, publicUrl: string): ConnectRequest | { problem: string } {
  const value = (name: string) => params.get(name) ?? "";
  if (value("response_type") !== "code") return { problem: "That request does not ask for a code." };
  if (value("code_challenge_method") !== "S256" || !isToken(value("code_challenge"))) return { problem: "That request carries no S256 challenge." };
  if (!value("client_id") || value("client_id").length > 300) return { problem: "That request names no client." };
  if (!value("redirect_uri") || value("redirect_uri").length > 500) return { problem: "That request names no address to return to." };
  if (value("state").length > 1_500) return { problem: "That request's state is too long." };
  const resource = value("resource");
  if (resource && resource !== resourceOf(publicUrl)) return { problem: "That request is for another server." };
  return { clientId: value("client_id"), redirectUri: value("redirect_uri"), state: value("state"), challenge: value("code_challenge") };
}

/** A connection's name: what the person calls the Claude account behind it. */
export function readLabel(text: string): string | null {
  const label = text.replace(/\s+/g, " ").trim();
  // No underscore: the name is written inside a comment's signature, which Markdown closes with one.
  return /^[A-Za-z0-9][A-Za-z0-9 .-]{0,39}$/.test(label) ? label : null;
}

/** Where the person's browser goes next: back to Claude with a code, or with the reason there is none. */
export function returnTo(request: ConnectRequest, publicUrl: string, answer: { code: string } | { error: string }): string {
  const url = new URL(request.redirectUri);
  for (const [name, value] of Object.entries(answer)) url.searchParams.set(name, value);
  if (request.state) url.searchParams.set("state", request.state);
  url.searchParams.set("iss", publicUrl);
  return url.toString();
}

/**
 * The person approved: the connection exists from here, and the code that
 * Claude trades for its tokens is returned. Approving the same name for the
 * same client again is the same connection, signed in afresh.
 */
export async function approve(db: Db, actor: Actor, label: string, client: Client, request: ConnectRequest, now = new Date()): Promise<string> {
  const code = fresh();
  await db.transaction(async (tx) => {
    const { rows: before } = await tx.query<{ id: string | number }>(
      "select id from console.agent_connections where github_id = $1 and label = $2 and client_id = $3 and revoked_at is null order by id desc limit 1",
      [actor.githubId, label, client.id],
    );
    let id = before[0]?.id;
    if (id === undefined) {
      const { rows } = await tx.query<{ id: string | number }>(
        "insert into console.agent_connections (github_id, github_login, label, client_id, client_name, created_at) values ($1, $2, $3, $4, $5, $6) returning id",
        [actor.githubId, actor.login, label, client.id, client.name, now],
      );
      id = rows[0]?.id;
    }
    // The code starts a family: every token traded down from it carries the code's hash.
    await tx.query("insert into console.agent_tokens (token_hash, family, connection_id, kind, detail, created_at, expires_at) values ($1, $1, $2, 'code', $3::jsonb, $4, $5)", [
      hash(code),
      id,
      JSON.stringify({ challenge: request.challenge, redirect_uri: request.redirectUri, client_id: request.clientId }),
      now,
      new Date(now.getTime() + CODE_SECONDS * 1000),
    ]);
  });
  return code;
}

/** Who is behind a token: the connection, and the person it acts for. */
export interface Caller extends Actor {
  connectionId: number;
  label: string;
}

interface CallerRow {
  connection_id: string | number;
  github_id: string | number;
  github_login: string;
  label: string;
}
const toCaller = (row: CallerRow): Caller => ({ connectionId: Number(row.connection_id), githubId: Number(row.github_id), login: row.github_login, label: row.label });

/** What the token endpoint answers, and what the call log says of it. */
export interface TokenAnswer {
  status: number;
  body: Record<string, string | number>;
  caller: Caller | null;
  reason: string | null;
}

const refusedGrant = (error: string, reason: string, caller: Caller | null = null, status = 400): TokenAnswer => ({ status, body: { error }, caller, reason });

async function pair(db: Db, caller: Caller, family: Buffer, now: Date): Promise<TokenAnswer> {
  const access = fresh();
  const refresh = fresh();
  await db.query(
    "insert into console.agent_tokens (token_hash, family, connection_id, kind, created_at, expires_at) values ($1, $7, $3, 'access', $4, $5), ($2, $7, $3, 'refresh', $4, $6)",
    [hash(access), hash(refresh), caller.connectionId, now, new Date(now.getTime() + ACCESS_SECONDS * 1000), new Date(now.getTime() + REFRESH_DAYS * 86_400_000), family],
  );
  return {
    status: 200,
    body: { access_token: access, token_type: "Bearer", expires_in: ACCESS_SECONDS, refresh_token: refresh, scope: SCOPE },
    caller,
    reason: null,
  };
}

/**
 * The token endpoint. A code is traded once, by whoever holds the verifier
 * its challenge was made from, for the client and address it was given to. A
 * refresh token is traded for a new pair. Either is refused once the
 * connection is ended or its person is off the allowlist.
 *
 * A refresh token is spent by its first trade. For two minutes after, the
 * same token is still taken, for a client whose first try got no answer
 * (the leeway other OAuth servers give a retried request). Past that, a
 * spent token coming back means two holders have it, and which is the
 * thief cannot be told: every token traded down from the same sign-in is
 * removed, so both stop, and the person connects again.
 */
export async function exchange(db: Db, form: URLSearchParams, allowed: (githubId: number) => boolean, now = new Date()): Promise<TokenAnswer> {
  const value = (name: string) => form.get(name) ?? "";
  const grant = value("grant_type");
  if (grant !== "authorization_code" && grant !== "refresh_token") return refusedGrant("unsupported_grant_type", "grant_type");
  const presented = grant === "authorization_code" ? value("code") : value("refresh_token");
  if (!isToken(presented)) return refusedGrant("invalid_grant", "unreadable");

  let row: (CallerRow & { family: Buffer; detail: { challenge?: string; redirect_uri?: string; client_id?: string }; revoked_at: unknown }) | undefined;
  if (grant === "authorization_code") {
    ({
      rows: [row],
    } = await db.query(
      "update console.agent_tokens t set used_at = $2 from console.agent_connections c " +
        "where t.token_hash = $1 and t.kind = 'code' and t.used_at is null and t.expires_at > $2 and c.id = t.connection_id " +
        "returning t.connection_id, t.family, t.detail, c.github_id, c.github_login, c.label, c.revoked_at",
      [hash(presented), now],
    ));
  } else {
    ({
      rows: [row],
    } = await db.query(
      "update console.agent_tokens t set used_at = coalesce(t.used_at, $2) from console.agent_connections c " +
        "where t.token_hash = $1 and t.kind = 'refresh' and t.expires_at > $2 and (t.used_at is null or t.used_at > $3) and c.id = t.connection_id " +
        "returning t.connection_id, t.family, t.detail, c.github_id, c.github_login, c.label, c.revoked_at",
      [hash(presented), now, new Date(now.getTime() - REFRESH_GRACE_SECONDS * 1000)],
    ));
    if (!row) {
      // Spent, and past its leeway: the whole family goes.
      const { rows: spent } = await db.query<CallerRow>(
        "with spent as (select t.family, t.connection_id from console.agent_tokens t where t.token_hash = $1 and t.kind = 'refresh' and t.used_at is not null), " +
          "gone as (delete from console.agent_tokens t using spent where t.family = spent.family) " +
          "select c.id as connection_id, c.github_id, c.github_login, c.label from spent join console.agent_connections c on c.id = spent.connection_id",
        [hash(presented)],
      );
      if (spent[0]) return refusedGrant("invalid_grant", "reused", toCaller(spent[0]));
    }
  }
  if (!row) return refusedGrant("invalid_grant", grant === "authorization_code" ? "code" : "refresh_token");
  const caller = toCaller(row);
  if (row.revoked_at) return refusedGrant("invalid_grant", "ended", caller);
  if (!allowed(caller.githubId)) return refusedGrant("invalid_grant", "not_on_allowlist", caller);
  if (grant === "authorization_code") {
    const verifier = value("code_verifier");
    if (!isVerifier(verifier) || challengeFor(verifier) !== row.detail.challenge) return refusedGrant("invalid_grant", "verifier", caller);
    // OAuth 2.1 no longer asks for the redirect address here (the verifier does its job), so it is checked only when sent.
    if (value("client_id") !== row.detail.client_id || (form.has("redirect_uri") && value("redirect_uri") !== row.detail.redirect_uri)) return refusedGrant("invalid_grant", "client", caller);
  }
  return pair(db, caller, row.family, now);
}

/** The caller behind a bearer token, or null. Says nothing about the allowlist: the caller of this checks it. */
export async function callerFor(db: Db, token: string, now = new Date()): Promise<Caller | null> {
  if (!isToken(token)) return null;
  const { rows } = await db.query<CallerRow>(
    "select t.connection_id, c.github_id, c.github_login, c.label from console.agent_tokens t join console.agent_connections c on c.id = t.connection_id " +
      "where t.token_hash = $1 and t.kind = 'access' and t.expires_at > $2 and c.revoked_at is null",
    [hash(token), now],
  );
  const row = rows[0];
  if (!row) return null;
  // Once a minute is enough to say a connection is in use.
  await db.query("update console.agent_connections set last_used_at = $2 where id = $1 and (last_used_at is null or last_used_at < $3)", [
    row.connection_id,
    now,
    new Date(now.getTime() - 60_000),
  ]);
  return toCaller(row);
}

export interface Connection {
  id: number;
  githubId: number;
  login: string;
  label: string;
  clientName: string;
  createdAt: Date;
  lastUsedAt: Date | null;
}

/** The connections that can still come in, newest first. */
export async function connections(db: Db): Promise<Connection[]> {
  const { rows } = await db.query<{ id: string | number; github_id: string | number; github_login: string; label: string; client_name: string | null; created_at: Date | string; last_used_at: Date | string | null }>(
    "select id, github_id, github_login, label, client_name, created_at, last_used_at from console.agent_connections where revoked_at is null order by id desc",
  );
  return rows.map((row) => ({
    id: Number(row.id),
    githubId: Number(row.github_id),
    login: row.github_login,
    label: row.label,
    clientName: row.client_name ?? "Claude",
    createdAt: new Date(row.created_at),
    lastUsedAt: row.last_used_at ? new Date(row.last_used_at) : null,
  }));
}

/**
 * The names of the connected accounts, in the order their marks are handed
 * out (http/marks.ts): by the first connection each name ever had, ended or
 * not. So an account keeps its mark when a newer one connects, and when its
 * own oldest connection is ended while another of its is still open.
 */
export async function accountNames(db: Db): Promise<string[]> {
  const { rows } = await db.query<{ label: string }>("select label from console.agent_connections group by label having bool_or(revoked_at is null) order by min(id)");
  return rows.map((row) => row.label);
}

/**
 * Ends a connection: its tokens are gone, so its next call is refused. Only
 * the person it acts for ends it. True when there was one of theirs to end.
 */
export async function endConnection(db: Db, id: number, githubId: number, now = new Date()): Promise<boolean> {
  return db.transaction(async (tx) => {
    const { rows } = await tx.query("update console.agent_connections set revoked_at = $3 where id = $1 and github_id = $2 and revoked_at is null returning id", [id, githubId, now]);
    if (rows.length === 0) return false;
    await tx.query("delete from console.agent_tokens where connection_id = $1", [id]);
    return true;
  });
}

// ── Sessions ─────────────────────────────────────────────────────────────────

/** How far along an agent says it is. `limit_hit`: its account reached a usage limit and it stopped (usage.ts). */
export const CHECK_IN_STATES = ["starting", "working", "blocked", "waiting_for_review", "done", "limit_hit"] as const;
type CheckInState = (typeof CHECK_IN_STATES)[number];

/** One MCP session, and what its agent last said it is working on. */
export interface AgentSession {
  id: string;
  clientName: string | null;
  clientVersion: string | null;
  /** The protocol version the session agreed. */
  protocol: string | null;
  workingOn: number | null;
  branch: string | null;
  sessionLink: string | null;
  state: string | null;
}

export async function openSession(
  db: Db,
  caller: Caller,
  client: { name: string | null; version: string | null; protocol: string },
  now = new Date(),
): Promise<string> {
  const id = fresh();
  await db.query(
    "insert into console.agent_sessions (id, connection_id, client_name, client_version, protocol_version, started_at, last_seen_at) values ($1, $2, $3, $4, $5, $6, $6)",
    [id, caller.connectionId, client.name, client.version, client.protocol, now],
  );
  return id;
}

/** The session a call names, when it is this connection's. One a client made up, or another connection's, is no session. */
export async function sessionFor(db: Db, caller: Caller, id: string | undefined, now = new Date()): Promise<AgentSession | null> {
  if (!id || !isToken(id)) return null;
  const { rows } = await db.query<{ id: string; client_name: string | null; client_version: string | null; protocol_version: string | null; working_on: number | null; branch: string | null; session_link: string | null; state: string | null }>(
    "update console.agent_sessions set last_seen_at = $3 where id = $1 and connection_id = $2 returning id, client_name, client_version, protocol_version, working_on, branch, session_link, state",
    [id, caller.connectionId, now],
  );
  const row = rows[0];
  return row ? { id: row.id, clientName: row.client_name, clientVersion: row.client_version, protocol: row.protocol_version, workingOn: row.working_on, branch: row.branch, sessionLink: row.session_link, state: row.state } : null;
}

/** The most a check-in's note holds (migrations/0010). */
export const NOTE_MOST = 200;
/** The longest model name a check-in keeps, and its shape (#7129): "claude-opus-5-5". */
export const MODEL_MOST = 80;
export const MODEL_SHAPE = /^[A-Za-z0-9][\w.\-:@ [\]]{0,79}$/;
/** The most parts a plan's step report counts, and the longest name of one (migrations/0044). */
export const STEPS_MOST = 99;
export const STEP_NAME_MOST = 80;

export interface CheckIn {
  issue: number | null;
  branch: string | null;
  sessionLink: string | null;
  state: CheckInState;
  /** One line on what it waits for, shown after "Blocked". */
  note?: string | null;
  /** The model it says it runs on (#7129); a check-in without one keeps the one said before. */
  model?: string | null;
  /**
   * Which part of its plan it is on (#7467; Paul, 2026-12-10): "step 3 of 6", with a few words naming it. A check-in without
   * one keeps the one said before while it stays on the same issue; a move to another issue clears it.
   */
  step?: { at: number; of: number; name: string | null } | null;
}

export async function checkIn(db: Db, sessionId: string, said: CheckIn, now = new Date()): Promise<void> {
  // A check-in on the same issue that leaves out the branch or the link keeps the ones it gave before: the last
  // "waiting for review" usually names neither, and the branch is what ties the session to its pull request.
  // A session told its account is at its limit checks in with that alone, as the saved prompt says: it keeps the issue it was
  // on, so the start queue still knows whose slot its stop frees (#7196).
  const on = "coalesce($2::int, case when $5::text = 'limit_hit' then working_on end)";
  await db.query(
    `update console.agent_sessions set branch = case when $3::text is null and working_on is not distinct from ${on} then branch else $3::text end, ` +
      `session_link = case when $4::text is null and working_on is not distinct from ${on} then session_link else $4::text end, ` +
      `step = case when $9::smallint is not null then $9::smallint when working_on is not distinct from ${on} then step end, ` +
      `steps = case when $9::smallint is not null then $10::smallint when working_on is not distinct from ${on} then steps end, ` +
      `step_name = case when $9::smallint is not null then $11::text when working_on is not distinct from ${on} then step_name end, ` +
      `working_on = ${on}, state = $5, checked_in_at = $6, note = $7, model = coalesce($8::text, model) where id = $1`,
    [
    sessionId,
    said.issue,
    said.branch,
    said.sessionLink,
    said.state,
    now,
    said.note ?? null,
    said.model ?? null,
    said.step?.at ?? null,
    said.step?.of ?? null,
    said.step?.name ?? null,
    ],
  );
  // A session done with its work has no question left for a person (#6887).
  if (said.state === "done") await withdrawAsked(db, sessionId);
  // A check-in whose link names the Claude session a start made has taken that start (#7087, facts.ts `notPickingUp`), in its own account only.
  if (said.sessionLink) {
    await db.query(
      "update console.agent_starts s set taken_at = $3 where s.taken_at is null and s.outcome = 'started' and s.session_id is not null and s.created_at > $4 and strpos($2::text, s.session_id) > 0 " +
        "and exists (select 1 from console.agent_sessions g join console.agent_connections k on k.id = g.connection_id where g.id = $1 and k.github_id = s.account_github_id and k.label = s.account_label)",
      [sessionId, said.sessionLink, now, new Date(now.getTime() - 86_400_000)],
    );
  }
}

// ── Who is at work ───────────────────────────────────────────────────────────

/** An agent as the Agents page shows it: a session that has called lately. */
export interface SeenAgent extends AgentSession {
  /** The title of what it is working on, where the copy holds it. */
  title: string | null;
  /** The account its connection acts for: the id is who it is, the login only what it was called when it connected. */
  githubId: number;
  login: string;
  label: string;
  lastSeenAt: Date;
  checkedInAt: Date | null;
  /** The one line its last check-in gave, if any. */
  note: string | null;
  startedAt: Date;
}

/**
 * `of` narrows it in the query to one person's sessions in the given check-in states, so a long
 * window is not cut short by other people's sessions.
 */
export async function agentsSeen(db: Db, since: Date, limit = 100, of?: { githubId: number; states: readonly string[] }): Promise<SeenAgent[]> {
  const { rows } = await db.query<{
    id: string;
    client_name: string | null;
    client_version: string | null;
    protocol_version: string | null;
    working_on: number | null;
    branch: string | null;
    session_link: string | null;
    state: string | null;
    last_seen_at: Date | string;
    checked_in_at: Date | string | null;
    github_id: number | string;
    github_login: string;
    label: string;
    title: string | null;
    note: string | null;
    started_at: Date | string;
  }>(
    "select s.id, s.client_name, s.client_version, s.protocol_version, s.working_on, s.branch, s.session_link, s.state, s.last_seen_at, s.checked_in_at, s.note, s.started_at, c.github_id, c.github_login, c.label, i.title " +
      "from console.agent_sessions s join console.agent_connections c on c.id = s.connection_id left join console.github_items i on i.number = s.working_on " +
      // A session that only ever said hello is a client looking at the tool list, not an agent at work.
      "where s.last_seen_at >= $1 and exists (select 1 from console.agent_calls k where k.session_id = s.id and k.method = 'tools/call') " +
      (of ? "and c.github_id = $3 and s.state = any($4::text[]) " : "") +
      "order by s.last_seen_at desc limit $2",
    of ? [since, limit, of.githubId, [...of.states]] : [since, limit],
  );
  return rows.map((row) => ({
    id: row.id,
    clientName: row.client_name,
    clientVersion: row.client_version,
    protocol: row.protocol_version,
    workingOn: row.working_on,
    branch: row.branch,
    sessionLink: row.session_link,
    state: row.state,
    title: row.title,
    githubId: Number(row.github_id),
    login: row.github_login,
    label: row.label,
    lastSeenAt: new Date(row.last_seen_at),
    checkedInAt: row.checked_in_at ? new Date(row.checked_in_at) : null,
    note: row.note,
    startedAt: new Date(row.started_at),
  }));
}

/** Removes what has ended: spent and expired tokens, approvals nobody finished, and the log past its keep. */
export async function sweepDoor(db: Db, now = new Date()): Promise<void> {
  const old = new Date(now.getTime() - CALLS_KEPT_DAYS * 86_400_000);
  await db.query("delete from console.agent_tokens where expires_at <= $1", [now]);
  await db.query(
    "delete from console.agent_connections c where c.last_used_at is null and c.created_at < $1 and not exists (select 1 from console.agent_tokens t where t.connection_id = c.id)",
    [new Date(now.getTime() - 86_400_000)],
  );
  await sweepCalls(db, now);
  await db.query("delete from console.agent_sessions where last_seen_at < $1", [old]);
}
