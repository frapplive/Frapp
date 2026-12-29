"use client";

import { useEffect, useState } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { carryOver } from "@repo/chat-core/carry-over";
import { timing } from "@repo/theme/tokens";
import {
  captureUiEvent,
  whenCaptureOpens,
} from "@repo/observability/identified-posthog";
import { createQuietReload } from "./quiet-reload";
import {
  noteReload,
  noteTriedVersion,
  type ReloadNote,
  takeReloadNote,
  triedVersion,
} from "./reload-note";
import { somethingToLose } from "./something-to-lose";
import { RUNNING_VERSION, servedVersion } from "./version";
import { webMoveTimer } from "../ui/content-ready";

const reloadPage = () => window.location.reload();

/** Loads `version` in place of this one, with the reason and what goes along. */
function loadVersion(
  version: string,
  note: Parameters<typeof noteReload>[0],
  reload = reloadPage,
): void {
  noteTriedVersion(version);
  noteReload(note);
  carryOver();
  reload();
}

/**
 * Loads the new version when it is what took a page's code away, and says
 * whether it did. Not over something a reload would lose, and once for each
 * version, so a browser that keeps being given the old one doesn't go round.
 */
export async function loadVersionForCode(
  queryClient: QueryClient,
  left: () => boolean,
): Promise<boolean> {
  const served = await servedVersion();
  if (
    left() ||
    served === null ||
    served === RUNNING_VERSION ||
    served === triedVersion() ||
    somethingToLose(queryClient)
  ) {
    return false;
  }
  const open = webMoveTimer.open();
  loadVersion(served, {
    how: "code",
    at: open ? Date.now() - (performance.now() - open.pressedAt) : Date.now(),
    from: open ? open.from : webMoveTimer.current(),
  });
  return true;
}

/** What says the member is here. */
const TOUCHES = ["pointerdown", "pointermove", "keydown", "wheel", "scroll"];

/**
 * Loads a new version of the app while its member is away from it, in a
 * browser and in the desktop app alike (`quiet-reload.ts`).
 * A local build has no version of its own, so it follows none.
 */
export function NewVersionWhileAway({
  running = RUNNING_VERSION,
  reload = reloadPage,
}: {
  running?: string;
  reload?: () => void;
}) {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!running) return;
    const quiet = createQuietReload({
      running,
      served: servedVersion,
      triedFor: triedVersion,
      busy: () => somethingToLose(queryClient),
      now: () => Date.now(),
      reload: (version, awayMs) => {
        loadVersion(
          version,
          {
            how: "away",
            at: Date.now(),
            from: webMoveTimer.current(),
            awayMs,
          },
          reload,
        );
      },
    });
    const seen = () => quiet.seen(document.visibilityState === "visible");
    seen();
    const touched = () => quiet.touched();
    const options = { capture: true, passive: true };
    document.addEventListener("visibilitychange", seen);
    for (const touch of TOUCHES)
      document.addEventListener(touch, touched, options);
    const timer = window.setInterval(() => void quiet.tick(), timing.awayTick);
    return () => {
      document.removeEventListener("visibilitychange", seen);
      for (const touch of TOUCHES)
        document.removeEventListener(touch, touched, options);
      window.clearInterval(timer);
    };
  }, [queryClient, running, reload]);
  return null;
}

/**
 * Records a load that the page before this one caused, and leaves the note
 * for the next (`reload-note.ts`). A press that loaded the app again goes on
 * being timed here, so it is sent as the slow move it was.
 */
export function useReloadNotes(): void {
  // Read once, before anything on this page can end or replace the move.
  const [note] = useState(() =>
    typeof window === "undefined" ? null : takeReloadNote(),
  );
  useEffect(() => {
    if (!note || (note.how === "press" && !loadedByAMove(note))) return;
    const ms = Date.now() - note.at;
    if (note.how === "press" || note.how === "code") {
      webMoveTimer.resume(ms, note.from);
    }
    whenCaptureOpens(() =>
      captureUiEvent("app-reloaded", {
        how: note.how,
        updated: note.version !== RUNNING_VERSION,
        ms,
        away_ms: note.awayMs,
      }),
    );
  }, [note]);

  useEffect(() => {
    const leaving = () => {
      const open = webMoveTimer.open();
      if (!open) return;
      noteReload({
        how: "press",
        at: Date.now() - (performance.now() - open.pressedAt),
        from: open.from,
      });
    };
    window.addEventListener("pagehide", leaving);
    return () => window.removeEventListener("pagehide", leaving);
  }, []);
}

/**
 * Whether the move the last page noted is what loaded this one. Not when the
 * member asked the browser for the page again or went back to it, and not
 * when they came back from another site (a sign-in, a payment): this page's
 * load would then have begun well after the last one went.
 */
function loadedByAMove(note: ReloadNote): boolean {
  const [load] = performance.getEntriesByType(
    "navigation",
  ) as PerformanceNavigationTiming[];
  if (load !== undefined && load.type !== "navigate") return false;
  return performance.timeOrigin <= note.leftAt + timing.pageHandover;
}
