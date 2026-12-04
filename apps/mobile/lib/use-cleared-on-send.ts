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
 * How long after Send the native box's leftover copy of the sent text can
 * still arrive. A keystroke JS had not read yet comes within a frame or two.
 * iOS autocorrect can be slower: a correction pending as Send is tapped (the
 * underlined "thsy" that would become "that") is committed by the keyboard
 * after the send, putting the whole corrected message back in the box, and in
 * Paul's report (iOS, 2026-11-17) it landed after the 300ms retry had run.
 *
 * Nobody has measured how late it can come: three seconds is a guess, three
 * times the old window, and the match in `isCopyOfSent` is kept narrow so
 * the longer window costs little. react-native#29073 is the same race.
 *
 * A member's report (iOS staging, 2026-12-02) sent "Big <name>" with the name
 * waiting to be capitalised, and the box then held "Big <Name>" with Send
 * lit, so JS had taken the copy as typing. Two paths lead there, and the
 * report can't tell them apart: the copy came after this window, or an empty
 * change reached JS first and closed the window before the copy came. The
 * second is fixed (`isStaleEcho` lets an empty change pass without closing
 * it). The first isn't: a minute-long window was tried and turned away real
 * pastes, predictions and the first letters of the next message. Every copy
 * that reaches JS within a minute is now reported with how late it came
 * (`SENT_TEXT_RETURNED_EVENT`), so a recurrence shows which path it took.
 */
const COPY_WINDOW_MS = 3000;
/**
 * When the clear is retried after a send, or after a copy is turned away, in
 * milliseconds and on top of one a frame later: as a busy thread catches up,
 * then across the window in which a late autocorrect can still put the text
 * back without telling JS.
 */
const CLEAR_RETRIES_MS = [100, 300, 700, 1500, COPY_WINDOW_MS] as const;
/**
 * How long after Send a copy of the sent text is still reported
 * (`SENT_TEXT_RETURNED_EVENT`), though only `COPY_WINDOW_MS` of it is turned
 * away: long enough to see whether the copy that got through on 2026-12-02
 * came after the window.
 */
const REPORT_WINDOW_MS = 60_000;
/**
 * Reported when the box hands JS back a copy of the message just sent: how
 * late it came and whether it was turned away. Content-free, so a
 * recurrence on a current build says which of the two paths above it took
 * (`spec/behavior/observability.md` § Composer Telemetry).
 */
export const SENT_TEXT_RETURNED_EVENT = "composer-sent-text-returned";
/** Which box a report comes from. */
export type ClearedOnSendSurface = "chat" | "ask";
/** The shortest message, in code points, that gets a copy check at all. */
const ECHO_MIN = 3;

/** The words of `text`, split on whitespace. */
function wordsOf(text: string): string[] {
  return text.split(/\s+/).filter((word) => word !== "");
}

/**
 * Edit distance between two sequences, counting a swap of neighbours as one
 * edit (so "teh" is one from "the"): optimal string alignment.
 */
function editDistance<T>(a: readonly T[], b: readonly T[]): number {
  const rows = Array.from({ length: a.length + 1 }, (_, i) =>
    Array.from({ length: b.length + 1 }, (_, j) =>
      i === 0 ? j : j === 0 ? i : 0,
    ),
  );
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let best = Math.min(
        rows[i - 1][j] + 1,
        rows[i][j - 1] + 1,
        rows[i - 1][j - 1] + cost,
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        best = Math.min(best, rows[i - 2][j - 2] + 1);
      }
      rows[i][j] = best;
    }
  }
  return rows[a.length][b.length];
}

