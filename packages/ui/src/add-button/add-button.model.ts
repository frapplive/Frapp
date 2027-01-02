import type { MenuAction } from "../menu/menu.model";

/**
 * The plus beside a heading, which adds to what the heading names. With one
 * thing to add a press starts it; with more it opens the list of them, so
 * nobody meets a menu of one. With nothing to add it isn't drawn.
 */
export type AddButtonProps = {
  /**
   * What it adds, and to what: "Add files", "Upload to Finance". A screen
   * reader hears it away from its heading.
   */
  label: string;
  /** What this person may add here, in order. */
  adds: readonly MenuAction[];
  /** Left out, it stands on the grey fill. `plain` beside a "..." that has none. */
  surface?: "filled" | "plain";
};

/** What one press does: the one thing there is to add, or null for a list. */
export const onlyAdd = (adds: AddButtonProps["adds"]) =>
  adds.length === 1 ? adds[0]! : null;
