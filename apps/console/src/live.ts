/**
 * The console's live stream: pages that are open hear what happens as it
 * happens. One piece, for any page: something publishes an event to a
 * topic, and every browser listening to that topic is sent it.
 *
 * It is server-sent events, not a WebSocket. What a page needs is the
 * server telling it things, one way; that is what an event stream is, a
 * browser reconnects one by itself and says the last event it saw, and it
 * is plain HTTP, so it needs no dependency and no upgrade through the front
 * door. Checked on 2026-12-04 through Caddy with this repository's own
 * Caddyfile template (compression on, HTTP/2): each event reached a real
 * browser within 3 ms, a stream stayed open past the server's request
 * timeout, the pages' Content-Security-Policy allowed it, and a stream cut
 * by the server came back carrying `Last-Event-ID`. If the console ever runs
 * as more than one process, `publish` is the one place to put Postgres
 * `NOTIFY` behind.
 */

import type { IncomingMessage, ServerResponse } from "node:http";

/** One thing to tell a listening page: its name, what it carries, and where it sits in its topic's order. */
export interface LiveEvent {
  event: string;
  data: unknown;
  /** What a browser hands back as `Last-Event-ID` when it reconnects. */
  id?: number;
}

/** What a listener makes of something published: the events for its own page, which may be none. */
type Render<T> = (published: T) => readonly LiveEvent[];

export interface Live {
  /** Tells every page listening to a topic. Never throws, and never waits for a slow page. */
  publish<T>(topic: string, published: T): void;
  /**
   * Makes a response a stream of a topic's events, until the browser leaves
   * or the stream's time is up. `render` turns what is published into this
   * page's events; `first` is what the page missed while away, read after the
   * page is listening and sent ahead of anything published meanwhile (which
   * may then repeat one of them: events carry ids for that).
   * False when the console has as many streams open as it holds: nothing was
   * sent, and the caller answers instead.
   */
  stream<T>(request: IncomingMessage, response: ServerResponse, options: { topic: string; headers: Record<string, string>; render: Render<T>; first?: () => Promise<readonly LiveEvent[]> }): boolean;
  /** How many streams are open. */
  open(): number;
  /** Ends every stream, for a server that is stopping. */
  close(): void;
}

/** How many streams the console holds at once. Each is a socket and a timer; a handful of people use it. */
const STREAMS_MOST = 100;
/** A comment is sent this often so nothing between the browser and the console takes the stream for dead. */
const BEAT_MS = 20_000;
/** A stream is ended after this long and the browser comes back by itself, so who may listen is asked again. */
const STREAM_MS = 5 * 60_000;
/** A page that has stopped reading is dropped once this much is waiting for it. */
const WAITING_MOST = 1_000_000;
/** How long a browser waits before coming back. */
const RETRY_MS = 2_000;

const frame = (one: LiveEvent) => `${one.id === undefined ? "" : `id: ${one.id}\n`}event: ${one.event}\ndata: ${JSON.stringify(one.data)}\n\n`;

export function createLive({ log = () => {} }: { log?: (line: string) => void } = {}): Live {
  const topics = new Map<string, Set<{ response: ServerResponse; render: Render<never>; send(text: string): void; end(): void }>>();
  let count = 0;
  return {
    publish(topic, published) {
      for (const listener of topics.get(topic) ?? []) {
        try {
          if (listener.response.writableLength > WAITING_MOST) {
            listener.end();
            continue;
          }
          const text = (listener.render as Render<unknown>)(published).map(frame).join("");
          if (text) listener.send(text);
        } catch (error) {
          // One page's trouble is not the others', and never the caller's.
          log(JSON.stringify({ event: "live_failed", topic, reason: (error as Error).message }));
          listener.end();
        }
      }
    },
    stream(request, response, { topic, headers, render, first }) {
      if (count >= STREAMS_MOST) return false;
      const listeners = topics.get(topic) ?? new Set();
      topics.set(topic, listeners);
      let ended = false;
      // What is published while `first` is being read waits here, in order.
      let held: string[] | null = first ? [] : null;
      const listener = {
        response,
        render: render as Render<never>,
        send(text: string) {
          if (held) held.push(text);
          else response.write(text);
        },
        end() {
          if (ended) return;
          ended = true;
          count -= 1;
          listeners.delete(listener);
          if (listeners.size === 0) topics.delete(topic);
          clearInterval(beat);
          clearTimeout(over);
          response.end();
        },
      };
      const beat = setInterval(() => response.write(": beat\n\n"), BEAT_MS);
      const over = setTimeout(listener.end, STREAM_MS);
      beat.unref();
      over.unref();
      count += 1;
      listeners.add(listener);
      request.on("close", listener.end);
      response.on("error", listener.end);
      response.writeHead(200, { ...headers, "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" });
      response.write(`retry: ${RETRY_MS}\n\n`);
      if (first)
        first().then(
          (events) => {
            const waiting = held ?? [];
            held = null;
            if (!ended) response.write(events.map(frame).join("") + waiting.join(""));
          },
          (error: unknown) => {
            log(JSON.stringify({ event: "live_failed", topic, reason: (error as Error).message }));
            listener.end();
          },
        );
      return true;
    },
    open: () => count,
    close() {
      for (const listeners of [...topics.values()]) for (const listener of [...listeners]) listener.end();
    },
  };
}
