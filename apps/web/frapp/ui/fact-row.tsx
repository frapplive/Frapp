"use client";

import type { ReactNode, Ref } from "react";
import { OWN_PROFILE_WORDS as WORDS } from "@repo/hooks/own-profile";
import { Fact } from "@repo/ui/web/fact";
import { AboutMark } from "@repo/ui/web/word-mark";
import { cn } from "./cn";
import { CopyButton } from "./copy-button";
import {
  FOCUS_CLASS,
  FOCUS_INSIDE_CLASS,
  REACH_CLASS,
} from "@repo/ui/web/focus";
import { HoverWord } from "@repo/ui/web/hover-word";
import { pressAttributes } from "@repo/ui/web/press-name";
import { Group } from "./row";
import { SkeletonWords } from "@repo/ui/web/skeleton";
import { Symbol } from "@repo/ui/web/symbol";

/** Facts in a box of their own, ruled apart: your Profile's. */
export function Facts({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <Group aria-label={label} className="fr:divide-y fr:divide-line">
      {children}
    </Group>
  );
}

/**
 * A fact (`@repo/ui`'s `fact`) and what its press does, on your Profile or a
 * member's card, as the phone's `ui/fact-row.tsx`. A press,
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
}: {
  label: string;
  /** `null` reads Add: one of your chapter's own fields you haven't filled in. */
  value?: string | null;
  /** Who else sees it, as a struck-through eye with that word. */
  mark?: string | null;
  /** What pointing at the value adds: "3rd of 47". */
  word?: string | null;
  /** The value as a link: an email's `mailto:`. */
  href?: string;
  /** Copy beside the value, and what it takes where that isn't what shows. */
  copy?: { value: string; label: string; failed: string } | null;
  /** What changes it where it stands, in the value's place: a switch, a pick. */
  control?: ReactNode;
  /** A press goes to a page of its own. */
  opens?: boolean;
  /** On a card, outside a box of facts: a shorter line, at the card's edge. */
  plain?: boolean;
  /** What a press is recorded as. */
  track?: string;
  onPress?: () => void;
  /** The press itself. */
  ref?: Ref<HTMLButtonElement>;
}) {
  const said = value ?? WORDS.add;
  const place = plain ? "card" : "box";
  const after = mark ? <AboutMark word={mark} mark="hidden" /> : null;
  if (onPress) {
    const press = (
      <button
        ref={ref}
        type="button"
        {...pressAttributes(track ?? "Fact")}
        aria-label={[`${label}: ${said}`, word].filter(Boolean).join(", ")}
        onClick={onPress}
        className={cn(
          "fr:min-w-0 fr:flex-1 fr:cursor-pointer fr:rounded-tile fr:border-0 fr:bg-transparent fr:p-0 fr:text-left fr:font-sans fr:transition-colors fr:hover:bg-fill-hover",
          FOCUS_INSIDE_CLASS,
          REACH_CLASS,
        )}
      >
        <Fact
          label={label}
          value={said}
          is={value === null ? "missing" : "known"}
          place={place}
          end={
            opens ? (
              <Symbol name="open" size="small" className="fr:text-text-faint" />
            ) : null
          }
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
        className={cn(
          "fr:min-w-0 fr:rounded-control",
          FOCUS_CLASS,
          REACH_CLASS,
        )}
      >
        {drawn}
      </a>
    ) : word ? (
      <HoverWord word={word}>
        <span
          tabIndex={0}
          className={cn("fr:min-w-0 fr:rounded-control", FOCUS_CLASS)}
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
    <Group className="fr:divide-y fr:divide-line">
      {Array.from({ length: rows }, (_, row) => (
        <div
          key={row}
          role="listitem"
          aria-hidden="true"
          className="fr:flex fr:min-h-row fr:items-center fr:gap-3 fr:px-control-inset"
        >
          <span className="fr:w-fact-label">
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
