import * as Sentry from "@sentry/nextjs";
import type { RecorderDevice } from "@repo/hooks/recorder-controller";
import { reportRecorder } from "@repo/hooks/recorder-report";
import type { RecorderHost } from "@repo/hooks/recorder-runtime";
import {
  createRecorderStore,
  type RecorderKeyValue,
} from "@repo/hooks/recorder-store";

/** `localStorage`, whose refusals (blocked, full) come back as rejections. */
const storage: RecorderKeyValue = {
  getAllKeys: async () => Object.keys(localStorage),
  getItem: async (key) => localStorage.getItem(key),
  setItem: async (key, value) => localStorage.setItem(key, value),
  removeItem: async (key) => localStorage.removeItem(key),
};

/** Where this browser remembers its recordings (the audio is `audio-store.ts`). */
export const browserRecorderStore = createRecorderStore(storage);

/** A browser, as the shared recorder runs in it (`useRecorderRuntime`, #8011). */
export const browserRecorder: RecorderHost = {
  platform: "web",
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  store: browserRecorderStore,
  notes: storage,
  report: (report) =>
    reportRecorder(report, {
      addBreadcrumb: Sentry.addBreadcrumb,
      captureException: Sentry.captureException,
      captureMessage: Sentry.captureMessage,
    }),
  // Never `away`: a tab behind another one keeps running, and records on.
  watchScreen: (listener) => {
    const shown = () => {
      if (document.visibilityState === "visible") listener("back");
    };
    document.addEventListener("visibilitychange", shown);
    return () => document.removeEventListener("visibilitychange", shown);
  },
};

/**
 * Loads the code for the microphone and the kept audio, and hands back the way
 * to open them. In two steps because a tab may be handed the recorder with no
 * connection, by one that just ended a recording there: opening it then needs
 * nothing more from the network.
 */
export async function loadBrowserDevice(): Promise<
  () => Promise<RecorderDevice>
> {
  const [{ createBrowserDevice }, { openAudioStore }] = await Promise.all([
    import("./browser-device"),
    import("./audio-store"),
  ]);
  return async () => createBrowserDevice(await openAudioStore());
}
