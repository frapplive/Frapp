import type { ReactNode } from "react";

export type StartLaterProps = {
  label: string;
  /** Before its words: what it changes, as it is now. */
  lead?: ReactNode;
  /** It can't be done yet, and its words say when. */
  held?: boolean;
  /** Its recorded name, where the label is built at runtime. */
  track?: string;
  /** One of a pair with nothing over them (Find your chapter's). */
  strong?: boolean;
};

export const startLaterIs = ({
  held,
  strong,
}: Pick<StartLaterProps, "held" | "strong">) =>
  held ? "held" : strong ? "strong" : undefined;
