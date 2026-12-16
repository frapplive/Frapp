import { stallReport } from "@repo/observability";
import { describe, expect, it } from "vitest";
import { importSentryClientBuild } from "../../tests/inp-harness";
import { buildWebSentryOptions } from "./options";

/**
 * What a `captureMessage` event carries on the way out, through the real
 * browser client and the app's own `beforeSend` (#8113).
 *
 * Sentry titles an event that has an exception from that exception, and the
 * browser SDK's default `attachStacktrace` gives every message a typeless
 * synthetic one, so the stalled-screen alarm was titled `gate.onStall`. The
 * title is built from `message` once no exception is sent, which is what is
 * pinned here. A real error and a thrown string keep their stack.
 */

type Sent = {
  message?: string;
  exception?: { values?: { type?: string; stacktrace?: unknown }[] };
  fingerprint?: string[];
  tags?: Record<string, unknown>;
};

async function client(withAppHook = true) {
  const Sentry = await importSentryClientBuild();
  const sent: Sent[] = [];
  const options = buildWebSentryOptions(
    "https://fixturekey@o0.ingest.example.invalid/1",
  );
  const c = new Sentry.BrowserClient({
    ...options,
    ...(withAppHook ? {} : { beforeSend: undefined }),
    integrations: [],
    stackParser: Sentry.defaultStackParser,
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
  return { c, sent, Sentry };
}

/**
 * The hint `Sentry.captureMessage` and `Sentry.captureException` give the
 * client: a synthetic error to take the stack from when the SDK attaches one.
 */
const synthetic = (text: string) => ({ syntheticException: new Error(text) });

function captureStall(
  { c, Sentry }: Awaited<ReturnType<typeof client>>,
  report: ReturnType<typeof stallReport>,
) {
  // The shape `frapp/ui/content-ready.ts` sends: level, fingerprint, tags.
  const scope = new Sentry.Scope();
  scope.setFingerprint(report.fingerprint);
  scope.setTags(report.tags);
  c.captureMessage(report.message, "error", synthetic(report.message), scope);
}

const report = stallReport({
  to: "chat/channel",
  from: "chat/list",
  outcome: "loading",
  waitedMs: 5000,
  lateMs: 0,
  apiReads: 1,
});

describe("a message event's title fields (web)", () => {
  it("is sent a typeless synthetic exception by the SDK (the control)", async () => {
    const control = await client(false);
    captureStall(control, report);
    await control.c.flush(1000);

    const [event] = control.sent;
    expect(event!.exception?.values).toHaveLength(1);
    expect(event!.exception?.values?.[0]?.type).toBeUndefined();
    expect(event!.exception?.values?.[0]?.stacktrace).toBeDefined();
  });

  it("sends a stall report with its message and no synthetic exception", async () => {
    const app = await client();
    captureStall(app, report);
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
    const { c, sent } = await client();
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
