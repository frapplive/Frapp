import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import type { TextInput } from "react-native";
import { useLatestTrack } from "@/lib/use-latest-track";

/**
 * How long after Send a copy of the sent words is turned away. A guess, since
 * none has been seen to come later than `useSettledPress` waits; and shorter
 * than it takes to paste, so the member's own words are never taken for one.
 */
const COPY_WINDOW_MS = 1000;
/**
 * When the clear is retried after a send, or after a copy is turned away, in
 * milliseconds and on top of one a frame later.
 */
const CLEAR_RETRIES_MS = [100, 300, COPY_WINDOW_MS] as const;
/**
 * How long after Send a copy is still reported, turned away or not: long
 * enough to see one that comes too late for the window.
 */
const REPORT_WINDOW_MS = 10_000;
/**
 * Reported when the box hands JS back a copy of what was just sent: how late
 * it came and whether it was turned away. Content-free.
 */
const SENT_TEXT_RETURNED_EVENT = "composer-sent-text-returned";
/** Which box a report comes from. */
export type ClearedOnSendSurface = "chat" | "ask";

/** The words of `text`, whose case a correction can change. */
function wordsOf(text: string): string[] {
  return text
    .toLocaleLowerCase()
    .split(/\s+/)
    .filter((word) => word !== "");
}

/**
 * Whether `next`, written in one change just after `sent` went, is the box's
 * leftover copy of it: as many words, give or take the one a correction
 * splits, and at least half of them the same.
 *
 * One word is never taken for a copy. A member swipes a word or taps a
 * prediction in one change too, and a quick "yep" after "yes" is theirs.
 */
function isCopyOfSent(next: string, sent: string): boolean {
  const was = wordsOf(sent);
  const now = wordsOf(next);
  if (was.length < 2 || now.length < 2) return false;
  if (Math.abs(was.length - now.length) > 1) return false;
  return was.filter((word) => now.includes(word)).length * 2 >= was.length;
}

/**
 * Makes the box on screen actually empty after a send, not only the draft.
 *
 * A send empties the draft, and React Native passes that to the native field
 * as a `setTextAndSelection` command stamped with the last event count JS has
 * seen. The native field drops a command whose count is behind its own, so if
 * the keyboard wrote something JS hadn't heard of when the words were read,
 * the clear is thrown away and the sent text stays in the box, ready to go
 * again (#4632; react-native#37722, and Expensify/App#37896).
 *
 * `useSettledPress` closes the one way this has been seen to happen: Send
 * reads the words only once the keyboard's last change is in them. This is
 * the net under it, for a change that comes later still. It can't do the job
 * alone: a copy that comes in the same turn as the send finds the draft not
 * yet emptied, and is taken for typing, which is how an iPhone's correction
 * came back past it (#9105).
 *
 * - A change carrying a copy of the sent words (`isCopyOfSent`) is turned
 *   away by `isStaleEcho`. The input then sees its text differ from `value`
 *   and sends the draft again, stamped with the newer count, which the field
 *   accepts. The retries below also start over from that moment, in case the
 *   resend is dropped too.
 * - A copy that never reaches JS is cleared by retrying the clear through
 *   `COPY_WINDOW_MS` while the draft is still empty. A retry against a field
 *   the member has typed into since is dropped by the same count check, so it
 *   can't take their new letters, and one against an already empty field
 *   changes nothing. After an edit's save hands back a non-empty draft there
 *   is no retry, so a silent copy there is not caught.
 *
 * The first change that isn't a copy closes the window, so once the member
 * has typed a letter of the next message nothing is turned away. Nor is
 * typing onto the draft an edit's save hands back. An empty change doesn't
 * close it: an empty box is nobody typing, and the copy can still follow it.
 */
export function useClearedOnSend(
  inputRef: RefObject<TextInput | null>,
  value: string,
  surface: ClearedOnSendSurface,
) {
  const track = useLatestTrack();
  const valueRef = useRef(value);
  // In the layout phase, as RN re-arms `clear()` with the new event count: a
  // retry that fires between the commit and the passive effects would read a
  // stale empty draft and wipe the member's first letter.
  useLayoutEffect(() => {
    valueRef.current = value;
  }, [value]);
  const sent = useRef<{
    text: string;
    at: number;
    echoOpen: boolean;
    /** When the retries count from: the tap, or the last turned-away copy. */
    retryFrom: number;
  } | null>(null);
  const [echoes, setEchoes] = useState(0);

  const markSent = useCallback(() => {
    const at = Date.now();
    sent.current = {
      text: valueRef.current,
      at,
      echoOpen: true,
      retryFrom: at,
    };
  }, []);

  useEffect(() => {
    const last = sent.current;
    if (value !== "" || !last || last.text === "") return;
    const now = Date.now();
    if (now - last.at > COPY_WINDOW_MS) return;
    const elapsed = now - last.retryFrom;
    const clear = () => {
      if (valueRef.current === "") inputRef.current?.clear();
    };
    const frame = requestAnimationFrame(clear);
    const timers = CLEAR_RETRIES_MS.filter((at) => at > elapsed).map((at) =>
      setTimeout(clear, at - elapsed),
    );
    return () => {
      cancelAnimationFrame(frame);
      timers.forEach(clearTimeout);
    };
    // `echoes` starts the retries over after a turned-away copy.
  }, [inputRef, value, echoes]);

  const isStaleEcho = useCallback(
    (next: string) => {
      const last = sent.current;
      if (!last || !last.echoOpen) return false;
      if (next.trim() === "") return false;
      const draft = valueRef.current;
      const now = Date.now();
      const sinceSend = now - last.at;
      const copy =
        sinceSend <= REPORT_WINDOW_MS &&
        draft !== last.text &&
        isCopyOfSent(next, last.text) &&
        !(draft !== "" && (next.startsWith(draft) || draft.startsWith(next)));
      const echo = copy && sinceSend <= COPY_WINDOW_MS;
      if (copy) {
        track(SENT_TEXT_RETURNED_EVENT, {
          surface,
          ms_since_send: sinceSend,
          turned_away: echo,
        });
      }
      if (!echo) {
        last.echoOpen = false;
      } else {
        last.retryFrom = now;
        setEchoes((count) => count + 1);
      }
      return echo;
    },
    [surface, track],
  );

  return { markSent, isStaleEcho };
}
