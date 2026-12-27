import { canTryAgain, errorCopy } from "@repo/hooks/error-copy";
import { ERROR_CARD_WORDS } from "@repo/validation";

export type ErrorCardProps = {
  /** What failed, in the page's words: "The directory didn't load". */
  title?: string;
  /** The failure itself, as the query or the mutation reports it. */
  error?: unknown;
  /** The page's own line, in place of the failure's shared words. */
  body?: string | null;
  onRetry?: () => void;
  retryLabel?: string;
  /** The retry is in flight: the button dims in place. */
  retrying?: boolean;
};

export const RETRY_TRACK = "Retry";

/**
 * What the card says. The line is read from the words both apps share
 * (`errorCopy`: no connection, signed out, your role can't, it may have been
 * deleted). Try again is offered only where it can work (`canTryAgain`): never
 * after a refusal, which would refuse again.
 */
export function errorSays({
  title = ERROR_CARD_WORDS.title,
  error,
  body,
  retryLabel = ERROR_CARD_WORDS.retry,
  onRetry,
}: ErrorCardProps) {
  const known = error !== undefined;
  return {
    title,
    line: body ?? (known ? errorCopy(error) : null),
    retry: retryLabel,
    onRetry: known && !canTryAgain(error) ? undefined : onRetry,
  };
}
