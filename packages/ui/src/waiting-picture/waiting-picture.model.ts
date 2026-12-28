import {
  type ComposerCard,
  composerCardEditLabel,
  composerCardThing,
  waitingGifSize,
} from "@repo/chat-core/composer-card";
import { composerAnatomy } from "@repo/theme/tokens";
import { COMPOSER_CARD_WORDS, COMPOSER_WORDS } from "@repo/validation";
import type { Lands } from "../landing/landing.model";

/** A photo or a file on its way to the next send. */
export type WaitingUpload = {
  key: string;
  /** Its file's name, or "Photo 2" where it has none. */
  name: string;
  /** What to draw; a file that is no picture has none. */
  picture: string | null;
  status: "uploading" | "ready" | "failed";
  /** How much of it has gone up, 0 to 1. */
  progress: number;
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
};

/** What a tile shows and says, worked out once for both drawings. */
export function uploadDrawn(
  { name, status, progress }: WaitingUpload,
  retries: boolean,
) {
  const going = status === "uploading";
  const retry = status === "failed" && retries;
  return {
    going,
    /** Its retry symbol is there to press. */
    retry,
    /** Grey: not in yet, or not going to be. */
    covered: status !== "ready",
    percent: Math.round(progress * 100),
    /** Never quite empty, so a ring reads as started. */
    share: Math.max(composerAnatomy.uploadRingLeast, progress),
    says: going ? COMPOSER_WORDS.uploading(name) : name,
    retrySays: COMPOSER_WORDS.uploadFailed(name),
    removeSays: COMPOSER_WORDS.removeFile(name),
  };
}

export const RING = {
  size: composerAnatomy.uploadRing,
  line: composerAnatomy.uploadRingLine,
  on: "photo",
} as const;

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
