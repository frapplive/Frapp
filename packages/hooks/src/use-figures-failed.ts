import type { PointWords } from "@repo/validation";
import { useFailedRead } from "./first-try";
import { PROFILE_RECORDS_WORDS as WORDS } from "./profile-records";

type Read = Parameters<typeof useFailedRead>[0];

/**
 * Which of the numbers under your name didn't load, in one card where they
 * stand, and the way to ask for them again: a number left out without a word
 * reads as one the chapter doesn't use. `null` while none failed.
 */
export function useFiguresFailed(
  reads: { points: Read; standing: Read },
  words: PointWords,
): {
  title: string;
  error: unknown;
  retrying: boolean;
  onRetry: () => void;
} | null {
  const points = useFailedRead(reads.points);
  const hours = useFailedRead(reads.standing);
  const first = points ?? hours;
  if (!first) return null;
  return {
    title:
      points && hours
        ? WORDS.pointsAndHoursFailed(words)
        : points
          ? WORDS.pointsFailed(words)
          : WORDS.hoursFailed,
    error: first.error,
    retrying: Boolean(points?.retrying || hours?.retrying),
    onRetry: () => {
      points?.retry();
      hours?.retry();
    },
  };
}
