import type { ReactNode } from "react";
import type { SymbolName } from "../symbol/symbol.model";

export type NoticeStripProps = {
  /** What it is about, for a screen reader. */
  label: string;
  symbol?: SymbolName;
  /** The symbol's color, where it says how something stands. */
  tone?: "ok" | "warn";
  title?: string;
  line?: string | null;
  /** Its buttons, the one it is for last. */
  asks?: ReactNode;
  /** Left out where it is still true until something is done. */
  dismiss?: { label: string; word?: string; onPress: () => void };
  /** A card of its own, with its line under its title. */
  card?: boolean;
};

/** What stands between a bar's title and its line, where it has both. */
export const noticeBetween = ({
  title,
  line,
}: Pick<NoticeStripProps, "title" | "line">) => {
  if (!title || !line) return null;
  return title.endsWith(".") ? " " : " · ";
};

export const noticeStripPicks = ({
  card,
  title,
  tone,
  dismiss,
}: Pick<NoticeStripProps, "card" | "title" | "tone" | "dismiss">) =>
  ({
    as: card ? "card" : undefined,
    says: title ? undefined : "line",
    tone,
    wash: card && tone === "warn" ? "warn" : undefined,
    end: card && !dismiss ? "bare" : undefined,
  }) as const;
