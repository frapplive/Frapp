import { stallReport } from "@repo/observability";
import { ReactNativeClient } from "@sentry/react-native/dist/js/client";
import { describe, expect, it, vi } from "vitest";
import { sdkCore } from "@/test/sentry-native-sync";
import { buildMobileSentryOptions } from "./options";

/**
 * What a `captureMessage` event carries on the way out, through the real
 * React Native client and the app's own `beforeSend` (#8113).
 *
 * Sentry titles an event that has an exception from that exception.
 * `@sentry/react-native` turns `attachStacktrace` on (`sdk.js`), which gives
 * every message a typeless synthetic exception, so a stall report would be
 * titled by its top frame's function, as the web one was (`gate.onStall`).
 * The title is built from `message` once no exception is sent, which is
 * what is pinned here. A real error and a thrown string keep their stack.
 *
 * `attachStacktrace: true` is set here by hand because `Sentry.init`
 * (`sdk.js`) is what sets it, and its index cannot load under vitest;
 * re-check `sdk.js` when bumping `@sentry/react-native`.
 */

vi.mock("@sentry/react-native/dist/js/utils/rnlibraries", async () =>
  (await import("@/test/sentry-native-sync")).rnLibrariesModule(),
);
vi.mock("@sentry/react-native/dist/js/wrapper", () => ({
  NATIVE: { enableNative: false },
}));

type Sent = {
  message?: string;
  exception?: { values?: { type?: string; stacktrace?: unknown }[] };
  fingerprint?: string[];
  tags?: Record<string, unknown>;
};

const DSN = "https://examplepublickey@o0.ingest.sentry.io/0";

const stackParser = sdkCore as unknown as {
  createStackParser(...parsers: unknown[]): unknown;
  nodeStackLineParser(): unknown;
};

function client(withAppHook = true) {
  const sent: Sent[] = [];
  const options = buildMobileSentryOptions(DSN);
  const c = new ReactNativeClient({
    ...options,
    ...(withAppHook ? {} : { beforeSend: undefined }),
    attachStacktrace: true,
    enableNative: false,
    integrations: [],
    stackParser: stackParser.createStackParser(
      stackParser.nodeStackLineParser(),
    ),
    transport: () => ({
      send: async (envelope: unknown) => {
        const [, items] = envelope as [unknown, [{ type: string }, Sent][]];
        for (const [header, body] of items) {
          if (header.type === "event") sent.push(structuredClone(body));
        }
        return {};
      },
      flush: async () => true,
    }),
  } as never);
  return { c, sent };
}

/** The hint `Sentry.captureMessage` / `captureException` give the client. */
const synthetic = (text: string) => ({ syntheticException: new Error(text) });

const report = stallReport({
  to: "chat/channel",
  from: "chat/list",
  outcome: "loading",
  waitedMs: 5000,
  lateMs: 0,
  apiReads: 1,
});

function captureStall(c: ReactNativeClient) {
  // The shape `frapp/ui/content-ready.ts` sends: level, fingerprint, tags.
  const scope = new (
    sdkCore as unknown as {
      Scope: new () => {
        setFingerprint(f: string[]): void;
        setTags(t: Record<string, string>): void;
      };
    }
  ).Scope();
  scope.setFingerprint(report.fingerprint);
  scope.setTags(report.tags);
  c.captureMessage(
    report.message,
    "error",
    synthetic(report.message),
    scope as never,
  );
}

describe("a message event's title fields (phone)", () => {
  it("is sent a typeless synthetic exception by the SDK (the control)", async () => {
    const control = client(false);
    captureStall(control.c);
    await control.c.flush(1000);

    const [event] = control.sent;
    expect(event!.exception?.values).toHaveLength(1);
    expect(event!.exception?.values?.[0]?.type).toBeUndefined();
    expect(event!.exception?.values?.[0]?.stacktrace).toBeDefined();
  });

  it("sends a stall report with its message and no synthetic exception", async () => {
    const app = client();
    captureStall(app.c);
    await app.c.flush(1000);

    expect(app.sent).toHaveLength(1);
    const [event] = app.sent;
    expect(event!.message).toBe("Screen stalled on loading: chat/channel");
    expect(event!.exception).toBeUndefined();
    expect(event!.fingerprint).toEqual(["screen-stall", "chat/channel"]);
    expect(event!.tags).toMatchObject({
      stall: "screen",
      "stall.screen": "chat/channel",
      "stall.waited_s": report.tags["stall.waited_s"],
    });
  });

  it("keeps a real error's and a thrown string's stack", async () => {
    const { c, sent } = client();
    c.captureException(new TypeError("broken"), synthetic("broken"));
    c.captureException("plain string", synthetic("plain string"));
    await c.flush(1000);

    expect(sent).toHaveLength(2);
    for (const event of sent) {
      expect(event.exception?.values?.[0]?.type).toBeTruthy();
      expect(event.exception?.values?.[0]?.stacktrace).toBeDefined();
    }
  });
});
