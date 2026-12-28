import type { ReactNode } from "react";

export type MessageNoticeProps = {
  /** `important` in red; a `warning` in the words' own ink. */
  kind?: "important" | "warning";
  /** What it is, before what it says: "1 important message". */
  title?: string;
  says: string;
  /**
   * Pressing it goes to what it is about, further up: one line then, cut
   * short, with an arrow.
   */
  goes?: { label: string; track?: string; onPress: () => void } | null;
  /** What helps, at its end. */
  end?: ReactNode;
  /** An X, for one that can be put away. */
  dismiss?: { label: string; onPress: () => void } | null;
};

/** What decides how it is drawn, worked out once for both drawings. */
export const noticePicks = ({
  kind,
  goes,
  dismiss,
}: Pick<MessageNoticeProps, "kind" | "goes" | "dismiss">) =>
  ({
    symbol: kind ? "problem" : null,
    frame: {
      holds: goes ? "press" : undefined,
      ends: dismiss ? "round" : undefined,
    },
    said: { kind },
  }) as const;
