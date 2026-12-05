/**
 * A burst of the viewer's own photos in a conversation (#6462,
 * `spec/behavior/photos.md` § The offer after a burst): what "Make an album
 * from these" is offered under. One statement of the rule, read by web and
 * the phone, so the two can't disagree about what a burst is.
 *
 * A burst is a run of the viewer's own sent messages with nobody else's
 * message between them, each sent within the grouping window of the one
 * before, whose photos total {@link PHOTO_BURST_MIN} or more. Photos are
 * counted from `attachment_photos`, which the server stamps on the message,
 * so finding a burst costs no request. A provider's GIF and a file are not
 * photos.
 */
import { parseInstant } from "@repo/formatting";
import { GROUPING_WINDOW_MS } from "./grouping";
import type { ChatMessage } from "./types";

/** The fewest photos a burst holds. */
export const PHOTO_BURST_MIN = 4;

/** The fields the rule reads off a message. */
export type PhotoBurstMessage = Pick<
  ChatMessage,
  | "id"
  | "sender_id"
  | "created_at"
  | "is_deleted"
  | "attachment_photos"
  | "thread_root_id"
  | "_status"
>;

export interface PhotoBurst {
  /**
   * The id of the burst's first message with photos. It stays the same as
   * the burst grows, but not when that message is deleted: remember a
   * burst as dismissed by its `messageIds`, not by this.
   */
  key: string;
  /** The messages of the burst that carry photos, oldest first. */
  messageIds: readonly string[];
  /** The last message with photos: the offer sits under it. */
  anchorId: string;
  photoCount: number;
  /** When the anchor was sent, in epoch milliseconds. */
  lastAt: number;
}

interface Run {
  ids: string[];
  photos: number;
  /** When the run's newest message was sent. */
  at: number;
  /** When its newest message with photos was sent. */
  photoAt: number;
}

/**
 * Every burst in `messages` (one conversation's, oldest first), oldest
 * first.
 *
 * A deleted message drops out: it neither counts nor breaks a run. So does
 * a reply inside a thread, which isn't in the conversation, and
 * one of the viewer's own that isn't sent yet (pending or failed), which
 * counts once the server has it. A message with no readable time ends the
 * run, since nothing can be inside a window of it.
 */
export function findPhotoBursts(
  messages: readonly PhotoBurstMessage[],
  viewerId: string | null,
): PhotoBurst[] {
  if (!viewerId) return [];
  const bursts: PhotoBurst[] = [];
  let run: Run | null = null;
  const close = () => {
    if (run && run.photos >= PHOTO_BURST_MIN) {
      bursts.push({
        key: run.ids[0]!,
        messageIds: run.ids,
        anchorId: run.ids[run.ids.length - 1]!,
        photoCount: run.photos,
        lastAt: run.photoAt,
      });
    }
    run = null;
  };
  for (const message of messages) {
    if (message.is_deleted || message.thread_root_id) continue;
    if (message.sender_id !== viewerId) {
      close();
      continue;
    }
    if (message._status !== "confirmed") continue;
    const at = parseInstant(message.created_at)?.getTime();
    if (at === undefined) {
      close();
      continue;
    }
    // A negative gap (the server's clock against an optimistic row's) still
    // joins, as it does for a run's grouping.
    if (run && at - run.at >= GROUPING_WINDOW_MS) close();
    const photos = message.attachment_photos?.length ?? 0;
    if (!run) {
      // A run starts at its first photo: words before it aren't part of it.
      if (photos === 0) continue;
      run = { ids: [], photos: 0, at, photoAt: at };
    }
    run.at = at;
    if (photos > 0) {
      run.ids.push(message.id);
      run.photos += photos;
      run.photoAt = at;
    }
  }
  close();
  return bursts;
}
