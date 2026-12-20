import {
  type ReactNode,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
} from "react";
import { roleChipsFor } from "@repo/hooks/mention-chips";
import {
  foldMentionName,
  type MentionChipRole,
  type PickedMentionSpan,
} from "@repo/validation";

/**
 * What the field copies onto the layer, so the layer's words wrap and stand
 * exactly where the field's do: its box, its type and how it breaks lines.
 */
const COPIED = [
  "boxSizing",
  "borderTopWidth",
  "borderRightWidth",
  "borderBottomWidth",
  "borderLeftWidth",
  "borderStyle",
  "paddingTop",
  "paddingBottom",
  "paddingLeft",
  "fontFamily",
  "fontSize",
  "fontWeight",
  "fontStyle",
  "fontVariant",
  "fontStretch",
  "fontFeatureSettings",
  "fontKerning",
  "lineHeight",
  "letterSpacing",
  "wordSpacing",
  "textIndent",
  "textTransform",
  "tabSize",
  "textAlign",
  "direction",
  "whiteSpace",
  "overflowWrap",
  "wordBreak",
] as const;

/**
 * Whether a field draws its words through {@link FieldChips}: give the
 * field this style while it does, so only the layer's words show. Its caret
 * and selection stay the field's own.
 */
export function fieldChipsStyle(
  chips: readonly PickedMentionSpan[],
): { color: "transparent" } | undefined {
  return chips.length > 0 ? { color: "transparent" } : undefined;
}

/**
 * A text field's words with each picked `@` drawn as the chip its message
 * will draw (`MENTION_CLASS` in message-body.tsx): the role's colour where it
 * paints one (`roleChipsFor`, the message chip's rule), else the chapter's.
 * The phone's field draws the same spans (#8369, #8370).
 *
 * A textarea can't colour its own words, so this is a layer over it, as
 * Slack's and GitHub's web fields do: the same words in the same box, type
 * and scroll, the field's own words made transparent (`fieldChipsStyle`)
 * under it. It never takes a press. Its chips keep the field's weight, since
 * a wider bold would part the words from the caret: the colour alone says
 * it is a chip, and the message draws it semibold once sent.
 *
 * Render it right after the field, under the same parent: it stands on the
 * field's own place in that parent's positioned ancestor.
 */
export function FieldChips({
  field,
  words,
  chips,
  roles,
}: {
  field: RefObject<HTMLTextAreaElement | null>;
  words: string;
  chips: readonly PickedMentionSpan[];
  roles: readonly MentionChipRole[];
}) {
  const layer = useRef<HTMLDivElement | null>(null);
  const shown = chips.length > 0;

  // Laid over the field each time either draws, as it scrolls, and as it
  // grows or the window changes its width.
  useLayoutEffect(() => {
    if (shown) fitLayer(field.current, layer.current);
  });
  useEffect(() => {
    const node = field.current;
    if (!shown || !node) return;
    const fit = () => fitLayer(node, layer.current);
    node.addEventListener("scroll", fit);
    const sized =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(fit);
    sized?.observe(node);
    return () => {
      node.removeEventListener("scroll", fit);
      sized?.disconnect();
    };
  }, [field, shown]);

  if (!shown) return null;
  const roleChips = roleChipsFor(
    chips.flatMap((chip) =>
      chip.pick === "role"
        ? [{ kind: "role" as const, id: chip.id, label: chip.token }]
        : [],
    ),
    roles,
  );
  const runs: ReactNode[] = [];
  let at = 0;
  for (const chip of chips) {
    if (chip.start > at) runs.push(words.slice(at, chip.start));
    const tint =
      chip.pick === "role"
        ? roleChips.get(foldMentionName(chip.token))?.color
        : null;
    runs.push(
      <span
        key={chip.start}
        data-chip={chip.pick}
        className="fr:text-accent-text"
        style={tint ? { color: tint } : undefined}
      >
        {words.slice(chip.start, chip.end)}
      </span>,
    );
    at = chip.end;
  }
  if (at < words.length) runs.push(words.slice(at));
  // A last empty line holds its room in a field but not in a block, so the
  // layer could not scroll as far as the field.
  if (words.endsWith("\n")) runs.push("\u200b");
  return (
    <div
      ref={layer}
      aria-hidden="true"
      data-testid="field-chips"
      className="fr:pointer-events-none fr:absolute fr:m-0 fr:overflow-hidden fr:border-transparent fr:bg-transparent fr:text-text"
    >
      {runs}
    </div>
  );
}

/** Lays `layer` over `node`: its place, size, type and scroll. */
function fitLayer(
  node: HTMLTextAreaElement | null,
  layer: HTMLDivElement | null,
): void {
  if (!node || !layer) return;
  const style = getComputedStyle(node);
  for (const key of COPIED) layer.style[key] = style[key];
  // The field's bar, where it shows one, narrows its words: the layer's
  // words narrow by as much.
  const edges =
    (parseFloat(style.borderLeftWidth) || 0) +
    (parseFloat(style.borderRightWidth) || 0);
  const bar = Math.max(0, node.offsetWidth - node.clientWidth - edges);
  layer.style.paddingRight = `${(parseFloat(style.paddingRight) || 0) + bar}px`;
  layer.style.top = `${node.offsetTop}px`;
  layer.style.left = `${node.offsetLeft}px`;
  layer.style.width = `${node.offsetWidth}px`;
  layer.style.height = `${node.offsetHeight}px`;
  layer.scrollTop = node.scrollTop;
}
