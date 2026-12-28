"use client";

import { SKIN_TONES, withSkinTone } from "@repo/chat-core/emoji-skin";
import { CHAT_PICKER_WORDS } from "@repo/validation";
import type { ReactNode } from "react";
import { Emoji } from "../emoji/emoji.web";
import { FOCUS_CLASS, REACH_CLASS } from "../focus/focus.web";
import { IconButton } from "../icon-button/icon-button.web";
import { webLook } from "../look/web";
import type { EmojiGridLook } from "./emoji-grid.look";
import {
  type EmojiLineProps,
  type EmojiSectionsProps,
  HAND,
  sectionSymbol,
  type SkinToneButtonProps,
  type SkinTonesProps,
} from "./emoji-grid.model";

export { EMOJI_NAME_HEIGHT } from "./emoji-grid.model";

const uiClass = webLook<EmojiGridLook>("emoji-grid");
const TONE_CLASS = `fr:cursor-pointer ${REACH_CLASS} ${FOCUS_CLASS}`;
/** As tall as the list it stands in for. */
const LIST_CLASS = "fr:h-picker-list";

const Drawn = ({ emoji }: { emoji: string }) => (
  <span className={uiClass("emoji")}>
    <Emoji emoji={emoji} />
  </span>
);

/** A section's name, which stays over the list while its lines scroll. */
export const EmojiSectionName = ({ children }: { children: string }) => (
  <p role="presentation" className={uiClass("name")}>
    {children}
  </p>
);

/**
 * One line of the grid. The keys stay in the search field, which points at
 * the emoji that is `lit`; the pointer moves it, and a press picks without
 * taking the focus. Only a pointer that moved: lines the arrows scroll under
 * a resting one enter it too, and would take the highlight from the keys.
 */
export function EmojiLine({
  emojis,
  columns,
  nameOf,
  onPick,
  lit,
  idOf,
  onPoint,
}: EmojiLineProps & {
  /** Which of the line's emoji the keys are on, by its place in it. */
  lit: number | null;
  /** The id the field names one by. */
  idOf: (column: number) => string;
  onPoint: (column: number) => void;
}) {
  return (
    <div role="presentation" className={uiClass("line")}>
      {emojis.map((emoji, column) => (
        <div
          key={emoji}
          id={idOf(column)}
          role="option"
          aria-selected={column === lit}
          data-highlighted={column === lit ? "" : undefined}
          aria-label={nameOf(emoji)}
          onMouseMove={column === lit ? undefined : () => onPoint(column)}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onPick(emoji)}
          className={uiClass("cell", { lit: "fill" }, "fr:cursor-pointer")}
        >
          <Drawn emoji={emoji} />
        </div>
      ))}
      {Array.from({ length: columns - emojis.length }, (_, index) => (
        <span key={index} className={uiClass("gap")} />
      ))}
    </div>
  );
}

/** Opens the tones, wearing the one that is theirs. */
export const SkinToneButton = ({
  tone,
  open,
  onPress,
}: SkinToneButtonProps) => (
  <IconButton
    label={CHAT_PICKER_WORDS.skinToneNamed(CHAT_PICKER_WORDS.skinTones[tone])}
    word={CHAT_PICKER_WORDS.skinTone}
    track="emoji-picker: skin tone"
    aria-expanded={open}
    onClick={onPress}
  >
    <Drawn emoji={withSkinTone(HAND, tone)} />
  </IconButton>
);

/** The six tones in a row, while one is chosen. */
export const SkinTones = ({ tone, onPick }: SkinTonesProps) => (
  <div
    role="group"
    aria-label={CHAT_PICKER_WORDS.skinTone}
    className={uiClass("tones")}
  >
    {SKIN_TONES.map((option) => (
      <button
        key={option}
        type="button"
        aria-pressed={option === tone}
        aria-label={CHAT_PICKER_WORDS.skinTones[option]}
        onClick={() => onPick(option)}
        className={uiClass(
          "cell",
          { picked: option === tone ? "yes" : undefined, hover: "fill" },
          TONE_CLASS,
        )}
      >
        <Drawn emoji={withSkinTone(HAND, option)} />
      </button>
    ))}
  </div>
);

/** Where the list would be, when nothing matches what was typed. */
export const NoEmoji = () => (
  <div className={`fr:flex fr:flex-col ${LIST_CLASS}`}>
    <div className={uiClass("none")}>
      <p className={uiClass("noneSays")}>{CHAT_PICKER_WORDS.noEmoji}</p>
    </div>
  </div>
);

/** The emoji the pointer or the arrows are on, by name. */
export const EmojiInHand = ({
  emoji,
  name,
}: {
  emoji?: string;
  name?: string;
}) => (
  <div aria-hidden="true" className={uiClass("hand")}>
    {emoji ? (
      <>
        <Drawn emoji={emoji} />
        <span className={uiClass("handName", {}, "fr:truncate")}>{name}</span>
      </>
    ) : null}
  </div>
);

/** A symbol for each section, which goes to it. */
export const EmojiSections = ({ sections, at, onJump }: EmojiSectionsProps) => (
  <div
    role="toolbar"
    aria-label={CHAT_PICKER_WORDS.sections}
    className={uiClass("sections")}
  >
    {sections.map(({ key, name }, index) => (
      <span key={key} className={uiClass("section")}>
        <IconButton
          track="emoji-picker: section"
          size="small"
          symbol={sectionSymbol(name)}
          label={name}
          tone={index === at ? "on" : "plain"}
          aria-current={index === at ? "true" : undefined}
          onClick={() => onJump(index)}
        />
      </span>
    ))}
  </div>
);

/**
 * The panel's own box while what fills it loads, at the height it will have.
 * A popover is placed by the size it opens with, and a shorter stand-in near
 * the window's foot opened below its button, then flipped above it as the
 * panel arrived. What stands in the list's place is `children`.
 */
export const EmojiFrame = ({ children }: { children?: ReactNode }) => (
  <div className="fr:flex fr:flex-col" aria-busy={!children}>
    <div className="fr:mx-3 fr:mt-3 fr:mb-2 fr:h-control" />
    <div className={`fr:grid fr:place-items-center fr:px-3 ${LIST_CLASS}`}>
      {children}
    </div>
    <EmojiInHand />
    <div className={uiClass("sections")}>
      <span className="fr:h-control-small" />
    </div>
  </div>
);
