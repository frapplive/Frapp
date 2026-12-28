"use client";

import { Children, type ComponentPropsWithRef } from "react";
import { Emoji } from "../emoji/emoji.web";
import { FOCUS_CLASS, REACH_CLASS } from "../focus/focus.web";
import { HoverWord } from "../hover-word/hover-word.web";
import { webLook } from "../look/web";
import { pressAttributes } from "../press-name/press-name.web";
import { Symbol } from "../symbol/symbol.web";
import type { ReactionChipLook } from "./reaction-chip.look";
import {
  chipLive,
  hasPicture,
  type ReactionChipProps,
  type ReactionRowProps,
} from "./reaction-chip.model";

const uiClass = webLook<ReactionChipLook>("reaction-chip");

const OVER_CLASS = "fr:-mt-2 fr:max-w-bubble";
const PRESS_CLASS = `fr:cursor-pointer fr:tabular-nums fr:disabled:cursor-default ${REACH_CLASS} ${FOCUS_CLASS}`;

/** The reactions under a message (R6Chat), in a line that wraps. */
export function ReactionRow({
  overlap = false,
  own = false,
  children,
}: ReactionRowProps) {
  const at = overlap ? "bubble" : "under";
  return (
    <div
      className={uiClass(
        "row",
        { at, side: own ? "own" : undefined },
        overlap ? OVER_CLASS : undefined,
      )}
    >
      {overlap
        ? Children.toArray(children).map((chip, at) => (
            <span key={at} className={uiClass("base")}>
              {chip}
            </span>
          ))
        : children}
    </div>
  );
}

/** One emoji and how many reacted with it: a press adds yours or takes it back. */
export function ReactionChip({
  who,
  onClick,
  ...chip
}: ReactionChipProps & {
  /** Who reacted, on hover: "Reacted with 👍 by You, Alex Brandt". */
  who: string | null;
  onClick: () => void;
}) {
  const { mine, label, enabled } = chip;
  const live = chipLive(chip);
  return (
    <HoverWord word={who} verbatim>
      <button
        type="button"
        aria-pressed={mine}
        aria-label={label}
        disabled={!enabled}
        onClick={onClick}
        className={uiClass(
          "chip",
          { mine: mine ? "yes" : undefined, hover: live, press: live },
          PRESS_CLASS,
        )}
      >
        <Says {...chip} />
      </button>
    </HoverWord>
  );
}

/**
 * A total that came over from another app, which kept no names: nothing to
 * press.
 */
export function ReactionTotal(
  chip: Omit<ReactionChipProps, "mine" | "enabled">,
) {
  return (
    <span role="img" aria-label={chip.label} className={uiClass("chip")}>
      <Says {...chip} mine={false} />
    </span>
  );
}

function Says({
  emoji,
  count,
  mine,
}: Pick<ReactionChipProps, "emoji" | "count" | "mine">) {
  const picks = { mine: mine ? ("yes" as const) : undefined };
  return (
    <>
      <span aria-hidden="true" className={uiClass("says", picks)}>
        {hasPicture(emoji) ? <Emoji emoji={emoji} /> : emoji}
      </span>
      <span aria-hidden="true" className={uiClass("says", picks)}>
        {count}
      </span>
    </>
  );
}

/** The last of the row, which adds another. The picker it opens hangs from it. */
export function ReactionAdd({
  label,
  ...props
}: { label: string } & Omit<
  ComponentPropsWithRef<"button">,
  "aria-label" | "children" | "className"
>) {
  return (
    <HoverWord word={label}>
      <button
        {...pressAttributes(label)}
        type="button"
        aria-label={label}
        className={uiClass(
          "chip",
          { adds: "yes", hover: "fill", press: "fill", open: "fill" },
          PRESS_CLASS,
        )}
        {...props}
      >
        <Symbol name="react" size="small" className="fr:text-text-muted" />
      </button>
    </HoverWord>
  );
}
