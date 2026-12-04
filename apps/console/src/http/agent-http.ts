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

import { ZONE } from "../day.js";
import type { IncomingMessage, ServerResponse } from "node:http";

import {
  agentsSeen,
  approve,
  authorizationServer,
  callerFor,
  CALLS_KEPT_DAYS,
  calls,
  CONNECT_PATH,
  connections,
  createClients,
  doorSummary,
  endConnection,
  exchange,
  MCP_PATH,
  protectedResource,
  readConnect,
  readLabel,
  record,
  redirectAllowed,
  RESOURCE_METADATA_PATH,
  returnTo,
  SERVER_METADATA_PATH,
  TOKEN_PATH,
  type CallRecord,
  type Client,
  type ConnectRequest,
} from "../agent-door.js";
import { answerMcp, unreadable, type McpHost } from "../agent-mcp.js";
import { audit } from "../audit.js";
import { isAllowed, type ConsoleConfig } from "../config.js";
import type { Db } from "../db.js";
import type { Acts } from "../github-act.js";
import type { Session } from "../sessions.js";
import { AGENTS_SEEN_HOURS, agentsPage, connectPage, gatewayPage, nextLabel, parseCallFilter } from "./agent-pages.js";
import { cookie, parseCookies } from "./cookies.js";
import { messagePage, signInPage } from "./pages.js";
import type { Comments, Writing } from "./work-pages.js";

/** What the door needs of the server it sits in. */
export interface DoorHost {
  config: ConsoleConfig;
  db: Db;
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
}

/** The most a client may send in one message: an issue's body and room around it. */
const MAX_MESSAGE_BYTES = 256 * 1024;
const MAX_TOKEN_FORM_BYTES = 8_192;
/** How long the way back to `/connect` is remembered across a sign-in, and the longest request remembered. */
const NEXT_SECONDS = 600;
const NEXT_MOST = 2_400;

/** Midnight in the owner's time zone, for "today". */
function startOfDay(now: Date): Date {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: ZONE, hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(now);
  const [hours = 0, minutes = 0, seconds = 0] = parts.split(":").map(Number);
  return new Date(now.getTime() - (((hours % 24) * 60 + minutes) * 60 + seconds) * 1000 - now.getMilliseconds());
}

