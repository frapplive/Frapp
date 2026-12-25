"use client";

import { ArrowUp, Mic, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { prefersStill } from "../scenes/motion";
import styles from "./phone-composer.module.css";

const A_LETTER_MS = 70;

/** `words` a letter at a time once `typing` is true; all of them at once with reduced motion. */
function useTyped(words: string, typing: boolean): string {
  const [letters, setLetters] = useState(0);
  useEffect(() => {
    if (!typing || letters === words.length) return;
    const still = prefersStill();
    const timer = window.setTimeout(
      () => setLetters(still ? words.length : letters + 1),
      still ? 0 : A_LETTER_MS,
    );
    return () => window.clearTimeout(timer);
  }, [typing, letters, words]);
  return words.slice(0, letters);
}

/**
 * The app's message box on a phone, over the foot of the screen. It is one row
 * with a mic until you start typing, then your words sit over the tools and
 * Send takes the mic's place, as the app's does.
 */
export function PhoneComposer({
  to,
  words = "",
  typing = false,
}: {
  /** Where the message goes, as the empty box says it. */
  to: string;
  /** What you type. */
  words?: string;
  typing?: boolean;
}) {
  const typed = useTyped(words, typing);
  return (
    <div className={styles.box} data-typing={typed ? "" : undefined}>
      <span className={styles.plus}>
        <Plus />
      </span>
      <span className={styles.field}>
        {typed || `Message ${to}`}
        {typed ? <i className={styles.cursor} /> : null}
      </span>
      {typed ? (
        <span className={styles.send}>
          <ArrowUp />
        </span>
      ) : (
        <span className={styles.mic}>
          <Mic />
        </span>
      )}
    </div>
  );
}
