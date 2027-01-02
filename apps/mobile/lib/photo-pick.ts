import {
  type RefObject,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import type { TextInput } from "react-native";
import { NavigationContext } from "expo-router/react-navigation";
import { captureUiEvent } from "@repo/observability/identified-posthog";
import { offerCameraSettings } from "@/lib/camera-settings";
import { oncePickerCloses } from "@/lib/picker-closed";
import type {
  ChatPhotoPickResult,
  ChatPhotoTakeResult,
  PickedChatPhoto,
} from "@/lib/chat/attachment-upload";

/** The boxes that take photos from the library or the camera. */
export type PhotoPickBox = "chat" | "thread" | "ask";

/** Where the photos came from. */
export type PhotoPickSource = "library" | "camera";

/**
 * Record how a photo pick came back (`photos-picked`, #8313's events): how
 * many photos and videos, and how long from opening the picker to their
 * reaching the box (Paul, 2026-12-19, on a pick slow to show).
 */
function recordPhotoPick(
  box: PhotoPickBox,
  source: PhotoPickSource,
  openedAt: number,
  result: { status: string; photos?: readonly { video?: unknown }[] },
): void {
  captureUiEvent("photos-picked", {
    box,
    source,
    inline: false,
    outcome: result.status,
    count: result.photos?.length ?? 0,
    videos: result.photos?.filter(({ video }) => !!video).length ?? 0,
    ms: Math.max(0, Date.now() - openedAt),
  });
}

/**
 * Record one visit to the library that stands where the keyboard was
 * (#9544), as it closes: what was still picked by then, and how long it
 * stood open. Each tap staged its photo at once, so there is no one moment
 * the picks came back.
 */
export function recordLibraryVisit(
  box: PhotoPickBox,
  openedAt: number,
  picked: { count: number; videos: number },
): void {
  captureUiEvent("photos-picked", {
    box,
    source: "library",
    inline: true,
    outcome: picked.count > 0 ? "picked" : "cancelled",
    count: picked.count,
    videos: picked.videos,
    ms: Math.max(0, Date.now() - openedAt),
  });
}

/**
 * One box's photo pick from the library or the camera (#8354), shared by the
 * chat composer, a thread reply's box and Ask's field:
 *
 * - `pending` holds from the press until the pick's photos reach the box, for
 *   what must wait for them: Send, and a second pick.
 * - `coming` holds from the picker's closing, for the tile that keeps their
 *   place: expo-image-picker hands photos back only once it has copied each
 *   one out of the library, seconds for a photo kept in iCloud. Never before
 *   they are chosen: `oncePickerCloses`.
 * - `landed` counts the picks whose photos reached the box while its screen
 *   was in front, for {@link useFocusWhenPicked}: a pick that lands after
 *   the member went on to another screen brings no keyboard up there.
 * - One picker at a time: Android refuses a second launch over the first.
 *
 * `run` opens the picker with `pick`, which says when it has gone up, and
 * hands the picked photos to `add`. It offers Settings for a camera that is
 * off, records the pick, and resolves the sentence a refusal reads as, or
 * null. `onComing` runs as `coming` starts, for a box that keeps it past its
 * screen. It never rejects.
 */
export function usePhotoPick(box: PhotoPickBox) {
  const navigation = useContext(NavigationContext);
  const open = useRef(false);
  const [pending, setPending] = useState(false);
  const [coming, setComing] = useState(false);
  const [landed, setLanded] = useState(0);
  const run = useCallback(
    async (
      source: PhotoPickSource,
      pick: (
        opened: () => void,
      ) => Promise<ChatPhotoPickResult | ChatPhotoTakeResult>,
      add: (photos: PickedChatPhoto[]) => void,
      onComing?: () => void,
    ): Promise<string | null> => {
      if (open.current) return null;
      open.current = true;
      setPending(true);
      const openedAt = Date.now();
      let callOff = () => {};
      try {
        const result = await pick(() => {
          callOff = oncePickerCloses(() => {
            setComing(true);
            onComing?.();
          });
        });
        recordPhotoPick(box, source, openedAt, result);
        if (result.status === "picked") {
          add(result.photos);
          // Outside a navigator (a spec) the box is in front.
          if (navigation?.isFocused() ?? true) setLanded((count) => count + 1);
        } else if (result.status === "blocked") {
          // The camera is off for Frapp and the OS won't ask again.
          offerCameraSettings(result.reason);
        } else if (result.status === "refused") {
          return result.reason;
        }
        return null;
      } catch {
        return null;
      } finally {
        open.current = false;
        callOff();
        // In the same batch as the photos added above, so the tile that held
        // their place hands over to them with no gap.
        setPending(false);
        setComing(false);
      }
    },
    [box, navigation],
  );
  return { run, pending, coming, landed };
}

/**
 * Bring the keyboard up when a pick's photos land in the box, ready for the
 * words that go with them (Paul, 2026-12-19), as web's composer focuses its
 * field after a pick. Only a pick does: photos put back after a send that
 * didn't go, or a box switched to another channel, leave the keyboard as it
 * is. `ready` is false while the field can't take words (locked, dictating).
 */
export function useFocusWhenPicked(
  landed: number,
  field: RefObject<TextInput | null>,
  ready: boolean,
): void {
  const seen = useRef(landed);
  useEffect(() => {
    const picked = landed > seen.current;
    seen.current = landed;
    if (picked && ready) field.current?.focus();
  }, [landed, ready, field]);
}
