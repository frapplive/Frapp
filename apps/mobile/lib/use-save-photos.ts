import { useCallback, useEffect, useRef, useState } from "react";
import { Alert } from "react-native";
import { offerSettings } from "./camera-settings";
import {
  CAMERA_ROLL_NAME,
  canSavePhotos,
  savePhotos,
  type SavablePhoto,
  type SaveOutcome,
} from "./save-photos";

/** Where a save stands, for the control that started it. */
export interface SaveState {
  /** What was saved: a photo's id, or an album's. */
  key: string;
  status: "saving" | "saved" | "failed";
  /** The line under the photo, or `null` while it saves. */
  message: string | null;
}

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
      return "Couldn't save. Try again.";
    default:
      return null;
  }
}

/**
 * Photos access is off for Frapp and the OS won't ask again: say so, and
 * offer Settings (`lib/camera-settings.ts`).
 */
export function offerPhotosSettings(
  alert: typeof Alert.alert = Alert.alert,
): void {
  offerSettings(
    `Frapp can't save to ${CAMERA_ROLL_NAME}`,
    "Allow Frapp to add photos in Settings, then try again.",
    alert,
  );
}

/**
 * Save to the camera roll for one surface (a photo viewer, an album). Each
 * save's state is keyed by what it saves, so paging to another photo doesn't
 * show this one's line, and saves of different things run side by side: a
 * photo saved while the whole album saves gets its own spinner and line. A
 * second tap on something already saving does nothing. Nothing is set after
 * unmount. `available` is false on a build without the media library, where
 * the surface draws no Save control at all.
 */
export function useSavePhotos(offerBlocked: () => void = offerPhotosSettings) {
  const [states, setStates] = useState<Readonly<Record<string, SaveState>>>({});
  const saving = useRef(new Set<string>());
  const mounted = useRef(true);
  useEffect(() => {
    // Set here as well as at first render: Fast Refresh runs the cleanup and
    // then this again on a component that stays mounted.
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const save = useCallback(
    async (key: string, photos: readonly SavablePhoto[]) => {
      if (saving.current.has(key)) return;
      saving.current.add(key);
      setStates((all) => ({
        ...all,
        [key]: { key, status: "saving", message: null },
      }));
      const outcome = await savePhotos(photos);
      saving.current.delete(key);
      if (!mounted.current) return;
      if (outcome.kind === "blocked") offerBlocked();
      const message = saveMessage(outcome);
      setStates((all) => {
        const rest = { ...all };
        delete rest[key];
        if (message === null) return rest;
        return {
          ...rest,
          [key]: {
            key,
            status:
              outcome.kind === "saved" || outcome.kind === "partial"
                ? "saved"
                : "failed",
            message,
          },
        };
      });
    },
    [offerBlocked],
  );

  const stateFor = useCallback(
    (key: string): SaveState | null => states[key] ?? null,
    [states],
  );

  return { available: canSavePhotos(), save, stateFor };
}
