import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Sentry from "@sentry/react-native";
import { onlineManager } from "@tanstack/react-query";
import * as Application from "expo-application";
import * as Updates from "expo-updates";
import { AppState, type AppStateStatus } from "react-native";
import { randomClientId } from "@repo/api-sdk";
import {
  createRecorder,
  setRecorder,
} from "@repo/observability/identified-posthog";
import { isExpoGo } from "@/lib/expo-go";
import { isFirebaseTestLab } from "@/lib/test-lab";
import { runningUpdateProperties } from "@/lib/updates/running-update";

/** An app whose recorder broke works as ever, and says so once. */
const broken = (error: unknown) =>
  Sentry.captureException(error, {
    level: "warning",
    tags: { surface: "recorder" },
  });

/**
 * When the app's JavaScript began to run, by `performance.now()`: React Native
 * keeps no earlier moment of a launch. Its types leave this out.
 */
const startedAt = (): number | undefined =>
  (performance as { rnStartupTiming?: { startTime?: number | null } })
    .rnStartupTiming?.startTime ?? undefined;

/**
 * Starts this launch's recorder (`recorder.ts` in `@repo/observability`), which
 * keeps its rows in `AsyncStorage`. It hears here, not from a screen, that the
 * app left the front, or its connection went: signing in and setting up a
 * chapter are left mid-save too, and iOS may never run the app again.
 *
 * None on a Firebase Test Lab device: Google Play's robot is nobody's use of
 * Frapp.
 */
export function startRecorder(): void {
  if (isFirebaseTestLab()) return;
  try {
    const recorder = createRecorder({
      store: AsyncStorage,
      newId: randomClientId,
      // Expo Go's version is its own, not ours.
      version:
        (!isExpoGo() && Application.nativeApplicationVersion) || undefined,
      updateId: runningUpdateProperties(Updates).app_update_id,
      startedAt: startedAt(),
      onBroken: broken,
    });
    setRecorder(recorder);
    const moved = (state: AppStateStatus) => {
      if (state === "background") recorder.away();
      if (state === "active") recorder.back();
    };
    moved(AppState.currentState);
    AppState.addEventListener("change", (state) => {
      // Something is over the app, which hasn't gone: a permission prompt.
      // iOS starts an app in this state, with nothing over it.
      if (state === "inactive") recorder.covered();
      moved(state);
    });
    recorder.online(onlineManager.isOnline());
    onlineManager.subscribe(recorder.online);
  } catch (error) {
    broken(error);
  }
}
