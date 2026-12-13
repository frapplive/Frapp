/**
 * The phone's rules for scheduling a chat message (#4956), kept out of the
 * sheets so they can be tested. The times themselves (presets, limits, how a
 * time reads, and the line above the composer) are shared with web in
 * `@repo/hooks` (`scheduled-message-times`).
 */
import { withoutObjectReplacement } from "@repo/validation";

export interface ScheduleRefusalInput {
  /** The draft as typed. */
  text: string;
  /** Photos staged in the tray: upload status, and the claim once uploaded. */
  photos: readonly {
    status: "uploading" | "ready" | "failed";
    attachment?: unknown;
  }[];
  /** The draft names `@Frapp`, so Send would ask rather than post. */
  asksFrapp: boolean;
  /** Why a write can't go out this second (offline), or `null`. */
  writeBlocked: string | null;
}

/**
 * Why the draft can't be scheduled, or `null` when it can. The text, the
 * photos and a staged reply all go (#4971), but a photo must be uploaded
 * first: a scheduled message holds its photos' storage paths, and a photo
 * still uploading has none yet, while one that failed would be dropped.
 * Scheduling is a write with no outbox, so offline says so too.
 */
export function scheduleRefusal(input: ScheduleRefusalInput): string | null {
  if (input.photos.some((photo) => photo.status === "failed")) {
    return "A photo didn't upload. Tap it to try again, or remove it.";
  }
  // Ready with no claim is still on its way: nothing to schedule yet.
  if (
    input.photos.some(
      (photo) => photo.status === "uploading" || photo.attachment === null,
    )
  ) {
    return "Wait for your photos to finish uploading.";
  }
  if (input.asksFrapp) return "A question for Frapp can't be scheduled.";
  // A belt: the long press is offered only on a sendable draft.
  if (
    withoutObjectReplacement(input.text).trim().length === 0 &&
    input.photos.length === 0
  ) {
    return "Type a message to schedule.";
  }
  return input.writeBlocked;
}

/**
 * What the line above the composer says (`scheduledLine`), shared with web's
 * new look since #7590 from `@repo/hooks`.
 */
export { scheduledLine } from "@repo/hooks";
