"use client";

import { type KeyboardEvent, useId, useState } from "react";
import { scrollWithin } from "@repo/ui/web/scroll-within";

/**
 * The lines of a card that a field drives: the cursor stays in the field, Up
 * and Down light a line, and Enter takes the one that is lit.
 */
export function useLitLine({
  lines,
  first = false,
  take,
}: {
  /** How many there are, or 0 while there is no card. */
  lines: number;
  /** Whether Enter takes the first before any was moved to. */
  first?: boolean;
  take: (index: number) => void;
}) {
  const card = useId();
  const [moved, setMoved] = useState<number | null>(null);
  const lineId = (index: number) => `${card}-${index}`;
  const lit =
    lines === 0
      ? null
      : moved !== null
        ? Math.min(moved, lines - 1)
        : first
          ? 0
          : null;

  const keys = (event: KeyboardEvent<HTMLInputElement>) => {
    // An input method's Enter finishes the word.
    if (lines === 0 || event.nativeEvent.isComposing) return;
    if (event.key === "Enter" && lit !== null) {
      event.preventDefault();
      take(lit);
      return;
    }
    const by = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!by || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
      return;
    event.preventDefault();
    const next =
      lit === null
        ? by > 0
          ? 0
          : lines - 1
        : Math.max(0, Math.min(lines - 1, lit + by));
    setMoved(next);
    scrollWithin(document.getElementById(lineId(next)));
  };

  return {
    lit,
    lineId,
    keys,
    /** For the field: the line a screen reader is on. */
    active: lit === null ? undefined : lineId(lit),
    /** Something else is being typed. */
    startOver: () => setMoved(null),
  };
}
