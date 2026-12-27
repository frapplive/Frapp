"use client";

import { useState, type ReactNode } from "react";
import {
  importedReactionGlyph,
  selectImportedReactions,
} from "@repo/chat-core/imported-reactions";
import { reactionPick } from "@repo/chat-core/reaction-spelling";
import { reactedByLabel, reactionEntries } from "@repo/chat-core/reactors";
import type { ChatMessage } from "@repo/chat-core/types";
import {
  CHAT_PICKER_WORDS,
  MESSAGE_MENU_WORDS,
  MESSAGE_WORDS,
} from "@repo/validation";
import { cn } from "../ui/cn";
import { Emoji } from "@repo/ui/web/emoji";
import { FOCUS_CLASS } from "@repo/ui/web/focus";
import { HoverWord } from "@repo/ui/web/hover-word";
import { IconButton } from "@repo/ui/web/icon-button";
import { SkeletonControl } from "../ui/states";
import { recordEmojiUse, useQuickReactions } from "./emoji-choices";
import { EmojiPicker } from "./emoji-picker";
import type { RowKit } from "./row-kit";

const CHIP_CLASS =
  "fr:inline-flex fr:h-chip fr:cursor-pointer fr:items-center fr:gap-1.5 fr:rounded-full fr:border fr:px-2 fr:text-small fr:font-semibold fr:tabular-nums";
const CHIP_ON_CLASS =
  "fr:border-accent-border fr:bg-accent-subtle-bg fr:text-accent-text";
const CHIP_OFF_CLASS =
  "fr:border-line fr:bg-fill-hover fr:text-text fr:hover:bg-fill-active";

/**
 * Reacts with `emoji`, or takes the member's own back (`reactionPick`). Only
 * an add counts toward the member's frequent emoji.
 */
export function reactWith(kit: RowKit, message: ChatMessage, emoji: string) {
  const pick = reactionPick(message, emoji, kit.viewerId);
  if (pick.adds) recordEmojiUse(pick.emoji);
  kit.toggleReaction(message, pick.emoji);
}

/**
 * The toolbar's quick reactions (#6735, direction A): the member's four most
 * used emoji, or the four defaults until they have their own, one press
 * each, as Slack's hover bar offers. Named by the emoji
 * itself, which a screen reader reads by its name: the catalogue of names
 * stays in the picker's chunk.
 */
export function QuickReactions({
  message,
  kit,
}: {
  message: ChatMessage;
  kit: RowKit;
}) {
  const ranked = useQuickReactions();
  // A press re-ranks the row; the buttons hold still until the pointer or
  // the focus leaves them, so a quick second click lands where the first
  // did rather than on the emoji that slid under it.
  const [held, setHeld] = useState<readonly string[] | null>(null);
  const quick = held ?? ranked;
  return (
    <span
      // Under a finger each 32 button reaches 44 (`REACH_CLASS`): the gaps
      // open so no reach covers the emoji beside it (#6940).
      className="fr:flex fr:items-center fr:gap-0.5 fr:pointer-coarse:gap-3"
      onPointerLeave={() => setHeld(null)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setHeld(null);
      }}
    >
      {quick.map((emoji) => (
        <IconButton
          track="message-row: react with"
          key={emoji}
          size="small"
          label={CHAT_PICKER_WORDS.reactWith(emoji)}
          onClick={() => {
            setHeld(quick);
            reactWith(kit, message, emoji);
          }}
        >
          <span className="fr:text-body">
            <Emoji emoji={emoji} />
          </span>
        </IconButton>
      ))}
    </span>
  );
}

/**
 * The reaction chips a row draws. Keyed by the stored action (`reaction:` and
 * the emoji), as today's chips read them, after the viewer's block list: a
 * blocked member's reaction is neither counted nor named (#2632). An imported
 * message's reactions (Discord, #7870) are totals only, as today's chat draws
 * them, since who reacted came over as a count.
 */
function drawnReactions(message: ChatMessage, kit: RowKit) {
  const entries = reactionEntries(kit.reactionsOf(message));
  const imported = selectImportedReactions(message.kind, message.payload);
  return { entries, imported, coming: kit.reactionsComing?.(message) ?? 0 };
}

