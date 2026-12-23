import { ASK_COPY, ASK_NAME_PARTS } from "@repo/validation";
import { cn } from "../ui/cn";

/** The role the words beside the mark are set in. */
const MARK_SIZE_CLASSES = {
  /** A pane's header. */
  title: "fr:text-title",
  /** A row, or a line of an answer's frame. */
  body: "fr:text-body",
  /** A denser row: the `@` list, Search. */
  label: "fr:text-label",
} as const;

export type MarkSize = keyof typeof MARK_SIZE_CLASSES;

/**
 * Frapp Intelligence's name as its own mark (#8548): "Frapp" in the text's
 * colour, "Intelligence" light and in the house gold. It is type, not a
 * picture, so it sits in a line of words on their baseline: put it inside
 * the line it reads with, or in a row aligned by baseline
 * (`fr:items-baseline`), never centred beside words of another size.
 */
export function FrappIntelligenceMark({ size }: { size: MarkSize }) {
  return (
    <span className={cn(MARK_SIZE_CLASSES[size], "fr:whitespace-nowrap")}>
      <span className="fr:font-semibold fr:text-text">
        {ASK_NAME_PARTS.first}
      </span>{" "}
      <span className="fr:font-light fr:text-house-gold">
        {ASK_NAME_PARTS.second}
      </span>
    </span>
  );
}

/**
 * Words that say Frapp Intelligence, with the name drawn as its mark: "Ask
 * Frapp Intelligence about …". Inline, for inside a row's own line.
 */
export function WithMark({ words, size }: { words: string; size: MarkSize }) {
  const at = words.indexOf(ASK_COPY.name);
  if (at < 0) return <>{words}</>;
  return (
    <>
      {words.slice(0, at)}
      <FrappIntelligenceMark size={size} />
      {words.slice(at + ASK_COPY.name.length)}
    </>
  );
}
