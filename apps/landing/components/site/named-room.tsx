"use client";

import { useState } from "react";
import styles from "./closing-band.module.css";
import { SetupForm, UNNAMED_CHAPTER } from "./setup-form";

/** The letters on a chapter's square: its first two words', or its first two. */
function squareLetters(name: string): string {
  const [first = "", second] = name.split(/\s+/).filter(Boolean);
  return (
    second ? first.charAt(0) + second.charAt(0) : first.slice(0, 2)
  ).toUpperCase();
}

/** The setup form in a room headed by the name being typed into it. */
export function NamedRoom({ startUrl }: { startUrl: string }) {
  const [name, setName] = useState("");
  const shown = name.trim() || UNNAMED_CHAPTER;
  return (
    <div className={styles.room}>
      <p className={styles.name}>
        <i aria-hidden="true">{squareLetters(shown)}</i>
        <span>{shown}</span>
      </p>
      <SetupForm startUrl={startUrl} name={name} onName={setName} />
    </div>
  );
}
