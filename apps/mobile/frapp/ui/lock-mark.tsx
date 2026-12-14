import { color } from "../theme";
import { HoverWord } from "./hover-word";
import { Symbol } from "./symbol";

/**
 * Why a value can't be changed here, or who sees it, as a small symbol with
 * its word on a press (#7898; principle 7): a lock beside a name the chapter
 * set or a role out of reach, a closed eye beside a birthday only you see or
 * a field only officers see. Never a "Your role can't…" sentence and never a
 * greyed field: the value beside it is plain text. Web's twin is
 * `apps/web/frapp/ui/lock-mark.tsx`.
 */
export function LockMark({
  word,
  symbol = "lock",
}: {
  /** The reason, or who sees it: "Set by your chapter", "Only you". */
  word: string;
  symbol?: "lock" | "hidden";
}) {
  return (
    <HoverWord word={word}>
      <Symbol
        name={symbol === "lock" ? "lock" : "hide"}
        size="small"
        tint={color.textMuted}
      />
    </HoverWord>
  );
}
