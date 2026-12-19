import { useEffect, useEffectEvent, useRef } from "react";
import type { useFieldDictation } from "./use-field-dictation";

type FieldDictation = ReturnType<typeof useFieldDictation>;

/**
 * Send pressed while dictation listens or tidies (Claude's phone app, Paul
 * 2026-12-14): listening stops, and the words are sent once they land. The
 * chat composer and Ask's field both send this way, so it is said once.
 *
 * `target` is what the words were for (a channel and its reply or edit, or
 * Ask's one field): a send held for one target never goes once another has
 * taken over. A try that ended short (refused, nothing heard, interrupted)
 * sends nothing; one that only filled the field sends what fit.
 *
 * - `hold()` is Send's press while dictating.
 * - `cancel()` is the X: it forgets a held send and drops the words, so a
 *   cancelled dictation never sends the draft under it.
 */
export function useSendWhenHeard({
  voice,
  target,
  send,
}: {
  voice: FieldDictation;
  target: string | null;
  send: () => void;
}) {
  const held = useRef<{ target: string | null } | null>(null);
  const phase = voice.dictation.phase;
  const sendHeld = useEffectEvent(() => {
    const was = held.current;
    held.current = null;
    if (was === null || was.target !== target) return;
    const notice = voice.dictation.notice;
    if (notice !== null && notice !== "full") return;
    send();
  });
  useEffect(() => {
    if (phase === "idle") sendHeld();
  }, [phase]);
  return {
    hold: () => {
      held.current = { target };
      if (phase === "listening") voice.dictation.finish();
    },
    cancel: () => {
      held.current = null;
      voice.dictation.cancel();
    },
  };
}
