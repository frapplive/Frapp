"use client";

import { ASK_COPY } from "@repo/validation";
import type { MenuEntry } from "../ui/menu";
import { Wordmark } from "../ui/wordmark";
import { useAskHost } from "./ask-host";
import { useOpenAsk } from "./ask-open";

/**
 * The ⋯ row that opens Frapp Intelligence beside the open page (#8548), for a
 * member who has it. The panel attaches the page's open record via
 * `useAskPageOpened`.
 */
export function useAskAboutRow(enabled = true): MenuEntry | null {
  const host = useAskHost();
  const openAsk = useOpenAsk();
  if (!enabled || host?.access !== "yes") return null;
  return {
    label: ASK_COPY.name,
    labelNode: <Wordmark role="label" />,
    onSelect: () => openAsk(),
  };
}

/**
 * Inserts a row last before the menu's first separator (and its deletes), or
 * at the end when there is no separator.
 */
export function beforeTheLine(
  entries: readonly MenuEntry[],
  row: MenuEntry | null,
): MenuEntry[] {
  if (!row) return [...entries];
  const at = entries.indexOf("separator");
  if (at < 0) return [...entries, row];
  return [...entries.slice(0, at), row, ...entries.slice(at)];
}
