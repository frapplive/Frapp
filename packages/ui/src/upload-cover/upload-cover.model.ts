import { composerAnatomy, size } from "@repo/theme/tokens";

/** How a photo, a video or a file stands on its way up. */
export type Upload = {
  status: "uploading" | "ready" | "failed";
  /** How much of it has gone up, 0 to 1. */
  progress: number;
};

export type UploadCoverProps = {
  /**
   * In its middle: how far it has got, or the symbol that tries it again.
   * "nothing" is only grey, and `null` is no cover.
   */
  shows: "ring" | "retry" | "nothing" | null;
  /** How much of it has gone up, 0 to 1. */
  progress: number;
};

/** The cover of an upload as it stands. */
export function uploadCover(
  { status, progress }: Upload,
  {
    retries,
    offline = false,
  }: {
    /** One that failed can be tried again. */
    retries: boolean;
    /** It goes up once the device is back online, so no ring turns. */
    offline?: boolean;
  },
): UploadCoverProps {
  const going = offline ? "nothing" : "ring";
  const failed = retries ? "retry" : "nothing";
  const shows = { uploading: going, failed, ready: null } as const;
  return { shows: shows[status], progress };
}

/** Never quite empty, so a ring reads as started. */
const shareOf = (progress: number) =>
  Math.max(composerAnatomy.uploadRingLeast, progress);

/** The ring in the middle of a picture. */
export const coverRing = (progress: number) => ({
  share: shareOf(progress),
  size: composerAnatomy.uploadRing,
  line: composerAnatomy.uploadRingLine,
  on: "photo" as const,
});

/** The ring in a file's row, where its symbol was. */
export const markRing = (progress: number) => ({
  share: shareOf(progress),
  size: size.iconSmall,
  line: 2,
});

export const percentOf = (progress: number) => Math.round(progress * 100);
