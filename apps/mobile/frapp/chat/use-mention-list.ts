import { useEffect, useRef, useState, type RefObject } from "react";
import { Platform, type TextInput } from "react-native";
import {
  useNowDate,
  useRecordMentionOptions,
  useRecordMentionsOn,
  type MemberAvatarTint,
  type RecordMentionOption,
} from "@repo/hooks";
import {
  activeMentionQuery,
  activeTaskMentionQuery,
  draftWithMentionPick,
  draftWithTaskPick,
  mentionPickerRows,
  mentionPicksIn,
  pickedMentionSpans,
  NO_DRAFT_PICKS,
  recordPickLabel,
  rolePickFor,
  rolePicksIn,
  withMentionPick,
  withNewRecordPick,
  withRecordPicksApplied,
  withRolePick,
  type DraftPicks,
  type MentionPick,
  type MentionRolePick,
  type MentionCandidate,
  type MentionPickerRow,
  type RecordMentionPick,
} from "@repo/validation";

/**
 * The phone's `@` and `+` lists (#6996, step 4h of #6851), the twin of
 * web's `useMentionList` (`apps/web/frapp/chat/mention-list.tsx`): the same
 * rows, the same text a pick writes and the same send, so a message picked
 * on either reads the same.
 *
 * Typing `@` lists people first, then roles (`mentionPickerRows`); a person
 * picked rides beside the text as a `mention_picks` entry (#3835), and a
 * role by its saved id as a `role_picks` one (#7614). Typing
 * `+` lists the events, tasks and documents the member can see
 * (`useRecordMentionOptions`), only while no `@` list is open, so the two
 * never stand together; a pick writes `+` and the name (`draftWithTaskPick`)
 * and the send writes the record's token where the label still stands whole
 * (`withRecordPicksApplied`).
 *
 * Either opens only on text the member is typing, never on text put in the
 * box for them (a draft coming back, a pick), as web's does and the phone's
 * has since a tester's report of 2026-11-11. Frapp's own row comes first
 * where Send would ask it (`offersAsk`, #7370), as web's does.
 *
 * The picks live where the draft's words do (`useChatChannel().draftPicks`,
 * #6844), so a draft that comes back after a restart still links what was
 * picked in it. A composer whose words aren't kept beyond it holds its picks
 * itself, and they end with it.
 */

/** A role as the list offers it: a subset of `MentionRoleDto`. */
interface MentionRoleRow {
  role_id: string;
  name: string;
  mentionable: boolean;
  kind?: string;
  group_kind?: string | null;
  /** How many members the mention reaches, here (#6744, #6765). */
  member_count?: number | null;
  /**
   * The role's stored colour (`MentionRoleDto.color`): its row's glyph
   * wears it where it paints readably (`roleColorOrNull`), as its chip in a
   * message does (#7614), else none.
   */
  color?: string | null;
}

/** A person as the list offers them: a subset of the roster's row. */
interface MentionMember extends MentionCandidate {
  avatar_url?: string | null;
}

/** Who the `@` offers in one conversation (`useComposerMentions`). */
export interface ComposerMentions {
  members: readonly MentionMember[];
  roles: readonly MentionRoleRow[];
  /** The chapter's names with a space in them (`spacedMentionNames`). */
  spacedNames: readonly string[];
  /** A person's title, their highest-ranked office (`officeTitle`), beside their name. */
  titleOf: (userId: string) => string | null;
  avatarFor: (userId: string) => string | null;
  avatarTintFor: (userId: string) => MemberAvatarTint;
}

export type MentionRow =
  MentionPickerRow<MentionMember, MentionRoleRow> | RecordMentionOption;

/** A row of the `+` list: an event, a task or a document. */
export const isRecordRow = (row: MentionRow): row is RecordMentionOption =>
  row.kind === "task" || row.kind === "event" || row.kind === "document";

/** What a `+` row picks: the record, and the name its label is written from. */
function recordOf(row: RecordMentionOption): {
  id: string;
  name: string;
} {
  switch (row.kind) {
    case "task":
      return { id: row.task.id, name: row.task.title };
    case "event":
      return { id: row.event.id, name: row.event.name };
    case "document":
      return { id: row.document.id, name: row.document.title };
  }
}

/** A row's key. */
export const mentionRowKey = (row: MentionRow) =>
  row.kind === "member"
    ? `member-${row.member.user_id}`
    : row.kind === "role"
      ? `role-${row.role.role_id}`
      : isRecordRow(row)
        ? `${row.kind}-${recordOf(row).id}`
        : "ask";

type Selection = { nativeEvent: { selection: { start: number; end: number } } };

/** What an edit's picks start from: what the message already holds. */
function editSeed(
  edit:
    | {
        links: readonly RecordMentionPick[];
        people?: readonly MentionPick[];
        roles?: readonly MentionRolePick[];
      }
    | null
    | undefined,
): DraftPicks {
  return {
    ...NO_DRAFT_PICKS,
    people: [...(edit?.people ?? [])],
    links: [...(edit?.links ?? [])],
    ...(edit?.roles?.length ? { roles: [...edit.roles] } : {}),
  };
}

