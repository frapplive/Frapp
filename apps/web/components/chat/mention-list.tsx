"use client";

import { forwardRef, useRef } from "react";
import type { MemberAvatarTint } from "@repo/hooks";
import { ASK_COPY, mentionRoleLine } from "@repo/validation";
import { FrappCrest } from "@/components/ask/frapp-crest";
import { RolesGlyph } from "@/components/layout/nav-glyphs";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn, initials } from "@/lib/utils";
import {
  useSuggestionListKeys,
  type SuggestionListHandle,
} from "./suggestion-list";

/** One roster member, or one role, as offered to the `@`-mention popup. */
export interface MentionSuggestionItem {
  /**
   * A role row reaches everyone holding it once the server resolves it. The
   * `ask` row is Frapp itself (#4713): picking it makes the message a
   * question, answered to the member alone.
   */
  kind: "member" | "role" | "ask";
  /** `users.id`, or the role's id. */
  id: string;
  /**
   * The mention node's serialized text label (`mentionPickLabel` in
   * `@repo/validation`): the name as written, "Winston Hewitt", when it can
   * be read back whole, else the name reduced to letters, digits, and marks.
   * This is what gets sent, not `displayName`; see that function's comment
   * for why.
   */
  label: string;
  displayName: string;
  avatarUrl: string | null;
  /**
   * What a role row names: `role`, `tier` or `group` (#4076), which its hint
   * says, so a tier and a role sharing a name read apart.
   */
  roleKind?: string;
  /** A group row's kind, which its hint names ("Pledge class", #6317). */
  groupKind?: string | null;
  /**
   * A role row's colour (#6744): its own, else the one the API derived, so
   * no two role rows look alike. `null` for `@everyone`, `@here` and a row
   * an older API sent with no colour.
   */
  hue?: string | null;
  /** A role row's tier's name, which its line names (#6744). */
  tier?: string | null;
  /** How many people a role row's mention notifies (#6744). */
  memberCount?: number | null;
  /** A member row's initials paint (#3860); `null` on a role row. */
  avatarTint?: MemberAvatarTint | null;
  /**
   * The picked member's `users.id`, on a member row only (#3835). Picking
   * spreads the row onto the mention node's attributes, so this lands on the
   * node and rides the send as a pick (`editorMentionPicks`).
   */
  memberId?: string | null;
}

export type MentionListHandle = SuggestionListHandle;

/**
 * The fields of `@tiptap/suggestion`'s `SuggestionProps` this popup actually
 * reads. Typed narrowly (rather than the full `SuggestionProps`) so a test
 * can render this component in isolation without stubbing out
 * `editor`/`range`/`query`/`mount`/etc. — fields real only in the mounted,
 * imperatively-rendered production usage in `mention-suggestion.ts`.
 */
export interface MentionListProps {
  items: MentionSuggestionItem[];
  command: (item: MentionSuggestionItem) => void;
  /**
   * True for the plugin's own intermediate dispatch that precedes every real
   * one — `@tiptap/suggestion` always fires `{ items: [], loading: true }`
   * first (unless `minQueryLength`/`initialItems` are configured, which this
   * popup doesn't) and only reports the real, filtered `items` a tick later.
   * Without this the popup would flash "No matching members." on every
   * keystroke, even mid-query with real matches on screen a moment before.
   */
  loading?: boolean;
}

/**
 * The `@`-mention autocomplete popup. Mounted imperatively by
 * `mention-suggestion.ts` via `ReactRenderer` — not rendered in the normal
 * React tree — so keyboard handling is exposed through a ref (the tiptap
 * suggestion plugin forwards `onKeyDown` from the editor here) rather than
 * through DOM event listeners on this component.
 *
 * Mirrors `SlashPalette`'s list-with-selection shape, but as a bare anchored
 * dropdown instead of a `Dialog` — a mention is typed inline, so taking over
 * the screen the way the command-launcher palette does would be jarring.
 */
