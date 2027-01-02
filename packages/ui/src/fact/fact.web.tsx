"use client";

import type { ReactNode, Ref } from "react";
import { CopyButton } from "../copy-button/copy-button.web";
import {
  FOCUS_CLASS,
  FOCUS_INSIDE_CLASS,
  REACH_CLASS,
} from "../focus/focus.web";
import { Group } from "../group/group.web";
import { HoverWord } from "../hover-word/hover-word.web";
import { webLook } from "../look/web";
import { pressAttributes } from "../press-name/press-name.web";
import { RowArrow } from "../row/row.web";
import { SkeletonWords } from "../skeleton/skeleton.web";
import { AboutMark } from "../word-mark/word-mark.web";
import type { FactLook } from "./fact.look";
import {
  factSaid,
  splitAtSign,
  type FactProps,
  type FactRowProps,
} from "./fact.model";

export type { FactRowProps };

const uiClass = webLook<FactLook>("fact");

/** Words that may be an address, which breaks at its @ before anywhere else. */
export function AtSignWords({ words }: { words: string }) {
  const split = splitAtSign(words);
  if (!split) return words;
  return (
    <>
      {split[0]}
      <wbr />
      {split[1]}
    </>
  );
}

/** In a narrow box its label stands over its value, which gets the whole line. */
const FOLD_CLASS =
  "fr:@max-property-fold:flex-wrap fr:@max-property-fold:gap-y-0.5";
const FOLD_LABEL_CLASS = "fr:@max-property-fold:w-full";

/** One fact about a person. What a press does is the caller's. */
export function Fact({
  label,
  value = "",
  is = "known",
  place = "box",
  mark,
  end,
  control,
  around = (drawn) => drawn,
}: FactProps) {
  return (
    <span className={uiClass("frame", { place }, FOLD_CLASS)}>
      <span
        className={uiClass("label", {}, `fr:break-words ${FOLD_LABEL_CLASS}`)}
      >
        {label}
      </span>
      <span className={uiClass("beside")}>
        {control ??
          around(
            <span
              className={uiClass(
                "value",
                { value: is },
                "fr:shrink fr:break-words fr:tabular-nums fr:decoration-line-strong fr:underline-offset-4 fr:hover:decoration-text",
              )}
            >
              <AtSignWords words={value} />
            </span>,
          )}
        {mark}
      </span>
      {end}
    </span>
  );
}

const PRESS_CLASS = `fr:min-w-0 fr:flex-1 fr:cursor-pointer fr:rounded-tile fr:border-0 fr:p-0 fr:text-left fr:font-sans fr:transition-colors ${FOCUS_INSIDE_CLASS} ${REACH_CLASS}`;

/** Facts in a box of their own, ruled apart: your Profile's. */
export function Facts({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <Group
      aria-label={label}
      className="fr:@container fr:divide-y fr:divide-line"
    >
      {children}
    </Group>
  );
}

/**
 * A fact and what its press does, on your Profile or a member's card. A press,
 * where there is one, opens what the fact is about: your own birthday's
 * field, the points behind a total. Nothing on it says "edit", and only a
 * page of more draws a chevron (`opens`).
 */
export function FactRow({
  label,
  value,
  mark,
  word,
  href,
  copy,
  control,
  opens = false,
  plain = false,
  track,
  onPress,
  ref,
}: FactRowProps & {
  /** The value as a link: an email's `mailto:`. */
  href?: string;
  /** Copy beside the value, and what it takes where that isn't what shows. */
  copy?: { value: string; label: string; failed: string } | null;
  /** What changes it where it stands, in the value's place: a switch, a pick. */
  control?: ReactNode;
  /** On a card, outside a box of facts: a shorter line, at the card's edge. */
  plain?: boolean;
  onPress?: () => void;
  /** The press itself. */
  ref?: Ref<HTMLButtonElement>;
}) {
  const said = factSaid(value);
  const place = plain ? "card" : "box";
  const after = mark ? <AboutMark word={mark.word} mark={mark.symbol} /> : null;
  if (onPress) {
    const press = (
      <button
        ref={ref}
        type="button"
        {...pressAttributes(track ?? "Fact")}
        aria-label={[`${label}: ${said}`, word].filter(Boolean).join(", ")}
        onClick={onPress}
        className={uiClass(
          "press",
          { hover: "fill", press: "fill" },
          PRESS_CLASS,
        )}
      >
        <Fact
          label={label}
          value={said}
          is={value === null ? "missing" : "known"}
          place={place}
          end={opens ? <RowArrow /> : null}
        />
      </button>
    );
    return (
      <div role="listitem" className="fr:flex fr:items-center fr:gap-1">
        {word ? <HoverWord word={word}>{press}</HoverWord> : press}
        {after ? <span className="fr:pr-2">{after}</span> : null}
      </div>
    );
  }
  const read = (drawn: ReactNode) =>
    href ? (
      <a
        href={href}
        className={`fr:min-w-0 fr:rounded-control ${FOCUS_CLASS} ${REACH_CLASS}`}
      >
        {drawn}
      </a>
    ) : word ? (
      <HoverWord word={word}>
        <span
          tabIndex={0}
          className={`fr:min-w-0 fr:rounded-control ${FOCUS_CLASS}`}
        >
          {drawn}
          <span className="fr:sr-only">, {word}</span>
        </span>
      </HoverWord>
    ) : (
      drawn
    );
  return (
    <div role="listitem">
      <Fact
        label={label}
        value={said}
        is={href ? "link" : "known"}
        place={place}
        control={control}
        mark={after}
        around={read}
        end={
          copy ? (
            <CopyButton
              track="fact-row: copy"
              value={copy.value}
              label={copy.label}
              failed={copy.failed}
            />
          ) : null
        }
      />
    </div>
  );
}

/** Facts on their way: a label beside its value. */
export function FactBars({ rows = 3 }: { rows?: number }) {
  return (
    <Group className="fr:@container fr:divide-y fr:divide-line">
      {Array.from({ length: rows }, (_, row) => (
        <div
          key={row}
          role="listitem"
          aria-hidden="true"
          className={uiClass("frame", { place: "box" }, FOLD_CLASS)}
        >
          <span className={`fr:w-fact-label ${FOLD_LABEL_CLASS}`}>
            <SkeletonWords size="label" width="long" />
          </span>
          <span className="fr:flex-1">
            <SkeletonWords width="medium" />
          </span>
        </div>
      ))}
    </Group>
  );
}
