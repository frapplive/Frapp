"use client";

import { chapterInitials } from "@repo/validation";
import { useState } from "react";
import styles from "./closing-band.module.css";
import { SetupForm, UNNAMED_CHAPTER } from "./setup-form";

/** The setup form in a room headed by the name being typed into it. */
export function NamedRoom({ startUrl }: { startUrl: string }) {
  const [name, setName] = useState("");
  const shown = name.trim() || UNNAMED_CHAPTER;
  return (
    <div className={styles.room}>
      <p className={styles.name}>
        <i aria-hidden="true">{chapterInitials(shown)}</i>
        <span>{shown}</span>
      </p>
      <SetupForm startUrl={startUrl} name={name} onName={setName} />
    </div>
  );
}
