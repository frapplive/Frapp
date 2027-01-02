import {
  type ComposerCard,
  composerCardEditLabel,
  composerCardThing,
  waitingGifSize,
} from "@repo/chat-core/composer-card";
import { composerAnatomy } from "@repo/theme/tokens";
import { COMPOSER_CARD_WORDS, COMPOSER_WORDS } from "@repo/validation";
import type { Lands } from "../landing/landing.model";
import {
  percentOf,
  type Upload,
  uploadCover,
} from "../upload-cover/upload-cover.model";

/** A photo or a file on its way to the next send. */
export type WaitingUpload = Upload & {
  key: string;
  /** Its file's name, or "Photo 2" where it has none. */
  name: string;
  /** What to draw; a file that is no picture has none. */
  picture: string | null;
  /**
   * The phone is still copying it out of the library: a plain tile under its
   * cover, which the picture fills once it is there.
   */
  pictureComing?: boolean;
  /** How long a video runs: "0:42". */
  length?: string | null;
  /** Why it didn't upload, for a screen reader. */
  reason?: string | null;
};

export type UploadTilesProps = {
  uploads: readonly WaitingUpload[];
  onRemove: (key: string) => void;
  /**
   * Tries one that didn't upload again. Without it one that failed stays grey
   * until its remove takes it off.
   */
  onRetry?: (key: string) => void;
  /** They go up once the device is back online. */
  offline?: boolean;
};

/** What a tile shows and says, worked out once for both drawings. */
export function uploadDrawn(
  { name, ...upload }: WaitingUpload,
  how: Parameters<typeof uploadCover>[1],
) {
  const going = upload.status === "uploading";
  const cover = uploadCover(upload, how);
  return {
    going,
    cover,
    /** Its retry symbol is there to press. */
    retry: cover.shows === "retry",
    percent: percentOf(upload.progress),
    says: going ? COMPOSER_WORDS.uploading(name) : name,
    retrySays: COMPOSER_WORDS.uploadFailed(name),
    removeSays: COMPOSER_WORDS.removeFile(name),
  };
}

export type WaitingGifProps = Lands & {
  picture: NonNullable<ComposerCard["face"]["picture"]>;
  /** On its way with Send: dimmed in place. */
  sending: boolean;
  /** Held on its first frame, so it says it is a GIF. */
  still: boolean;
  /** Picks another in its place; `null` while none can be picked. */
  onChange: (() => void) | null;
  onRemove: () => void;
};

export const waitingGifDrawn = ({
  card,
  picture,
}: Pick<WaitingGifProps, "card" | "picture">) => ({
  size: waitingGifSize(picture, composerAnatomy.gif),
  changeSays: composerCardEditLabel(card),
  removeSays: COMPOSER_CARD_WORDS.remove(composerCardThing(card)),
});
