import type { IncomingMessage, Server, ServerResponse } from "node:http";
import type { Socket } from "node:net";

/** How long a stopping process gives the calls in flight. Under systemd's TimeoutStopSec (20 s, console.service). */
export const DRAIN_MS = 8_000;

/** Work a request started and did not wait for (an @Claude's start, hub-http.ts), which a stopping process lets finish. */
const behind = new Set<Promise<unknown>>();

/**
 * Runs `work` after its request has been answered, and keeps it where a
 * drain waits for it (bounded by `limitMs`, like a request in flight). Its
 * failure is the caller's to record: here it is only let go.
 */
export function afterAnswer(work: () => Promise<unknown>): Promise<void> {
  const running = Promise.resolve()
    .then(work)
    .then(
      () => undefined,
      () => undefined,
    );
  behind.add(running);
  void running.finally(() => behind.delete(running));
  return running;
}

/** Settles once every piece of work started with `afterAnswer` has. */
export const behindSettled = () => Promise.all([...behind]).then(() => undefined);

export interface Drainable {
  /** Stops the server: see `drainable`. */
  drain(options: {
    /** Runs first: ends the open pages' streams, which would otherwise hold the server open. Each browser reconnects to the next process by itself. */
    before?: () => void;
    /** Runs once the last request is answered: closes the database. */
    after?: () => Promise<unknown>;
    exit: (code: number) => void;
    limitMs?: number;
  }): void;
}

/**
 * Makes a server stoppable the way a deploy needs (#6886): take no new
 * connection, let every request already in flight finish and be answered,
 * then exit. Call it when the server is made, so it sees every request.
 *
 * The listening socket closes at once, so the front door's next connection
 * is refused and Caddy holds that request until the new process listens
 * (Caddyfile.template, `lb_try_duration`). A connection with no request on
 * it is closed at once; one with a request in flight is answered with
 * `Connection: close` and then closed, so Caddy sends nothing more down a
 * connection this process is about to drop. Whatever is still open after
 * `limitMs` is cut off, answered or not: Caddy then answers that caller 502,
 * and a keyed write it was making is left `unknown` (tool-keys.ts). Calls
 * take well under a second when GitHub is well; one waiting on a slow
 * GitHub is the case this does not save.
 */
export function drainable(server: Server): Drainable {
  const inFlight = new Map<ServerResponse, Socket>();
  let draining = false;
  const lastOne = (response: ServerResponse, socket: Socket) => {
    if (!response.headersSent) response.shouldKeepAlive = false;
    // Already streaming (a page's live stream): close the connection once it ends. Node has let go of
    // `response.socket` by the time "finish" fires, so the socket is the one kept when the request came.
    else response.once("finish", () => socket.end());
  };
  server.on("request", (request: IncomingMessage, response: ServerResponse) => {
    const socket = request.socket;
    if (draining) lastOne(response, socket);
    inFlight.set(response, socket);
    response.once("close", () => inFlight.delete(response));
  });
  return {
    drain(options) {
      draining = true;
      options.before?.();
      server.close(() => {
        // An answer's start that a request left running is let finish before the database closes.
        void behindSettled()
          .then(() => options.after?.())
          .catch(() => {})
          .finally(() => options.exit(0));
      });
      for (const [response, socket] of inFlight) lastOne(response, socket);
      server.closeIdleConnections();
      setTimeout(() => options.exit(0), options.limitMs ?? DRAIN_MS).unref();
    },
  };
}
