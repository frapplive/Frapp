import { describe, expect, it } from "vitest";
import { stallReport } from "../src/move-timer";

/**
 * The one suite both apps run through their real Sentry client and their own
 * `beforeSend` (#8113): `apps/web/lib/sentry/message-title.spec.ts` and
 * `apps/mobile/lib/sentry/message-title.spec.ts`. Each app passes a
 * {@link TitleClientFactory} that builds its SDK's client from the app's
 * shipped options and records what the transport is handed.
 *
 * Sentry titles an event that has an exception from that exception, and with
 * `attachStacktrace` on the SDK gives every message a typeless synthetic one,
 * so the stalled-screen alarm was titled `gate.onStall`. The title is built
 * from `message` once no exception is sent, which is what is pinned here. A
 * real error and a thrown string keep their stack.
 */

export type SentEvent = {
  message?: string;
  exception?: { values?: { type?: string; stacktrace?: unknown }[] };
  fingerprint?: string[];
  tags?: Record<string, unknown>;
};

/** What a spec needs from one client built from an app's options. */
interface TitleClient {
  /**
   * The shape the apps' stall reporters send: `captureMessage` at `error`
   * with the report's fingerprint and tags, and the synthetic error
   * `Sentry.captureMessage` hands the client.
   */
  captureStall(report: ReturnType<typeof stallReport>): void;
  /** `captureException` with the synthetic error the SDK's API hands it. */
  captureException(thrown: unknown): void;
  flush(): PromiseLike<unknown>;
  sent: SentEvent[];
}

/** `withAppHook: false` builds the client without the app's `beforeSend`. */
export type TitleClientFactory = (
  withAppHook: boolean,
) => TitleClient | Promise<TitleClient>;

/** A transport that keeps a copy of each event it is handed. */
export function recordingTransport(sent: SentEvent[]) {
  return () => ({
    send: async (envelope: unknown) => {
      const [, items] = envelope as [unknown, [{ type: string }, SentEvent][]];
      for (const [header, body] of items) {
        if (header.type === "event") sent.push(structuredClone(body));
      }
      return {};
    },
    flush: async () => true,
  });
}

/** The hint `Sentry.captureMessage` / `captureException` give the client. */
export const synthetic = (text: string) => ({
  syntheticException: new Error(text),
});

export function messageTitleSuite(app: string, build: TitleClientFactory) {
  const report = stallReport({
    to: "chat/channel",
    from: "chat/list",
    outcome: "loading",
    waitedMs: 5000,
    lateMs: 0,
    apiReads: 1,
    apiPending: 1,
    apiFailed: 0,
    fileReads: 0,
    filePending: 0,
    fileFailed: 0,
    cause: "network",
  });

  describe(`a message event's title fields (${app})`, () => {
    it("is sent a typeless synthetic exception by the SDK (the control)", async () => {
      const control = await build(false);
      control.captureStall(report);
      await control.flush();

      const [event] = control.sent;
      expect(event!.exception?.values).toHaveLength(1);
      expect(event!.exception?.values?.[0]?.type).toBeUndefined();
      expect(event!.exception?.values?.[0]?.stacktrace).toBeDefined();
    });

    it("sends a stall report with its message and no synthetic exception", async () => {
      const client = await build(true);
      client.captureStall(report);
      await client.flush();

      expect(client.sent).toHaveLength(1);
      const [event] = client.sent;
      expect(event!.message).toBe("Screen stalled on loading: chat/channel (network)");
      expect(event!.exception).toBeUndefined();
      expect(event!.fingerprint).toEqual(["screen-stall", "chat/channel"]);
      expect(event!.tags).toMatchObject({
        stall: "screen",
        "stall.screen": "chat/channel",
        "stall.waited_s": report.tags["stall.waited_s"],
      });
    });

    it("keeps a real error's and a thrown string's stack", async () => {
      const client = await build(true);
      client.captureException(new TypeError("broken"));
      client.captureException("plain string");
      await client.flush();

      expect(client.sent).toHaveLength(2);
      for (const event of client.sent) {
        expect(event.exception?.values?.[0]?.type).toBeTruthy();
        expect(event.exception?.values?.[0]?.stacktrace).toBeDefined();
      }
    });
  });
}
