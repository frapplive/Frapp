import { useCallback, useState } from "react";

/**
 * The signed link an open file is drawn from, held until Try again: its read
 * mints a new one on refocus, and following that would download the whole
 * file again while it is being read.
 *
 * It waits for a read already on its way, because the link kept from before
 * may be past its hour. `attempt` keys the file, so a retry starts it again
 * from the fresh link and not the one that failed.
 */
export function useHeldLink(
  read: { isFetching: boolean; refetch: () => Promise<unknown> },
  link: string | null,
): { url: string | null; attempt: number; retry: () => void } {
  const [attempt, setAttempt] = useState(0);
  const [held, setHeld] = useState<{ attempt: number; url: string } | null>(
    null,
  );
  const fresh = read.isFetching ? null : link;
  if (fresh && held?.attempt !== attempt) setHeld({ attempt, url: fresh });
  const { refetch } = read;
  const retry = useCallback(() => {
    void refetch().then(() => setAttempt((n) => n + 1));
  }, [refetch]);
  return {
    url: held?.attempt === attempt ? held.url : fresh,
    attempt,
    retry,
  };
}
