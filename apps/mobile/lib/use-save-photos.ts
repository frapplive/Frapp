import { useCallback, useRef, useState } from "react";
import type { Tell } from "@repo/hooks/use-failure-line";
import { offerSettings } from "./camera-settings";
import {
  CAMERA_ROLL_NAME,
  canSavePhotos,
  savePhotos,
  type SavablePhoto,
  type SaveOutcome,
} from "./save-photos";
import { appAlert } from "@/lib/ask";

/** The line a finished save leaves, or `null` for one that says nothing. */
export function saveMessage(
  outcome: SaveOutcome,
  place: string = CAMERA_ROLL_NAME,
): string | null {
  switch (outcome.kind) {
    case "saved":
      return outcome.saved === 1
        ? `Saved to ${place}`
        : `Saved ${outcome.saved} photos to ${place}`;
    case "partial":
      return `Saved ${outcome.saved} of ${outcome.total} photos. Try again for the rest.`;
    case "failed":
      return "Couldn't save.";
    default:
      return null;
  }
}

/**
 * Says how a save went, in the app's toasts: "Saved 12 photos to Photos", or
 * the error toast for one that failed or stopped partway.
 */
export function tellSave(outcome: SaveOutcome, tell: Tell): void {
  const line = saveMessage(outcome);
  if (line) tell(line, outcome.kind === "saved" ? undefined : "failed");
}

/**
 * Photos access is off for Frapp and the OS won't ask again: say so, and
 * offer Settings (`lib/camera-settings.ts`).
 */
export function offerPhotosSettings(
  alert: typeof appAlert = appAlert,
): void {
  offerSettings(
    `Frapp can't save to ${CAMERA_ROLL_NAME}`,
    "Allow Frapp to add photos in Settings, then try again.",
    alert,
  );
}

/**
 * Save to the camera roll for one surface (a photo viewer, an album). Saves
 * of different things run side by side, each known by what it saves (a
 * photo's id, an album's key), and a second tap on something already saving
 * does nothing. How each went is told once it ends (`tellSave`), also after
 * the surface has gone. `available` is false on a build without the media
 * library, where the surface draws no Save control at all.
 */
export function useSavePhotos(
  tell: Tell,
  offerBlocked: () => void = offerPhotosSettings,
) {
  const [saving, setSaving] = useState<ReadonlySet<string>>(new Set());
  // Read by a second tap that comes before the first has redrawn.
  const running = useRef(new Set<string>());

  const save = useCallback(
    async (key: string, photos: readonly SavablePhoto[]) => {
      if (running.current.has(key)) return;
      running.current.add(key);
      setSaving(new Set(running.current));
      const outcome = await savePhotos(photos);
      running.current.delete(key);
      setSaving(new Set(running.current));
      if (outcome.kind === "blocked") offerBlocked();
      tellSave(outcome, tell);
    },
    [offerBlocked, tell],
  );

  return { available: canSavePhotos(), save, saving };
}
