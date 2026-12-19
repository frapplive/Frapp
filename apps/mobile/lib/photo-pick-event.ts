import { captureUiEvent } from "@repo/observability/identified-posthog";

/** The boxes that take photos from the library or the camera. */
export type PhotoPickBox = "chat" | "thread" | "ask";

/** Where the photos came from. */
export type PhotoPickSource = "library" | "camera";

/**
 * Record how a photo pick came back (`photos-picked`, #8313's events): how
 * many photos, and how long from opening the picker to their reaching the
 * box. Paul, 2026-12-19, on a pick slow to show: the wait has to be seen.
 */
export function recordPhotoPick(
  box: PhotoPickBox,
  source: PhotoPickSource,
  openedAt: number,
  result: { status: string; photos?: readonly unknown[] },
): void {
  captureUiEvent("photos-picked", {
    box,
    source,
    outcome: result.status,
    count: result.photos?.length ?? 0,
    ms: Math.max(0, Date.now() - openedAt),
  });
}
