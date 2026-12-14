/**
 * The agent door's addresses: the two documents that tell Claude how to
 * sign in, the page where a person lets a Claude account in, the token
 * endpoint, the MCP endpoint itself, and the gateway page that shows what
 * came through. What each does is in agent-door.ts and agent-mcp.ts; this
 * is the HTTP around them, and the one place a call is written to the log.
 *
 * `/agent` and everything under it is served only to Anthropic's addresses
 * by the machine's front door (scripts/gcp/console/Caddyfile.template), so
 * the MCP and token endpoints are reached by Claude's servers and by nothing
 * else. The metadata documents and `/connect` are outside it: the first two
 * are public by design, and the third is a page for a person's browser,
 * behind the console's own sign-in.
 */

import type { ProviderReads } from "../tool-kit.js";
import { randomBytes } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";

import { done, NOTICES } from "./notice.js";

import {
  accountNames,
  approve,
  authorizationServer,
  callerFor,
  CODE_SECONDS,
  CONNECT_PATH,
  connections,
  createClients,
  endConnection,
  exchange,
  MCP_PATH,
  protectedResource,
  readConnect,
  readLabel,
  redirectAllowed,
  RESOURCE_METADATA_PATH,
  returnTo,
  SERVER_METADATA_PATH,
  TOKEN_PATH,
  type Client,
  type ConnectRequest,
} from "../agent-door.js";
import { answerMcp, broken, unread, unreadable, type McpAnswer, type McpHost } from "../agent-mcp.js";
import { audit } from "../audit.js";
import type { Live } from "../live.js";
import { isAllowed, type ConsoleConfig } from "../config.js";
import type { Db } from "../db.js";
import type { Acts } from "../github-act.js";
import type { Session } from "../sessions.js";
import type { Cards } from "../cards.js";
import type { StagingReader } from "../staging-read.js";
import type { TeamReads } from "../team-reads.js";
import type { Queue } from "../queue.js";
import type { Starts } from "../starts.js";
import { connectPage, connectedPage, nextLabel } from "./agent-pages.js";
import { createAgentViews } from "./agent-view-http.js";
import { createCallLog } from "./call-http.js";
import { cookie, parseCookies } from "./cookies.js";
import { setAccountMarks } from "./marks.js";
import { messagePage, signInPage } from "./pages.js";
import type { Comments, Writing } from "./work-pages.js";
import { GATEWAY_PATH, type GatewayAnswer, type Read } from "../../web/routes.js";

/** Where a person lands once a connection is made. */
const CONNECTED_PATH = `${CONNECT_PATH}/made`;

/** What the door needs of the server it sits in. */
/** Why End is refused on a connection that acts for someone else: it ends when they end it, or leave the allowlist. */
const NOT_YOURS = "This connection acts for someone else. It ends when they end it, or when they leave the allowlist.";

/** True when the connection is live and acts for someone other than `githubId`. */
async function liveForSomeoneElse(db: Db, id: number, githubId: number): Promise<boolean> {
  const { rows } = await db.query("select 1 from console.agent_connections where id = $1 and github_id <> $2 and revoked_at is null", [id, githubId]);
  return rows.length > 0;
}

export interface DoorHost {
  config: ConsoleConfig;
  db: Db;
  /** The keys the read tools read Sentry and PostHog with (tool-kit.ts `ProviderReads`, #7762); absent where the console holds none. */
  reads?: ProviderReads;
  now(): Date;
  log(line: string): void;
  fetchImpl: typeof fetch;
  /** True when the console is served over HTTPS. */
  secure: boolean;
  /** The policy every page is sent with; the connect page widens one part of it. */
  contentSecurityPolicy: string;
  send(response: ServerResponse, status: number, body: string, headers?: Record<string, string | string[]>, type?: string): void;
  redirect(response: ServerResponse, location: string, cookies?: string[]): void;
  readBody(request: IncomingMessage, limit: number): Promise<Buffer>;
  requireCsrf(request: IncomingMessage, session: Session, limit?: number): Promise<URLSearchParams>;
  writing(): Promise<Writing>;
  comments(number: number, total: number): Promise<Comments | null>;
  commented(number: number): void;
  acts(): Acts | null;
  /** The name written on what an account files or says. */
  askerName(account: { githubId: number; login: string }): Promise<string>;
  /** Starting agents (starts.ts), for the tools that do. */
  starts: Starts;
  /** The start queue (queue.ts), for the tools that start agents. */
  queue: Queue;
  /** Decision cards (cards.ts), for the tools that list and answer them. */
  cards: Cards;
  /** The reader of the staging database (staging-read.ts), or null while it is not set up. Asked on each use. */
  staging?: () => StagingReader | null;
  /** Beta Watch's reads of the app's databases (team-reads.ts, #7943). */
  team?: TeamReads;
  /** The stream open pages listen to. */
  live: Live;
  /** A React page's JSON read, kept until what it shows changes (server.ts `keptJson`): the Agents pages' (#7402). */
  keptJson(request: IncomingMessage, response: ServerResponse, read: Read, person: string, body: () => Promise<unknown>): Promise<void>;
  /** True when a request asks to be answered in JSON (server.ts), as the React pages' writes do. */
  wantsJson(request: IncomingMessage): boolean;
}

