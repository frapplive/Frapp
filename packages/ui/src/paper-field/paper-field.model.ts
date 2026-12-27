import type { paper } from "@repo/theme/paper";
import type { color } from "@repo/theme/tokens";

/** The ink on each, and the quieter one of what isn't typed yet. */
export const PENS = {
  /** An event's bright end. */
  end: { ink: "paper.ink", quiet: "paper.inkMuted" },
  /** Its dark rest. */
  ticket: { ink: "paper.inkLight", quiet: "paper.inkLight" },
  /** A task's card. */
  task: { ink: "paper.inkLight", quiet: "paper.inkLightMuted" },
  /** The page itself. */
  page: { ink: "text", quiet: "textMuted" },
} as const satisfies Record<
  string,
  Record<"ink" | "quiet", keyof typeof color | `paper.${keyof typeof paper}`>
>;

/**
 * Typing in the words' own place and dress: a new event's name on its ticket,
 * a step on its task, a decision on the page. It draws nothing of its own:
 * what it is on is its box. Long words wrap.
 */
export type PaperFieldProps = {
  on?: keyof typeof PENS;
  /** Return starts a new line. */
  breaks?: boolean;
  value: string;
  onChange: (value: string) => void;
  label: string;
};

/** What is kept of what was typed or pasted: one line, unless it `breaks`. */
export const written = (typed: string, breaks: boolean) =>
  breaks ? typed : typed.replace(/\s*\n\s*/g, " ");