export function createDoor(host: DoorHost) {
  const { config, db, now, log, send } = host;
  const clients = createClients({ fetchImpl: host.fetchImpl, now });
  const NEXT_COOKIE = host.secure ? "__Host-console_next" : "console_next";
  const clearNext = cookie(NEXT_COOKIE, "", { maxAgeSeconds: 0, secure: host.secure });
  const json = (response: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) =>
    send(response, status, JSON.stringify(body), headers, "application/json");

  const mcpHost: McpHost = {
    db,
    release: config.release,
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
        acts: host.acts(),
        writing: host.writing,
        comments,
        commented: host.commented,
      };
    },
  };

  /** The address a call came from: the last one the front door wrote, which is the one it saw itself. */
  const sourceOf = (request: IncomingMessage) => {
    const forwarded = request.headers["x-forwarded-for"];
    const last = (Array.isArray(forwarded) ? forwarded.join(",") : (forwarded ?? "")).split(",").pop()?.trim();
    return last || request.socket.remoteAddress || null;
  };

  /** One row of the log. A log that cannot be written never fails the call it is about. */
  const keep = (call: CallRecord) => record(db, call, now()).catch((error: unknown) => log(JSON.stringify({ event: "call_not_logged", reason: (error as Error).message })));

  async function mcp(request: IncomingMessage, response: ServerResponse) {
    // No stream is offered and a session is not ended by its client, so a POST is all there is.
    if (request.method !== "POST") return send(response, 405, "", { Allow: "POST" }, "text/plain");
    const started = performance.now();
    const source = sourceOf(request);
    const took = () => performance.now() - started;
    const token = /^Bearer ([A-Za-z0-9_-]+)$/.exec(request.headers.authorization ?? "")?.[1];
    const found = token ? await callerFor(db, token, now()) : null;
    const caller = found && isAllowed(config, found.githubId) ? found : null;
    if (!caller) {
      const reason = !request.headers.authorization ? "no_token" : found ? "not_on_allowlist" : "bad_token";
      await keep({ caller: found, session: null, method: "request", outcome: "refused", reason, ms: took(), source });
      // The body was never read, so the connection cannot carry another request.
      return json(response, 401, { error: reason === "no_token" ? "unauthorized" : "invalid_token" }, {
        "WWW-Authenticate": `Bearer resource_metadata="${config.publicUrl}${RESOURCE_METADATA_PATH}"${reason === "no_token" ? "" : ', error="invalid_token"'}`,
        Connection: "close",
      });
    }
    let message: unknown;
    let answer;
    try {
      if (Number(request.headers["content-length"] ?? 0) > MAX_MESSAGE_BYTES) throw new RangeError("too large");
      message = JSON.parse((await host.readBody(request, MAX_MESSAGE_BYTES)).toString("utf8"));
    } catch (error) {
      answer = unreadable();
      if (!(error instanceof SyntaxError)) answer = { ...answer, status: 413, logged: { ...answer.logged, reason: "too_large" } };
    }
    const header = request.headers["mcp-session-id"];
    answer ??= await answerMcp(mcpHost, caller, typeof header === "string" ? header : undefined, message, now());
    await keep({ caller, session: answer.session, ...answer.logged, ms: took(), source });
    if (answer.body === null) return send(response, answer.status, "", {}, "text/plain");
    return json(response, answer.status, answer.body, {
      ...(answer.sessionId ? { "Mcp-Session-Id": answer.sessionId } : {}),
      ...(answer.status === 413 ? { Connection: "close" } : {}),
    });
  }

  async function token(request: IncomingMessage, response: ServerResponse) {
    if (request.method !== "POST") return send(response, 405, "", { Allow: "POST" }, "text/plain");
    const started = performance.now();
    const source = sourceOf(request);
    if (!(request.headers["content-type"] ?? "").startsWith("application/x-www-form-urlencoded") || Number(request.headers["content-length"] ?? 0) > MAX_TOKEN_FORM_BYTES) {
      await keep({ caller: null, session: null, method: "token", outcome: "invalid", reason: "unreadable", ms: performance.now() - started, source });
      return json(response, 400, { error: "invalid_request" }, { Connection: "close" });
    }
    const form = new URLSearchParams((await host.readBody(request, MAX_TOKEN_FORM_BYTES)).toString("utf8"));
    const answer = await exchange(db, form, (githubId) => isAllowed(config, githubId), now());
    await keep({ caller: answer.caller, session: null, method: "token", outcome: answer.status === 200 ? "ok" : "refused", reason: answer.reason, ms: performance.now() - started, source });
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
      if (!query || query.length > NEXT_MOST) return false;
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
      return { location: safe ? `${CONNECT_PATH}?${query}` : "/agents", cookies: [clearNext] };
    },

    /** The pages and forms of a signed-in person. True when the request was one of them and has been answered. */
    async signedIn(request: IncomingMessage, response: ServerResponse, url: URL, session: Session): Promise<boolean> {
      const path = url.pathname;
      const posting = request.method === "POST";
      if (path === "/agents" && !posting) {
        const since = new Date(now().getTime() - AGENTS_SEEN_HOURS * 3_600_000);
        send(response, 200, agentsPage(session, await agentsSeen(db, since), now()));
        return true;
      }
      if (path === "/settings/gateway" && !posting) {
        const filter = parseCallFilter(url.searchParams);
        const [open, summary, logged] = await Promise.all([connections(db), doorSummary(db, startOfDay(now())), calls(db, filter)]);
        send(response, 200, gatewayPage(session, { publicUrl: config.publicUrl, connections: open, summary, log: logged, filter, keptDays: CALLS_KEPT_DAYS, now: now() }));
        return true;
      }
      const ending = /^\/settings\/connections\/(\d{1,12})\/end$/.exec(path);
      if (ending && posting) {
        await host.requireCsrf(request, session);
        const id = Number(ending[1]);
        if (await endConnection(db, id, now())) await audit(db, "agent_connection_ended", session, { connection: id });
        host.redirect(response, "/settings/gateway");
        return true;
      }
      if (path !== CONNECT_PATH) return false;

      if (!posting) {
        const found = await asked(url.searchParams);
        if ("problem" in found) {
          send(response, 400, messagePage("Can't connect", found.problem), { "Set-Cookie": [clearNext] });
          return true;
        }
        const taken = (await connections(db)).filter((connection) => connection.login === session.login).map((connection) => connection.label);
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
      await audit(db, "agent_connected", session, { label, client: found.client.name });
      host.redirect(response, returnTo(found.request, config.publicUrl, { code }));
      return true;
    },
  };
}
