import {
  messageTitleSuite,
  recordingTransport,
  synthetic,
  type SentEvent,
} from "@repo/observability/testing";
import { importSentryClientBuild } from "../../tests/inp-harness";
import { buildWebSentryOptions } from "./options";

/**
 * A message event is titled by its message (#8113), through the real browser
 * client and the app's own `beforeSend`. The cases are the shared suite's
 * (`packages/observability/testing/message-title-suite.ts`).
 */

messageTitleSuite("web", async (withAppHook) => {
  const Sentry = await importSentryClientBuild();
  const sent: SentEvent[] = [];
  const client = new Sentry.BrowserClient({
    ...buildWebSentryOptions("https://fixturekey@o0.ingest.example.invalid/1"),
    ...(withAppHook ? {} : { beforeSend: undefined }),
    integrations: [],
    stackParser: Sentry.defaultStackParser,
    transport: recordingTransport(sent),
  } as never);
  return {
    sent,
    captureStall(report) {
      const scope = new Sentry.Scope();
      scope.setFingerprint(report.fingerprint);
      scope.setTags(report.tags);
      client.captureMessage(
        report.message,
        "error",
        synthetic(report.message),
        scope,
      );
    },
    captureException(thrown) {
      client.captureException(thrown, synthetic(String(thrown)));
    },
    flush: () => client.flush(1000),
  };
});