/** The most a client may send in one message: an issue's body and room around it. */
const MAX_MESSAGE_BYTES = 256 * 1024;
const MAX_TOKEN_FORM_BYTES = 8_192;
/** How long the way back to `/connect` is remembered across a sign-in. */
const NEXT_SECONDS = 600;
/**
 * The longest connect request taken, as it arrives in the address. One rule
 * whether or not the person is signed in yet, sized so the request fits the
 * cookie that carries it across a sign-in (3,200 characters once encoded).
 */
const CONNECT_MOST = 2_400;
const CONNECT_TOO_LONG = "That request is longer than the console takes. Start the connection again from Claude.";

export function createDoor(host: DoorHost) {
  const { config, db, now, log, send } = host;
  const clients = createClients({ fetchImpl: host.fetchImpl, now });
  const views = createAgentViews({ ...host, json: (response, status, body, headers = {}) => send(response, status, JSON.stringify(body), headers, "application/json") });
  const NEXT_COOKIE = host.secure ? "__Host-console_next" : "console_next";
  const clearNext = cookie(NEXT_COOKIE, "", { maxAgeSeconds: 0, secure: host.secure });
  const json = (response: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) =>
    send(response, status, JSON.stringify(body), headers, "application/json");

  const mcpHost: McpHost = {
    db,
    release: config.release,
    publicUrl: config.publicUrl,
    log,
    async context(caller, session, at) {
      // An item's comments as a page reads them, less the case where they could not be read.
      const comments = async (number: number, total: number) => {
        const read = await host.comments(number, total);
        return read && "comments" in read ? read : null;
      };
      return {
        db,
        caller,
        asker: { githubId: caller.githubId, login: caller.login, name: await host.askerName(caller), agent: caller.label },
        session,
        now: at,
        publicUrl: config.publicUrl,
        people: config.allowlist,
        acts: host.acts(),
        writing: host.writing,
        comments,
        commented: host.commented,
        starts: host.starts,
        queue: host.queue,
        cards: host.cards,
        staging: host.staging ?? (() => null),
        ...(host.team ? { team: host.team } : {}),
        ...(host.reads ? { reads: host.reads } : {}),
      };
    },
  };

  /** The address a call came from: the last one the front door wrote, which is the one it saw itself. */
  const sourceOf = (request: IncomingMessage) => {
    const forwarded = request.headers["x-forwarded-for"];
    const last = (Array.isArray(forwarded) ? forwarded.join(",") : (forwarded ?? "")).split(",").pop()?.trim();
    return last || request.socket.remoteAddress || null;
  };

  /** The log: every call is written through it, and its pages are served by it. */
  const callLog = createCallLog(host);
  const keep = callLog.keep;
  const agentOf = (request: IncomingMessage) => request.headers["user-agent"] ?? null;

  /** The reader's own word for a body past its limit (server.ts `readBody`), as opposed to a connection that broke. */
  const tooLarge = (error: unknown) => error instanceof RangeError || (error as { status?: unknown } | null)?.status === 413;
  const failed = (event: string, error: unknown) => log(JSON.stringify({ event, reason: (error as Error).message }));

  async function mcp(request: IncomingMessage, response: ServerResponse) {
    const started = performance.now();
    const source = sourceOf(request);
    const took = () => performance.now() - started;
    const userAgent = agentOf(request);
    const token = /^Bearer ([A-Za-z0-9_-]+)$/.exec(request.headers.authorization ?? "")?.[1];
    let found;
    try {
      found = token ? await callerFor(db, token, now()) : null;
    } catch (error) {
      // Who is calling could not be looked up. Said in JSON, as every answer here is, and still a row in the log.
      failed("door_failed", error);
      await keep({ caller: null, session: null, method: "request", outcome: "failed", reason: "error", ms: took(), source, status: 503, error: (error as Error).message, userAgent });
      return json(response, 503, { error: "temporarily_unavailable" }, { "Retry-After": "5", Connection: "close" });
    }
    const parts: { caller: number; read?: number; tool?: number } = { caller: took() };
    const caller = found && isAllowed(config, found.githubId) ? found : null;
    if (!caller) {
      const reason = !request.headers.authorization ? "no_token" : found ? "not_on_allowlist" : "bad_token";
      const error = reason === "no_token" ? "unauthorized" : "invalid_token";
      await keep({ caller: found, session: null, method: "request", outcome: "refused", reason, ms: took(), source, status: 401, answered: { error }, userAgent, parts });
      // The body was never read, so the connection cannot carry another request.
      return json(response, 401, { error }, {
        "WWW-Authenticate": `Bearer resource_metadata="${config.publicUrl}${RESOURCE_METADATA_PATH}"${reason === "no_token" ? "" : ', error="invalid_token"'}`,
        Connection: "close",
      });
    }
    // No stream is offered and a session is not ended by its client, so a POST is all there is.
    // A client asks for the stream as a matter of course, so this is logged and is not counted as a refusal.
    if (request.method !== "POST") {
      await keep({ caller, session: null, method: "request", outcome: "refused", reason: "not_post", ms: took(), source, status: 405, sent: { method: request.method }, userAgent, parts });
      return send(response, 405, "", { Allow: "POST" }, "text/plain");
    }
    let message: unknown;
    let answer: McpAnswer | undefined;
    let requestBytes: number | null = null;
    let fault: string | null = null;
    try {
      if (Number(request.headers["content-length"] ?? 0) > MAX_MESSAGE_BYTES) throw new RangeError("too large");
      const body = await host.readBody(request, MAX_MESSAGE_BYTES);
      requestBytes = body.length;
      parts.read = took() - parts.caller;
      message = JSON.parse(body.toString("utf8"));
    } catch (error) {
      answer = error instanceof SyntaxError ? unreadable() : unread(tooLarge(error));
      if (answer.logged.reason === "not_read") failed("body_not_read", error);
    }
    const header = request.headers["mcp-session-id"];
    try {
      answer ??= await answerMcp(mcpHost, caller, typeof header === "string" ? header : undefined, message, now());
    } catch (error) {
      failed("mcp_failed", error);
      fault = (error as Error).message;
      answer = broken(message);
    }
    const { toolMs, ...logged } = answer.logged;
    if (toolMs !== undefined) parts.tool = toolMs;
    await keep({
      caller,
      session: answer.session,
      ...logged,
      error: logged.error ?? fault,
      ms: took(),
      source,
      status: answer.status,
      requestBytes,
      responseBytes: answer.body === null ? 0 : Buffer.byteLength(JSON.stringify(answer.body)),
      userAgent,
      parts,
    });
    if (answer.body === null) return send(response, answer.status, "", {}, "text/plain");
    // A body that was not read whole leaves the connection unfit for another request.
    const unreadBody = answer.logged.reason === "too_large" || answer.logged.reason === "not_read";
    return json(response, answer.status, answer.body, {
      ...(answer.sessionId ? { "Mcp-Session-Id": answer.sessionId } : {}),
      ...(unreadBody ? { Connection: "close" } : {}),
    });
  }

  async function token(request: IncomingMessage, response: ServerResponse) {
    const started = performance.now();
    const source = sourceOf(request);
    const took = () => performance.now() - started;
    const userAgent = agentOf(request);
    const invalid = async (reason: string) => {
      await keep({ caller: null, session: null, method: "token", outcome: "invalid", reason, ms: took(), source, status: 400, answered: { error: "invalid_request" }, userAgent });
      return json(response, 400, { error: "invalid_request" }, { Connection: "close" });
    };
    if (request.method !== "POST") {
      await keep({ caller: null, session: null, method: "token", outcome: "refused", reason: "not_post", ms: took(), source, status: 405, userAgent });
      return send(response, 405, "", { Allow: "POST" }, "text/plain");
    }
    if (!(request.headers["content-type"] ?? "").startsWith("application/x-www-form-urlencoded")) return invalid("unreadable");
    if (Number(request.headers["content-length"] ?? 0) > MAX_TOKEN_FORM_BYTES) return invalid("too_large");
    let form: URLSearchParams;
    try {
      form = new URLSearchParams((await host.readBody(request, MAX_TOKEN_FORM_BYTES)).toString("utf8"));
    } catch (error) {
      // A body with no declared length that runs past the limit, or a connection that broke.
      if (!tooLarge(error)) failed("body_not_read", error);
      return invalid(tooLarge(error) ? "too_large" : "not_read");
    }
    let answer;
    try {
      answer = await exchange(db, form, (githubId) => isAllowed(config, githubId), now());
    } catch (error) {
      failed("token_failed", error);
      await keep({ caller: null, session: null, method: "token", outcome: "failed", reason: "error", ms: took(), source, status: 503, error: (error as Error).message, userAgent });
      return json(response, 503, { error: "temporarily_unavailable" }, { "Retry-After": "5" });
    }
    // Of the form, only the kind of grant is kept; of the answer, never a token.
    const granted = answer.status === 200;
    await keep({
      caller: answer.caller,
      session: null,
      method: "token",
      outcome: granted ? "ok" : "refused",
      reason: answer.reason,
      ms: took(),
      source,
      status: answer.status,
      sent: { grant_type: (form.get("grant_type") ?? "").slice(0, 40) },
      answered: granted ? { token_type: answer.body.token_type, expires_in: answer.body.expires_in, scope: answer.body.scope } : answer.body,
      userAgent,
    });
    return json(response, answer.status, answer.body, { Pragma: "no-cache" });
  }

  /** The request Claude made of `/connect`, with the client behind it, or the words for why it cannot be met. */
  async function asked(params: URLSearchParams): Promise<{ request: ConnectRequest; client: Client } | { problem: string }> {
    const request = readConnect(params, config.publicUrl);
    if ("problem" in request) return request;
    const client = await clients.find(request.clientId);
    // Never sent back to an address the client did not declare: the refusal is shown here instead.
    if (!client || !redirectAllowed(client, request.redirectUri)) return { problem: "That request does not come from Claude." };
    return { request, client };
  }

  /**
   * What a Connected page will show, kept from the moment a connection is
   * made until its page is opened once, and no longer than the code in it
   * lasts. The form's answer is a redirect to that page, so a reload or the
   * Back button asks for the page again and never sends the form again,
   * which would make a second code. Kept in memory: the code is stored
   * nowhere else in a form that can be read back, and a restart inside the
   * few seconds this lives leaves the person on the gateway page, where the
   * new connection shows.
   */
  const made = new Map<string, { githubId: number; client: Client; label: string; location: string; until: number }>();
  const MADE_AT_MOST = 50;

  /** The connect page is the one page whose form leads off the console: to the address the code goes back to. */
  const leadingTo = (request: ConnectRequest) => ({
    "Content-Security-Policy": host.contentSecurityPolicy.replace("form-action 'self'", `form-action 'self' ${new URL(request.redirectUri).origin}`),
  });

  return {
    /** The addresses that need no browser session. True when the request was one of them and has been answered. */
    async open(request: IncomingMessage, response: ServerResponse, path: string): Promise<boolean> {
      const reading = request.method === "GET" || request.method === "HEAD";
      if ((path === RESOURCE_METADATA_PATH || path === "/.well-known/oauth-protected-resource") && reading) {
        json(response, 200, protectedResource(config.publicUrl));
      } else if (path === SERVER_METADATA_PATH && reading) {
        json(response, 200, authorizationServer(config.publicUrl));
      } else if (path === MCP_PATH) {
        await mcp(request, response);
      } else if (path === TOKEN_PATH) {
        await token(request, response);
      } else if (path === "/agent" || path.startsWith("/agent/")) {
        send(response, 404, "", {}, "text/plain");
      } else return false;
      return true;
    },

    /**
     * Someone who is not signed in asked for the connect page: the way back
     * is kept in a cookie only this server reads, and they are shown the
     * door. True when that is what happened.
     */
    signedOut(request: IncomingMessage, response: ServerResponse, url: URL): boolean {
      if (url.pathname !== CONNECT_PATH || request.method !== "GET") return false;
      const query = url.search.slice(1);
      if (!query) return false;
      if (query.length > CONNECT_MOST) {
        send(response, 400, messagePage("Can't connect", CONNECT_TOO_LONG));
        return true;
      }
      send(response, 200, signInPage("Sign in to connect Claude."), {
        "Set-Cookie": [cookie(NEXT_COOKIE, Buffer.from(query, "utf8").toString("base64url"), { maxAgeSeconds: NEXT_SECONDS, secure: host.secure })],
      });
      return true;
    },

    /** Where a person goes after signing in: back to the connect page they came for, when there is one. */
    afterSignIn(request: IncomingMessage): { location: string; cookies: string[] } | null {
      const kept = parseCookies(request.headers.cookie).get(NEXT_COOKIE);
      if (!kept) return null;
      const query = /^[A-Za-z0-9_-]{1,3400}$/.test(kept) ? Buffer.from(kept, "base64url").toString("utf8") : "";
      // Only ever this console's own connect page, which checks all of it again.
      // eslint-disable-next-line no-control-regex
      const safe = query !== "" && !/[\u0000- \u007f]/.test(query);
      return { location: safe ? `${CONNECT_PATH}?${query}` : "/", cookies: [clearNext] };
    },

    /** The pages and forms of a signed-in person. True when the request was one of them and has been answered. */
    async signedIn(request: IncomingMessage, response: ServerResponse, url: URL, session: Session): Promise<boolean> {
      const path = url.pathname;
      const posting = request.method === "POST";
      // The Agents page and each agent's own page (agent-view-http.ts).
      if (await views.signedIn(request, response, url, session)) return true;
      if (!posting && (await callLog.signedIn(request, response, url, session))) return true;
      const ending = /^\/settings\/connections\/(\d{1,12})\/end$/.exec(path);
      if (ending && posting) {
        await host.requireCsrf(request, session);
        const id = Number(ending[1]);
        // A connection is ended by the person it acts for. Anyone else's stops when its person leaves the allowlist.
        const ended = await endConnection(db, id, session.githubId, now());
        if (ended) await audit(db, "agent_connection_ended", session, { connection: id });
        // The gateway's React page (#7403) asks in JSON and is told in place; a form without it lands on the gateway with the line.
        if (host.wantsJson(request)) {
          // Someone else's live connection is refused, never told it "already ended" while it still runs.
          if (!ended && (await liveForSomeoneElse(db, id, session.githubId))) {
            json(response, 403, { problem: NOT_YOURS } satisfies GatewayAnswer);
            return true;
          }
          // Accepted, with where it is: the same press received again is told it was done (once.ts), not run a second time.
          json(response, 202, { notice: ended ? NOTICES.connection_ended.done : NOTICES.connection_ended.again } satisfies GatewayAnswer, { Location: GATEWAY_PATH });
        } else host.redirect(response, done(GATEWAY_PATH, "connection_ended"));
        return true;
      }
      if (path === CONNECTED_PATH && !posting) {
        const key = url.searchParams.get("made") ?? "";
        const kept = made.get(key);
        // Shown once, to the person who made it, while its code still works. Anything else lands where the connection is listed.
        if (!kept || kept.githubId !== session.githubId || kept.until < now().getTime()) {
          host.redirect(response, "/settings/gateway");
          return true;
        }
        if (request.method === "GET") made.delete(key);
        send(response, 200, connectedPage(session, kept.client, kept.label, kept.location));
        return true;
      }
      if (path !== CONNECT_PATH) return false;

      if (!posting) {
        const found = url.search.length - 1 > CONNECT_MOST ? { problem: CONNECT_TOO_LONG } : await asked(url.searchParams);
        if ("problem" in found) {
          send(response, 400, messagePage("Can't connect", found.problem), { "Set-Cookie": [clearNext] });
          return true;
        }
        const taken = (await connections(db)).filter((connection) => connection.githubId === session.githubId).map((connection) => connection.label);
        send(response, 200, connectPage(session, found.client, found.request, { label: nextLabel(taken) }), { ...leadingTo(found.request), "Set-Cookie": [clearNext] });
        return true;
      }
      const form = await host.requireCsrf(request, session);
      const found = await asked(form);
      if ("problem" in found) {
        send(response, 400, messagePage("Can't connect", found.problem));
        return true;
      }
      if (form.get("decision") !== "connect") {
        await audit(db, "agent_connection_declined", session, { client: found.client.name });
        host.redirect(response, returnTo(found.request, config.publicUrl, { error: "access_denied" }));
        return true;
      }
      const label = readLabel(form.get("label") ?? "");
      if (!label) {
        const typed = { label: (form.get("label") ?? "").slice(0, 40), problem: "A name is up to 40 letters, numbers, spaces, dots and dashes, starting with a letter or a number." };
        send(response, 422, connectPage(session, found.client, found.request, typed), leadingTo(found.request));
        return true;
      }
      const code = await approve(db, session, label, found.client, found.request, now());
      // Its calls reach an open call log before any page is drawn again, so its mark is handed out now (marks.ts).
      setAccountMarks(await accountNames(db));
      await audit(db, "agent_connected", session, { label, client: found.client.name });
      // The person is told it was made before their browser goes back to Claude, on a page of its own (see `made`).
      const key = randomBytes(32).toString("base64url");
      for (const [old, kept] of made) if (kept.until < now().getTime() || made.size >= MADE_AT_MOST) made.delete(old);
      made.set(key, { githubId: session.githubId, client: found.client, label, location: returnTo(found.request, config.publicUrl, { code }), until: now().getTime() + CODE_SECONDS * 1000 });
      host.redirect(response, `${CONNECTED_PATH}?made=${key}`);
      return true;
    },
  };
}