export const MentionList = forwardRef<MentionListHandle, MentionListProps>(
  function MentionList({ items, command, loading }, ref) {
    // Stale-while-revalidate: hold the last real (non-loading) result set
    // and keep showing it through the plugin's built-in loading dispatch,
    // rather than clearing to empty and back on every keystroke — see the
    // `loading` doc comment above.
    const lastItemsRef = useRef<MentionSuggestionItem[]>(items);
    if (!loading) {
      lastItemsRef.current = items;
    }
    const displayItems = loading ? lastItemsRef.current : items;

    const {
      selectedIndex: clampedIndex,
      setSelectedIndex,
      pick: selectItem,
      listRef,
    } = useSuggestionListKeys(ref, displayItems, command);

    if (displayItems.length === 0) {
      return (
        <div
          role="listbox"
          aria-label="Matching members and roles"
          className="w-64 rounded-md border border-border bg-popover p-2 text-caption text-muted-foreground"
        >
          No matching members.
        </div>
      );
    }

    return (
      <div
        ref={listRef}
        role="listbox"
        aria-label="Matching members and roles"
        className="max-h-64 w-64 overflow-y-auto rounded-md border border-border bg-popover p-1 text-popover-foreground"
      >
        {displayItems.map((item, index) => (
          <button
            key={item.id}
            type="button"
            role="option"
            aria-selected={index === clampedIndex}
            /*
             * There is no hover fill, deliberately: `onMouseEnter` below makes
             * the hovered row the SELECTED row, so selection is the hover
             * feedback and a second recipe can only disagree with it.
             *
             * This carried `hover:bg-surface-2`, which no config or stylesheet
             * has ever defined, so it emitted nothing (#1423). Repointing it at
             * a real fill is what surfaces the problem: the keyboard handler
             * moves selection without the pointer moving, so a row left under a
             * stationary cursor keeps `:hover` while another row is selected,
             * and any fill here paints a second row that looks chosen. The
             * selected row takes `--card-hover`, the step above the ladder this
             * list is seated on (`--popover`), as every menu does.
             */
            className={cn(
              "flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-caption",
              index === clampedIndex && "bg-card-hover text-foreground",
            )}
            onMouseEnter={() => setSelectedIndex(index)}
            onClick={() => selectItem(index)}
          >
            {item.kind === "ask" ? (
              // Frapp's own mark, in the chapter's colour on the chapter's
              // tint, so the first row reads as Frapp at a glance rather than
              // as another grey disc beside the roles (#5476).
              <span
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent-subtle"
                aria-hidden="true"
                data-mention-ask-glyph
              >
                <FrappCrest className="h-[14px] w-[12px] text-primary" />
              </span>
            ) : item.kind === "role" ? (
              // A role has no face, so its 24px slot holds the Roles nav glyph
              // (the same silhouette as the sidebar's Roles and mobile's row)
              // on the fill an initials avatar takes, drawn in the role's
              // colour so roles read apart at a glance (#6744, Winston
              // 2026-12-03; was neutral, components.md § A row that mentions you).
              // Never the accent. `@everyone` and `@here` stay neutral.
              <span
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-popover"
                aria-hidden="true"
                data-mention-role-glyph
                // Palette literal: chapter data rendered as a raw swatch; the
                // glyph paints in `currentColor`.
                style={item.hue ? { color: item.hue } : undefined}
              >
                <RolesGlyph
                  className={cn(
                    "h-3.5 w-3.5",
                    !item.hue && "text-muted-foreground",
                  )}
                />
              </span>
            ) : (
              <Avatar className="h-6 w-6 shrink-0" aria-hidden="true">
                {item.avatarUrl ? (
                  <AvatarImage src={item.avatarUrl} alt="" />
                ) : null}
                <AvatarFallback className="text-[10px]" tint={item.avatarTint}>
                  {initials(item.displayName)}
                </AvatarFallback>
              </Avatar>
            )}
            {item.kind === "role" ? (
              // The name, and under it who the mention notifies (#6744).
              <span className="min-w-0 flex-1">
                <span className="block truncate">{item.displayName}</span>
                <span className="block truncate text-muted-foreground">
                  {/* Its tier, or what it is, and who it notifies
                      ("Officers · 4 people"); `@everyone` and `@here` say who
                      they reach (`mentionRoleLine`, shared with mobile). */}
                  {mentionRoleLine({
                    name: item.displayName,
                    kind: item.roleKind,
                    group_kind: item.groupKind,
                    tier: item.tier,
                    member_count: item.memberCount,
                  })}
                </span>
              </span>
            ) : (
              <span className="min-w-0 flex-1 truncate">
                {item.displayName}
              </span>
            )}
            {item.kind === "ask" ? (
              // What picking it does, said before it is picked.
              <span className="shrink-0 text-muted-foreground">
                {ASK_COPY.mention_hint}
              </span>
            ) : null}
          </button>
        ))}
      </div>
    );
  },
);
