"use client";

import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type RefObject,
} from "react";
import { Users } from "lucide-react";
import type { MemberAvatarTint } from "@repo/hooks";
import {
  activeMentionQuery,
  COMPOSER_WORDS,
  draftWithMentionPick,
  mentionPickerRows,
  mentionPicksIn,
  mentionRoleHint,
  peopleCountLabel,
  reservedMentionName,
  withMentionPick,
  type MentionCandidate,
  type MentionPick,
  type MentionPickerRow,
} from "@repo/validation";
import { cn } from "../ui/cn";
import { Face } from "../ui/face";
import { MENU_ITEM_CLASS, MENU_SEPARATOR_CLASS } from "../ui/menu";
import { FLOAT_ENTER_CLASS, FLOAT_SURFACE_CLASS } from "../ui/popover";

/**
 * The `@` list (R6Composer, "Mentioning a person or a role"; #6450 step 3d):
 * typing `@` in the composer lists people first, then roles with how many
 * each reaches. In a conversation, a thread's reply and an edit alike.
 *
 * Which rows, in what order, and the text each writes after the `@` are
 * `mentionPickerRows`'s (`@repo/validation`), which the phone's composer
 * draws too, so a pick on either sends the same body. A person picked rides
 * beside the text as a `mention_picks` entry (#3835), so the mention reaches
 * the one picked even if another member shares the name.
 *
 * It opens only on text the member is typing, never on text put in the box
 * for them (an edit loading, a draft coming back), as Discord's does and the
 * phone's has since a tester's report of 2026-11-11. The cursor never leaves
 * the field: the arrows move through the rows, Enter or Tab picks (Shift+Tab
 * still leaves), Escape closes the list and nothing else, and a click picks
 * without taking the focus. With no row to offer it isn't drawn, so Enter
 * sends as ever.
 *
 * Frapp's own row (#4713) is left out: a question for Frapp is held in the
 * new chat until it can ask (`COMPOSER_WORDS.notHereYet`).
 */

/** A role as the list offers it: a subset of `MentionRoleDto`. */
export interface MentionRoleRow {
  role_id: string;
  name: string;
  mentionable: boolean;
  kind?: string;
  group_kind?: string | null;
  /** How many members the mention reaches, here (#6744, #6765). */
  member_count?: number | null;
}

/** A person as the list offers them: a subset of the roster's row. */
export interface MentionMember extends MentionCandidate {
  avatar_url?: string | null;
}

/** Who the `@` offers in one conversation (`useComposerMentions`). */
export interface ComposerMentions {
  members: readonly MentionMember[];
  roles: readonly MentionRoleRow[];
  /** The chapter's names with a space in them (`spacedMentionNames`). */
  spacedNames: readonly string[];
  /** A person's title, their top role's name, beside their name. */
  titleOf: (userId: string) => string | null;
  avatarFor: (userId: string) => string | null;
  avatarTintFor: (userId: string) => MemberAvatarTint;
}

type Row = MentionPickerRow<MentionMember, MentionRoleRow>;

/** A row's key, and its option's id for the field's active descendant. */
const rowKey = (row: Row) =>
  row.kind === "member"
    ? `member-${row.member.user_id}`
    : row.kind === "role"
      ? `role-${row.role.role_id}`
      : "ask";

/**
 * The list's state, read off the field's text and where its cursor is.
 * `text` is what the field shows; `write` puts new text in it, as typing
 * would not (a pick), and the field's own change handler calls `typed`.
 */
