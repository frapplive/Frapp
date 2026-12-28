import type { ReactNode } from "react";

export type EmptyLineProps = {
  /**
   * The page's line, or `nothingMatchesLine(query)` for a search's. `null`
   * while it isn't known yet that there is nothing: a bar stands in the
   * line's own height.
   */
  line: string | null;
  /** The first action, as a `LinkButton`: "Give a task". */
  action?: ReactNode;
};

export { NO_WORDS } from "@repo/hooks/no-words";