/**
 * Whether `next`, arriving just after a send of `sent`, is the box's leftover
 * copy of it rather than the member typing. The copy is the sent text, or it
 * with the keystroke or correction that was in flight applied, so it reads
 * almost the same word for word:
 *
 * - A message of several words: the copy has the same number of words, give
 *   or take one (autocorrect can split "submitproof"), and is at most 15% of
 *   its letters away from the sent text (at least 2). A prediction or a
 *   first word tapped into the empty box is one word, so it is never taken
 *   for a longer message's copy, and dictating the next message only trips
 *   it when it is nearly the same message.
 * - A message of one word: the copy is one word too, within a letter of its
 *   length, and is the same word with a letter or two added, removed,
 *   changed or swapped, in any case ("thnaks" back as "Thanks"). A one-word prediction tapped within the
 *   window that is that close to the word just sent is taken for the copy:
 *   the price of catching the copy at all.
 *
 * A message shorter than `ECHO_MIN` code points has no copy check, since a
 * member repeating "k" or an emoji types exactly what was sent.
 */
function isCopyOfSent(next: string, sent: string): boolean {
  if (Array.from(sent.trim()).length < ECHO_MIN) return false;
  const was = wordsOf(sent);
  const now = wordsOf(next);
  if (now.length === 0) return false;
  if (was.length === 1) {
    if (now.length !== 1) return false;
    const before = Array.from(was[0].toLocaleLowerCase());
    const after = Array.from(now[0].toLocaleLowerCase());
    // Within a letter of the sent word's length, so the first letter of the
    // next message is never a short word's copy ("h" after "hey").
    if (Math.abs(before.length - after.length) > 1) return false;
    return editDistance(before, after) <= 2;
  }
  if (now.length < 2 || Math.abs(now.length - was.length) > 1) return false;
  const before = Array.from(was.join(" "));
  const after = Array.from(now.join(" "));
  const allowed = Math.max(2, Math.floor(before.length * 0.15));
  if (Math.abs(before.length - after.length) > allowed) return false;
  return editDistance(before, after) <= allowed;
}

/**
 * Makes the box on screen actually empty after a send, not only the draft.
 *
 * A send empties the draft, and React Native passes that to the native field
 * as a `setTextAndSelection` command stamped with the last event count JS has
 * seen. The native field drops a command whose count is behind its own, so if
 * the keyboard had sent an event JS hadn't caught up with when Send was tapped
 * (the last keystroke, an autocorrect or a prediction settling), the clear is
 * thrown away and the sent text stays in the box. The draft then reads empty
 * while the box doesn't, the next keystroke reports the whole old text plus
 * the new letter, and the member can send it again (Winston on iOS,
 * 2026-11-12, #4632; react-native#37722, and Expensify's same composer bug in
 * Expensify/App#37896).
 *
 * iOS autocorrect is a later form of the same thing (Paul, 2026-11-17): a
 * correction pending at the tap is committed after the send, and the whole
 * message comes back with the word fixed ("...do thsy" sent, "...do that"
 * back in the box), after the early retries. Reports on react-native#29073
 * say it doesn't always reach JS as a change; that is not checked on a device
 * here, so both are covered.
 *
 * - A change carrying the box's copy of the sent text (`isCopyOfSent`) is
 *   turned away by `isStaleEcho`. The input then sees its text differ from
 *   `value` and sends the draft again, stamped with the newer count, which
 *   the field accepts. The retries below also start over from that moment,
 *   in case the resend is dropped too.
 * - A copy that never reaches JS is cleared by retrying the clear through
 *   three seconds (`CLEAR_RETRIES_MS`) while the draft is still empty. A
 *   retry against a field the member has typed into since is dropped by the
 *   same count check, so it can't take their new letters, and one against an
 *   already empty field changes nothing. After an edit's save hands back a
 *   non-empty draft there is no retry, so a silent copy there is not caught.
 *
 * The check runs within `COPY_WINDOW_MS` of the tap, while the draft is no
 * longer the sent text, unless the change reads as typing onto the draft (an
 * edit's save hands the box back the member's draft, and that is theirs to
 * type on). The first change that isn't a copy closes the window, and so
 * does opening an edit (`endWindow`), so once the member has typed a letter
 * of the next message nothing is turned away. An empty change doesn't close
 * it: an empty box is nobody typing, and the copy can still follow it.
 *
 * What is sent is what the box showed at the tap, typo included: JS learns
 * of the correction only after the message has gone.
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

  const endWindow = useCallback(() => {
    if (sent.current) sent.current.echoOpen = false;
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

  return { markSent, isStaleEcho, endWindow };
}