export function useMentionList({
  field,
  text,
  write,
  mentions,
  scope,
}: {
  field: RefObject<HTMLTextAreaElement | null>;
  text: string;
  write: (next: string) => void;
  mentions: ComposerMentions | null | undefined;
  /**
   * What the field is writing: a new message, or an edit of one. Picks are
   * kept per scope, so a draft's picks wait while a message is edited.
   */
  scope: string;
}) {
  const [caret, setCaret] = useState<number | null>(null);
  // The last text the member typed. Any other change (a send clearing the
  // box, an edit loading, a pick) forgets it, so the list stays shut.
  const [typedText, setTypedText] = useState<string | null>(null);
  if (typedText !== null && typedText !== text) setTypedText(null);
  const [focused, setFocused] = useState(false);
  // The `@` whose list Escape closed: it stays closed until another starts.
  const [dismissed, setDismissed] = useState<number | null>(null);
  const [highlight, setHighlight] = useState(0);
  const [picks, setPicks] = useState<Record<string, MentionPick[]>>({});
  // An edit's picks end with it, saved or not: a later edit of the same
  // message starts with none. The draft's wait for it.
  const [scopeWas, setScopeWas] = useState(scope);
  if (scope !== scopeWas) {
    setScopeWas(scope);
    if (scopeWas !== DRAFT_SCOPE && picks[scopeWas]) {
      const rest = { ...picks };
      delete rest[scopeWas];
      setPicks(rest);
    }
  }
  // Where the cursor goes once a pick's text has reached the field.
  const pendingCaret = useRef<number | null>(null);

  useEffect(() => {
    const target = pendingCaret.current;
    const node = field.current;
    if (target === null || !node || target > text.length) return;
    pendingCaret.current = null;
    node.setSelectionRange(target, target);
  }, [field, text]);

  const at = Math.min(caret ?? text.length, text.length);
  const active =
    mentions && focused && typedText === text
      ? activeMentionQuery(text, at, mentions.spacedNames)
      : null;
  if (dismissed !== null && active?.start !== dismissed) setDismissed(null);
  const rows: Row[] =
    active && active.start !== dismissed && mentions
      ? mentionPickerRows(mentions.members, mentions.roles, active.query, {
          ask: false,
        })
      : [];
  const open = rows.length > 0;
  // A new query starts at the first row.
  const query = active ? `${active.start}:${active.query}` : null;
  const [highlightFor, setHighlightFor] = useState<string | null>(null);
  if (query !== highlightFor) {
    setHighlightFor(query);
    setHighlight(0);
  }
  const current = open ? Math.min(highlight, rows.length - 1) : -1;

  const pick = (row: Row) => {
    if (!active) return;
    // The text a pick writes, the same on the phone.
    const next = draftWithMentionPick(text, active, row.label);
    if (row.kind === "member") {
      const pick = { user_id: row.member.user_id, label: row.label };
      setPicks((held) => ({
        ...held,
        [scope]: withMentionPick(held[scope] ?? [], pick),
      }));
    }
    setCaret(next.caret);
    if (next.text === text) {
      // Confirming a handle already written changes no text, so no render
      // would move the cursor: it moves now.
      field.current?.setSelectionRange(next.caret, next.caret);
      return;
    }
    pendingCaret.current = next.caret;
    write(next.text);
  };

  const readCaret = () => {
    const node = field.current;
    if (!node) return;
    setCaret(
      node.selectionStart === node.selectionEnd ? node.selectionEnd : -1,
    );
  };

  return {
    open,
    rows,
    current,
    /** The row Enter would pick, which the field points a reader at. */
    activeRow: open ? (rows[current] ?? null) : null,
    pick,
    /** The picks `content` still writes, for its send (`mentionPicksIn`). */
    picksFor: (content: string) => mentionPicksIn(content, picks[scope] ?? []),
    /** After a send or a save: this scope's picks are spent. */
    clearPicks: () =>
      setPicks((held) => {
        if (!held[scope]) return held;
        const rest = { ...held };
        delete rest[scope];
        return rest;
      }),
    /** The field's text changed by typing. */
    typed: (next: string, cursor: number | null) => {
      setTypedText(next);
      setCaret(cursor);
    },
    fieldProps: {
      onSelect: readCaret,
      onFocus: () => setFocused(true),
      onBlur: () => setFocused(false),
    },
    /**
     * The field's keys while the list is open. Answers whether it took the
     * key, so the field's own Enter and Escape stand down.
     */
    onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>): boolean => {
      if (!open || event.nativeEvent.isComposing) return false;
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const step = event.key === "ArrowDown" ? 1 : -1;
        setHighlight((current + step + rows.length) % rows.length);
        return true;
      }
      // Shift+Tab still moves the focus back.
      if ((event.key === "Enter" || event.key === "Tab") && !event.shiftKey) {
        event.preventDefault();
        const row = rows[current];
        if (row) pick(row);
        return true;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        setDismissed(active?.start ?? null);
        return true;
      }
      return false;
    },
  };
}

