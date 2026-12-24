import { BROWSER_RECORDER_FORMATS } from "@repo/validation";
import { desktopBridge } from "@/lib/desktop/bridge";
import { canHoldTabs } from "./tab-hold";

type BrowserFormat = (typeof BROWSER_RECORDER_FORMATS)[number];

/** What this browser's recorder makes, or null when it makes neither. */
export function browserFormat(): BrowserFormat | null {
  if (typeof MediaRecorder !== "function") return null;
  return (
    BROWSER_RECORDER_FORMATS.find((format) =>
      MediaRecorder.isTypeSupported(format.recorderType),
    ) ?? null
  );
}

/**
 * Whether a meeting can be recorded in this window at all (#8011). Where it
 * can't, Record isn't drawn: a browser too old for any part of it, a page
 * served without HTTPS (no microphone there), and the desktop app, whose Mac
 * build isn't signed for the microphone and whose updates restart it while
 * its window is put away.
 */
export function canRecordHere(): boolean {
  return (
    desktopBridge() === null &&
    canHoldTabs() &&
    typeof navigator.mediaDevices?.getUserMedia === "function" &&
    typeof AudioContext === "function" &&
    typeof indexedDB !== "undefined" &&
    browserFormat() !== null
  );
}