/** Whether a row draws any reaction chip. */
export function hasReactions(message: ChatMessage, kit: RowKit): boolean {
  const { entries, imported, coming } = drawnReactions(message, kit);
  return entries.length + imported.length + coming > 0;
}

/** The reactions under a message (R6Chat): tap one to add yours or take it back. */
export function Reactions({
  message,
  kit,
  own,
  picking,
  onPickingChange,
  overlap = false,
}: {
  message: ChatMessage;
  kit: RowKit;
  /** Under the viewer's own bubble: a wrapped line of chips sits right too. */
  own: boolean;
  picking: boolean;
  onPickingChange: (open: boolean) => void;
  /**
   * Bubbles, straight under the bubble: on its lower corner, the speaker's
   * side, overlapping it by 8, each chip on an opaque base so the bubble
   * doesn't show through its tint.
   */
  overlap?: boolean;
}) {
  const { entries, imported, coming } = drawnReactions(message, kit);
  if (entries.length + imported.length + coming === 0) return null;
  const onBase = (key: string, chip: ReactNode) =>
    overlap ? (
      <span
        key={key}
        data-slot="chip-base"
        className="fr:inline-flex fr:rounded-full fr:bg-raised"
      >
        {chip}
      </span>
    ) : (
      chip
    );
  return (
    <div
      data-slot="reactions"
      data-overlap={overlap || undefined}
      className={cn(
        "fr:flex fr:flex-wrap fr:items-center fr:gap-1.5",
        overlap ? "fr:relative fr:-mt-2 fr:max-w-bubble fr:px-2" : "fr:mt-1.5",
        own && "fr:justify-end",
      )}
    >
      {imported.map((reaction) => {
        const glyph = importedReactionGlyph(reaction);
        const key = `imported:${reaction.emoji}:${reaction.name ?? ""}`;
        return onBase(
          key,
          <span
            key={key}
            role="img"
            aria-label={MESSAGE_WORDS.importedReaction(reaction.count, glyph)}
            data-slot="imported-reaction"
            className={cn(CHIP_CLASS, CHIP_OFF_CLASS, "fr:pointer-events-none")}
          >
            <span aria-hidden="true">
              {glyph === reaction.emoji ? <Emoji emoji={glyph} /> : glyph}
            </span>
            <span aria-hidden="true">{reaction.count}</span>
          </span>,
        );
      })}
      {entries.map(({ emoji, users }) => {
        const mine = !!kit.viewerId && users.includes(kit.viewerId);
        return onBase(
          emoji,
          <HoverWord
            key={emoji}
            // "Reacted with 👍 by You, Alex Brandt and 3 others" (#6627).
            word={reactedByLabel(emoji, users, kit.viewerId, kit.nameOf)}
            verbatim
          >
            <button
              type="button"
              aria-pressed={mine}
              aria-label={MESSAGE_WORDS.reactedWith(users.length, emoji)}
              disabled={!kit.canReact}
              onClick={() => kit.toggleReaction(message, emoji)}
              className={cn(
                CHIP_CLASS,
                mine ? CHIP_ON_CLASS : CHIP_OFF_CLASS,
                FOCUS_CLASS,
              )}
            >
              <span aria-hidden="true">
                <Emoji emoji={emoji} />
              </span>
              {users.length}
            </button>
          </HoverWord>,
        );
      })}
      {Array.from({ length: coming }, (_, chip) =>
        onBase(
          `coming:${chip}`,
          <SkeletonControl
            key={`coming:${chip}`}
            size="chip"
            className="fr:w-control fr:rounded-full"
          />,
        ),
      )}
      {kit.canReact
        ? onBase(
            "react",
            <EmojiPicker
              open={picking}
              onOpenChange={onPickingChange}
              side="bottom"
              align="start"
              countsPick={false}
              onPick={(emoji) => reactWith(kit, message, emoji)}
              trigger={
                <IconButton
                  symbol="react"
                  label={MESSAGE_MENU_WORDS.react}
                  size="small"
                />
              }
            />,
          )
        : null}
    </div>
  );
}
