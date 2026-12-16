import {
  messageTitleSuite,
  recordingTransport,
  synthetic,
  type SentEvent,
} from "@repo/observability/testing";
import { ReactNativeClient } from "@sentry/react-native/dist/js/client";
import { vi } from "vitest";
import { sdkCore } from "@/test/sentry-native-sync";
import { buildMobileSentryOptions } from "./options";

/**
 * A message event is titled by its message (#8113), through the real React
 * Native client and the app's own `beforeSend`. The cases are the shared
 * suite's (`packages/observability/testing/message-title-suite.ts`).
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

/** The parts of the SDK's own `@sentry/core` this spec uses. */
const core = sdkCore as unknown as {
  createStackParser(...parsers: unknown[]): unknown;
  nodeStackLineParser(): unknown;
  Scope: new () => {
    setFingerprint(fingerprint: string[]): void;
    setTags(tags: Record<string, string>): void;
  };
};

messageTitleSuite("phone", (withAppHook) => {
  const sent: SentEvent[] = [];
  const client = new ReactNativeClient({
    ...buildMobileSentryOptions(
      "https://examplepublickey@o0.ingest.sentry.io/0",
    ),
    ...(withAppHook ? {} : { beforeSend: undefined }),
    attachStacktrace: true,
    enableNative: false,
    integrations: [],
    stackParser: core.createStackParser(core.nodeStackLineParser()),
    transport: recordingTransport(sent),
  } as never);
  return {
    sent,
    captureStall(report) {
      const scope = new core.Scope();
      scope.setFingerprint(report.fingerprint);
      scope.setTags(report.tags);
      client.captureMessage(
        report.message,
        "error",
        synthetic(report.message),
        scope as never,
      );
    },
    captureException(thrown) {
      client.captureException(thrown, synthetic(String(thrown)));
    },
    flush: () => client.flush(1000),
  };
});
