"use client";

import styles from "./unfolding.module.css";
import { useSwitched } from "./switched";

/** A blanket somebody just switched to. It unfolds, and on any other visit it's already lying there. */
export function Unfolding({ children }: { children: React.ReactNode }) {
  return (
    <g className={useSwitched() ? styles.unfolding : undefined}>{children}</g>
  );
}
