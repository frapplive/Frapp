import { useCallback, useState } from "react";

/**
 * The signed link an open file is drawn from, held until Try again: its read
 * mints a new one on refocus, and following that would download the whole
 * file again while it is being read.
 *
 * It waits for a read already on its way, because the link kept from before
 * may be past its hour. `attempt` keys the file, so a retry starts it again
 * from the fresh link and not the one that failed. A retry whose read is held
 * for the connection goes on with the link at hand, so a press offline still
 * answers. A link taken back lets go: the file has a new version, or its copy
 * is being made again.
 */
export function useHeldLink(
  read: {
    isFetching: boolean;
    isPaused: boolean;
    refetch: () => Promise<unknown>;
  },
  link: string | null,
): { url: string | null; attempt: number; retry: () => void } {
  // Read on every render, so a change to either draws again.
  const { isFetching, isPaused, refetch } = read;
  const [attempt, setAttempt] = useState(0);
  const [rereading, setRereading] = useState(false);
  const [held, setHeld] = useState<{ attempt: number; url: string } | null>(
    null,
  );
  const waiting = isFetching || (rereading && !isPaused);
  const fresh = waiting ? null : link;
  if (held && link === null) setHeld(null);
  if (fresh && held?.attempt !== attempt) setHeld({ attempt, url: fresh });
  const retry = useCallback(() => {
    setRereading(true);
    setAttempt((n) => n + 1);
    void refetch().then(() => setRereading(false));
  }, [refetch]);
  return {
    url: held?.attempt === attempt ? held.url : fresh,
    attempt,
    retry,
  };
}
