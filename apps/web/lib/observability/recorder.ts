import * as Sentry from "@sentry/nextjs";
import { randomClientId } from "@repo/api-sdk";
import {
  createRecorder,
  setRecorder,
} from "@repo/observability/identified-posthog";
import { webBuild } from "@/lib/sentry/options";

/** An app whose recorder broke works as ever, and says so once. */
const broken = (error: unknown) =>
  Sentry.captureException(error, {
    level: "warning",
    tags: { surface: "recorder" },
  });

/**
 * Starts this page's recorder (`recorder.ts` in `@repo/observability`), which
 * keeps its rows in `localStorage`. It hears here, not from a screen, that the
 * tab was hidden or shown, or its connection went: a page outside the shell is
 * left mid-save too, and a hidden tab may never run again.
 */
export function startRecorder(): void {
  try {
    const recorder = createRecorder({
      store: {
        getAllKeys: () => Object.keys(localStorage),
        getItem: (key) => localStorage.getItem(key),
        setItem: (key, value) => localStorage.setItem(key, value),
        removeItem: (key) => localStorage.removeItem(key),
      },
      newId: randomClientId,
      version: webBuild(),
      // The page's own clock starts as the member goes to it.
      startedAt: 0,
      onBroken: broken,
    });
    setRecorder(recorder);
    const seen = () =>
      document.visibilityState === "hidden" ? recorder.away() : recorder.back();
    // A tab can be opened behind the one in front.
    seen();
    document.addEventListener("visibilitychange", seen);
    const connected = () => recorder.online(navigator.onLine);
    connected();
    window.addEventListener("online", connected);
    window.addEventListener("offline", connected);
  } catch (error) {
    broken(error);
  }
}