/**
 * The lists' state, read off the field's text and where its caret is.
 * `text` is what the field shows; `write` puts new text in it (the field's
 * own `onChangeText` goes through `fieldProps.onChangeText`, which marks it
 * as typed).
 */
export function useMentionList({
  field,
  text,
  write,
  mentions,
  draftPicks,
  onDraftPicksChange,
  edit = null,
  offersAsk = false,
}: {
  field: RefObject<TextInput | null>;
  /** Frapp is the list's first row: Send here would ask it (#7370). */
  offersAsk?: boolean;
  text: string;
  write: (next: string) => void;
  mentions: ComposerMentions | null | undefined;
  /**
   * The picks in the draft, where its words are kept beyond this composer
   * (`useChatChannel().draftPicks`), with the change that keeps them. Without
   * them the picks live and end with this composer.
   */
  draftPicks?: DraftPicks;
  onDraftPicksChange?: (change: (held: DraftPicks) => DraftPicks) => void;
  /**
   * An edit under way (#6990), as web's `scope` and `seed`: its picks are
   * kept apart from the draft's, start from the records its words already
   * link (`recordTokensAsLabels`), and end with it. The draft's wait
   * untouched underneath.
   */
  edit?: {
    key: string;
    /**
     * The chapter's names are in. When they arrive during the edit, `people`
     * and `roles` are read again and the links stay, since a `+` may have
     * been picked meanwhile (#8791).
     */
    rostered: boolean;
    links: readonly RecordMentionPick[];
    /** The people the message already picked, so they draw as chips and stay picked. */
    people?: readonly MentionPick[];
    /** The roles it already picked, likewise (`editMentionPicks`). */
    roles?: readonly MentionRolePick[];
  } | null;
}) {
  const linksOn = useRecordMentionsOn().any;
  const now = useNowDate();
  const [caret, setCaret] = useState<number | null>(null);
  // The last text the keyboard wrote. Any other change (a send clearing the
  // box, a draft coming back, a pick) forgets it, so the list stays shut.
  const [typedText, setTypedText] = useState<string | null>(null);
  if (typedText !== null && typedText !== text) setTypedText(null);
  const [focused, setFocused] = useState(false);
  const [held, setHeld] = useState<DraftPicks>(NO_DRAFT_PICKS);
  // An edit's own picks, kept for the message being edited: a new edit
  // starts from its seed, and the end of one lets them go.
  const editKey = edit?.key ?? null;
  const [editHeld, setEditHeld] = useState<{
    key: string;
    rostered: boolean;
    picks: DraftPicks;
  } | null>(null);
  if (edit && editHeld?.key !== edit.key) {
    setEditHeld({
      key: edit.key,
      rostered: edit.rostered,
      picks: editSeed(edit),
    });
  } else if (edit?.rostered && editHeld && !editHeld.rostered) {
    setEditHeld({
      ...editHeld,
      rostered: true,
      picks: { ...editSeed(edit), links: editHeld.picks.links },
    });
  } else if (!edit && editHeld) {
    setEditHeld(null);
  }
  const keeper =
    editKey !== null
      ? {
          picks: editHeld?.key === editKey ? editHeld.picks : editSeed(edit),
          change: (change: (was: DraftPicks) => DraftPicks) =>
            setEditHeld((was) =>
              was && was.key === editKey
                ? { ...was, picks: change(was.picks) }
                : was,
            ),
        }
      : draftPicks && onDraftPicksChange
        ? { picks: draftPicks, change: onDraftPicksChange }
        : {
            picks: held,
            change: (change: (was: DraftPicks) => DraftPicks) =>
              setHeld(change),
          };
  // Where the caret goes once a pick's text has reached the field. Set
  // straight away it would land in the old, shorter text.
  const pendingCaret = useRef<number | null>(null);

  useEffect(() => {
    const target = pendingCaret.current;
    if (target === null || target > text.length) return;
    pendingCaret.current = null;
    field.current?.setSelection?.(target, target);
    if (Platform.OS !== "android") return;
    // Android runs a field's commands before the words its runs carry reach
    // it, so while a chip is drawn the caret above lands in the old words:
    // set it again once they have (#8369). A keystroke first cancels it.
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() =>
        field.current?.setSelection?.(target, target),
      );
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [field, text]);

  // No selection event yet (a restored draft) reads as a caret at the end.
  const at = Math.min(caret ?? text.length, text.length);
  const typing = focused && typedText === text;
  const active =
    typing && mentions
      ? activeMentionQuery(text, at, mentions.spacedNames, [
          ...keeper.picks.people.map((pick) => pick.label),
          ...(keeper.picks.roles ?? []).map((pick) => pick.label),
        ])
      : null;
  // A `+` list only while no `@` one is open, so the two never both open.
  const taskActive =
    typing && linksOn && !active
      ? activeTaskMentionQuery(
          text,
          at,
          keeper.picks.links.map((pick) => pick.label),
        )
      : null;
  const linkOptions = useRecordMentionOptions(
    taskActive ? taskActive.query : null,
    now,
  ).options;
  const rows: MentionRow[] =
    active && mentions
      ? mentionPickerRows(mentions.members, mentions.roles, active.query, {
          ask: offersAsk,
        })
      : taskActive
        ? linkOptions
        : [];

  /** Whether picking `row` would change the words, not just the caret. */
  const changesWords = (row: MentionRow) => {
    if (isRecordRow(row)) {
      if (!taskActive) return false;
      const record = recordOf(row);
      const label = recordPickLabel(record.name, row.kind);
      return draftWithTaskPick(text, taskActive, { label }).text !== text;
    }
    return (
      !!active && draftWithMentionPick(text, active, row.label).text !== text
    );
  };

  const pick = (row: MentionRow) => {
    let next: { text: string; caret: number };
    if (isRecordRow(row)) {
      if (!taskActive) return;
      const record = recordOf(row);
      // The label a pick writes, the same on web.
      const linkPick: RecordMentionPick = {
        kind: row.kind,
        id: record.id,
        label: recordPickLabel(record.name, row.kind),
      };
      next = draftWithTaskPick(text, taskActive, linkPick);
      // One per pick, in the order made; a label erased since leaves its
      // pick behind (`withNewRecordPick`), as web's does.
      keeper.change((was) => ({
        ...was,
        links: withNewRecordPick(was.links, text, linkPick),
      }));
    } else {
      if (!active) return;
      // The text a pick writes, the same on web.
      next = draftWithMentionPick(text, active, row.label);
      if (row.kind === "member") {
        const person = { user_id: row.member.user_id, label: row.label };
        keeper.change((was) => ({
          ...was,
          people: withMentionPick(was.people, person),
        }));
      }
      // A role is held by its saved id (#7614), so the message draws it as
      // that role's chip even after a rename. `@here` has none to hold.
      const rolePick =
        row.kind === "role" ? rolePickFor(row.role, row.label) : null;
      if (rolePick) {
        keeper.change((was) => ({
          ...was,
          roles: withRolePick(was.roles ?? [], rolePick),
        }));
      }
    }
    setCaret(next.caret);
    if (next.text === text) {
      // Confirming a handle already written changes no text, so no render
      // would move the caret: it moves now.
      field.current?.setSelection?.(next.caret, next.caret);
      return;
    }
    pendingCaret.current = next.caret;
    write(next.text);
  };

  const top = (active ?? taskActive)?.query ? rows[0] : undefined;
  const returnPicks = top && changesWords(top) ? top : null;

  return {
    open: rows.length > 0,
    rows,
    pick,
    /** The picks `content` still writes, for its send (`mentionPicksIn`). */
    picksFor: (content: string) => mentionPicksIn(content, keeper.picks.people),
    /**
     * Where each pick `content` still writes stands, so the field draws it as
     * the chip the message will (`pickedMentionSpans`).
     */
    chipsIn: (content: string) =>
      pickedMentionSpans(
        content,
        keeper.picks.people,
        keeper.picks.roles ?? [],
      ),
    /** The role picks `content` still writes, for its send (`rolePicksIn`). */
    rolePicksFor: (content: string) =>
      rolePicksIn(content, keeper.picks.roles ?? []),
    /**
     * The body `content` sends: each `+` label picked here, where it still
     * stands whole, as its record's token (`withRecordPicksApplied`).
     */
    bodyFor: (content: string) =>
      withRecordPicksApplied(content, keeper.picks.links),
    /** The picks as they stand, for `restorePicks` to put back. */
    heldPicks: (): DraftPicks => keeper.picks,
    /**
     * Puts picks back with the words they were in: a Send later that
     * failed restores the box it cleared, as today's does (#6844, #7614).
     */
    restorePicks: (picks: DraftPicks) => keeper.change(() => picks),
    /**
     * After a send: the picks are spent. A kept draft's are spent by the
     * channel's own send, which empties the draft with its picks.
     */
    clearPicks: () => {
      // Only this edit's: another opened since keeps its own.
      if (editKey !== null) {
        setEditHeld((was) => (was?.key === editKey ? null : was));
      } else if (!(draftPicks && onDraftPicksChange)) setHeld(NO_DRAFT_PICKS);
    },
    fieldProps: {
      onChangeText: (next: string) => {
        setTypedText(next);
        write(next);
      },
      // Return while the list is open picks its top row, as Enter does on
      // web, and never reaches the field as a new line (a new line written
      // first and taken back stays in the field's height). Not on a bare `@`
      // or `+`, where nothing names a row yet, nor on a handle already
      // written whole, where the pick would change nothing.
      submitBehavior: returnPicks ? ("submit" as const) : ("newline" as const),
      onSubmitEditing: () => {
        if (returnPicks) pick(returnPicks);
      },
      onSelectionChange: (event: Selection) => {
        const { start, end } = event.nativeEvent.selection;
        // A range selected is not a caret in a handle.
        setCaret(start === end ? end : -1);
      },
      onFocus: () => setFocused(true),
      onBlur: () => setFocused(false),
    },
  };
}
