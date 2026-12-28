import type { ReactNode } from "react";

export type SaidCardProps = {
  /** What happened, which is its name for a screen reader too. */
  title: string;
  /** What was said, in their own words. */
  quote?: string | null;
  /** When, and by whom. */
  meta?: string | null;
  /** A second muted line, under it. */
  detail?: string | null;
  children?: ReactNode;
  /** Its children are more of what was said: a link, photos. */
  holds?: "more";
};

export const saidCardDrawn = ({ quote, meta, detail }: SaidCardProps) => ({
  quote: quote ? `“${quote}”` : null,
  lines: [meta, detail].filter((line) => !!line) as string[],
});
