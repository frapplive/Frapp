"use client";

import { useState } from "react";
import { useSeen, useSequence } from "../building/motion";
import styles from "./lake.module.css";

/** How long it takes, down to the last ring on the water. */
const JUMP = 3_200;

/** The jump into the lake (`children`). It waits until half the lake is on screen, and nobody sees it twice. */
export function Jump({ children }: { children: React.ReactNode }) {
  const [halfway, seen] = useSeen<HTMLElement>();
  const [over, setOver] = useState(false);
  useSequence(seen, [[JUMP, () => setOver(true)]]);
  return (
    <div
      className={styles.scene}
      data-jump={over ? "over" : seen ? "on" : undefined}
    >
      <i ref={halfway} className={styles.halfway} />
      {children}
    </div>
  );
}