/** The scope of a new message's picks, which an edit doesn't end. */
export const DRAFT_SCOPE = "draft";

/** The ids the field's combobox points at. */
export function mentionOptionId(listId: string, row: Row) {
  return `${listId}-${rowKey(row)}`;
}

/**
 * The list itself, floating over the field at its width (R6Composer): each
 * person's face, name and title, a line, then each role's symbol, name and
 * how many it reaches. The rows are the menu's, so it reads as the plus's
 * twin.
 */
export function MentionList({
  id,
  rows,
  current,
  mentions,
  onPick,
}: {
  id: string;
  rows: readonly Row[];
  current: number;
  mentions: ComposerMentions;
  onPick: (row: Row) => void;
}) {
  return (
    <ul
      id={id}
      role="listbox"
      aria-label={COMPOSER_WORDS.mentionList}
      className={cn(
        FLOAT_SURFACE_CLASS,
        FLOAT_ENTER_CLASS,
        "fr:absolute fr:inset-x-0 fr:bottom-full fr:m-0 fr:mb-2 fr:list-none fr:p-1.5",
      )}
    >
      {rows.map((row, index) => {
        const after = rows[index - 1];
        // The line between the people and the roles (R6Composer).
        const divide =
          row.kind === "role" && after !== undefined && after.kind !== "role";
        return (
          <li key={rowKey(row)} role="none">
            {divide ? (
              <div aria-hidden="true" className={MENU_SEPARATOR_CLASS} />
            ) : null}
            <div
              id={mentionOptionId(id, row)}
              role="option"
              aria-selected={index === current}
              data-highlighted={index === current ? "" : undefined}
              // A press picks without taking the focus from the field.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => onPick(row)}
              className={cn(MENU_ITEM_CLASS, "fr:text-text")}
            >
              <MentionRowBody row={row} mentions={mentions} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function MentionRowBody({
  row,
  mentions,
}: {
  row: Row;
  mentions: ComposerMentions;
}) {
  if (row.kind === "member") {
    const { member } = row;
    return (
      <>
        <Face
          name={member.display_name}
          src={member.avatar_url ?? mentions.avatarFor(member.user_id)}
          tint={mentions.avatarTintFor(member.user_id)}
          size="small"
        />
        <span className="fr:min-w-0 fr:flex-1 fr:truncate">
          {member.display_name}
        </span>
        <Trailing words={mentions.titleOf(member.user_id)} />
      </>
    );
  }
  if (row.kind === "role") {
    const { role } = row;
    // How many it reaches; `@everyone` and `@here` say who instead, as does
    // a role from an API that sends no count.
    const reach =
      reservedMentionName(role.name) === null &&
      typeof role.member_count === "number"
        ? peopleCountLabel(role.member_count)
        : mentionRoleHint(role.name, role.kind, role.group_kind);
    return (
      <>
        <span
          aria-hidden="true"
          className="fr:grid fr:size-face-small fr:shrink-0 fr:place-items-center fr:text-text-muted fr:[&>svg]:size-icon-small"
        >
          <Users />
        </span>
        <span className="fr:min-w-0 fr:flex-1 fr:truncate">{role.name}</span>
        <Trailing words={reach} />
      </>
    );
  }
  return null;
}

/** The quiet words at a row's end: a title, or how many a role reaches. */
function Trailing({ words }: { words: string | null }) {
  if (!words) return null;
  return (
    <span className="fr:max-w-1/2 fr:shrink-0 fr:truncate fr:text-small fr:font-regular fr:text-text-faint">
      {words}
    </span>
  );
}
