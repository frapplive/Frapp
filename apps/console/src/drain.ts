import type { Server, ServerResponse } from "node:http";

/** How long a stopping process gives the calls in flight. Under systemd's TimeoutStopSec (20 s, console.service). */
export const DRAIN_MS = 8_000;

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
 * `limitMs` is cut off: no request is allowed more than 30 seconds anyway.
 */
export function drainable(server: Server): Drainable {
  const inFlight = new Set<ServerResponse>();
  let draining = false;
  const lastOne = (response: ServerResponse) => {
    if (!response.headersSent) response.shouldKeepAlive = false;
    // Already streaming (a page's live stream): close the connection once it ends.
    else response.once("finish", () => response.socket?.end());
  };
  server.on("request", (_request, response: ServerResponse) => {
    if (draining) lastOne(response);
    inFlight.add(response);
    response.once("close", () => inFlight.delete(response));
  });
  return {
    drain(options) {
      draining = true;
      options.before?.();
      server.close(() => {
        void (options.after?.() ?? Promise.resolve())
          .catch(() => {})
          .finally(() => options.exit(0));
      });
      for (const response of inFlight) lastOne(response);
      server.closeIdleConnections();
      setTimeout(() => options.exit(0), options.limitMs ?? DRAIN_MS).unref();
    },
  };
}
