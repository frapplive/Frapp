import { useEffect, useRef, useState } from "react";
import {
  activeMentionQuery,
  activeTaskMentionQuery,
  draftWithMentionPick,
  draftWithTaskPick,
  mentionPickerRows,
  mentionPicksIn,
  NO_DRAFT_PICKS,
  pickedMentionSpans,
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
  type RecordMentionPick,
} from "@repo/validation";
import type { ComposerMentions } from "./composer-mentions";
import {
  isRecordRow,
  mentionListSaid,
  recordOf,
  type MentionRow,
} from "./mention-rows";
import {
  useRecordMentionOptions,
  useRecordMentionsOn,
} from "./record-mentions";
import { useNowDate } from "./use-now";

/** An edit under way, and the picks its message already holds. */
export interface MentionEdit {
  /** Which message's. */
  of: string;
  /**
   * The chapter's names are in. When they arrive during the edit, `people` and
   * `roles` are read again and the links stay, since a `+` may have been
   * picked meanwhile (#8791).
   */
  rostered: boolean;
  /** The records its words already link (`recordTokensAsLabels`). */
  links: readonly RecordMentionPick[];
  /** The people and roles they already reach (`editMentionPicks`, #8371). */
  people?: readonly MentionPick[];
  roles?: readonly MentionRolePick[];
}

type Change = (was: DraftPicks) => DraftPicks;

const seedOf = ({ people, links, roles }: MentionEdit): DraftPicks => ({
  ...NO_DRAFT_PICKS,
  people: [...(people ?? [])],
  links: [...links],
  ...(roles?.length ? { roles: [...roles] } : {}),
});

/**
 * The `@` and `+` lists over a message's words, read off the words and where
 * the cursor is, and what was picked in them. Each app's `useMentionList` is
 * this with its own field round it, so the same typing opens the same rows on
 * both and a pick on either sends the same body.
 *
 * Typing `@` lists people first, then roles; a person picked rides beside the
 * words (#3835), so the mention reaches the one picked even if another member
 * shares the name, and a role by its saved id (#7614). Typing `+` lists the
 * events, tasks and documents the member can see, each kind while the chapter
 * has it on, and only while no `@` list is open, so the two never stand
 * together. A pick writes `+` and the name, and the send writes the record's
 * token where that label still stands whole.
 *
 * Either opens only on words the member is typing, never on words put in the
 * box for them (an edit loading, a draft coming back, a pick), as Discord's
 * does. Frapp's own row comes first where Send would ask it (#7370).
 */
export function useMentionDraft({
  text,
  write,
  placeCursor,
  mentions,
  kept = null,
  edit = null,
  offersAsk = false,
}: {
  text: string;
  /** Puts new words in the field, as a pick does. */
  write: (next: string) => void;
  /**
   * Moves the field's cursor. Called again once a pick's words have reached
   * it: moved before, it would land in the old, shorter ones.
   */
  placeCursor: (at: number) => void | (() => void);
  mentions: ComposerMentions | null | undefined;
  /**
   * The picks in a new message, where its words are kept beyond this composer
   * (a channel's draft, a thread's): whatever keeps the words keeps the picks
   * with them, so a `+` label coming back after a reload still sends its task
   * (#6844). Without it the picks live and end with this composer. `spend`
   * empties them after a send, unless the send itself empties the draft.
   */
  kept?: {
    picks: DraftPicks;
    change: (change: Change) => void;
    spend?: () => void;
  } | null;
  /** Its picks stand apart from the draft's, which wait for it to end. */
  edit?: MentionEdit | null;
  /** Send here would ask Frapp, so its row comes first. */
  offersAsk?: boolean;
}) {
  const on = useRecordMentionsOn();
  const now = useNowDate();
  const [cursor, setCursor] = useState<number | null>(null);
  // The last words typed. Any other change forgets them, so the list stays
  // shut.
  const [typed, setTyped] = useState<string | null>(null);
  if (typed !== null && typed !== text) setTyped(null);
  const [focused, setFocused] = useState(false);
  // The `@` whose list was closed: it stays closed until another starts.
  const [dismissed, setDismissed] = useState<number | null>(null);
  const [held, setHeld] = useState<DraftPicks>(NO_DRAFT_PICKS);
  // An edit starts from what its message holds, and its end lets them go.
  const editing = edit?.of ?? null;
  const [editHeld, setEditHeld] = useState<{
    of: string;
    rostered: boolean;
    picks: DraftPicks;
  } | null>(null);
  if (edit && editHeld?.of !== edit.of) {
    const { of, rostered } = edit;
    setEditHeld({ of, rostered, picks: seedOf(edit) });
  } else if (edit?.rostered && editHeld && !editHeld.rostered) {
    setEditHeld({
      ...editHeld,
      rostered: true,
      picks: { ...seedOf(edit), links: editHeld.picks.links },
    });
  } else if (!edit && editHeld) {
    setEditHeld(null);
  }
  const {
    picks,
    change,
  }: Pick<NonNullable<typeof kept>, "picks" | "change"> = edit
    ? {
        picks: editHeld?.of === edit.of ? editHeld.picks : seedOf(edit),
        change: (next) =>
          setEditHeld((was) =>
            was?.of === editing ? { ...was, picks: next(was.picks) } : was,
          ),
      }
    : (kept ?? { picks: held, change: setHeld });
  const { people, links, roles = [] } = picks;

  // Where the cursor goes once a pick's words have reached the field.
  const pending = useRef<number | null>(null);
  useEffect(() => {
    const target = pending.current;
    if (target === null || target > text.length) return;
    pending.current = null;
    return placeCursor(target);
  }, [placeCursor, text]);

  // No cursor heard of yet (a restored draft) reads as one at the end.
  const at = Math.min(cursor ?? text.length, text.length);
  const typing = focused && typed === text;
  const active =
    typing && mentions
      ? activeMentionQuery(
          text,
          at,
          mentions.spacedNames,
          [...people, ...roles].map(({ label }) => label),
        )
      : null;
  const linking =
    typing && on.any && !active
      ? activeTaskMentionQuery(
          text,
          at,
          links.map(({ label }) => label),
        )
      : null;
  const opened = active ?? linking;
  if (dismissed !== null && opened?.start !== dismissed) setDismissed(null);
  const shown = opened !== null && opened.start !== dismissed;
  const { options } = useRecordMentionOptions(
    shown && linking ? linking.query : null,
    now,
  );
  const rows: MentionRow[] = !shown
    ? []
    : active && mentions
      ? mentionPickerRows(mentions.members, mentions.roles, active.query, {
          ask: offersAsk,
        })
      : options;

  /** What picking `row` writes, and the pick it adds. */
  const picked = (row: MentionRow) => {
    if (isRecordRow(row)) {
      if (!linking) return null;
      const { id, name } = recordOf(row);
      const link: RecordMentionPick = {
        kind: row.kind,
        id,
        label: recordPickLabel(name, row.kind),
      };
      return {
        ...draftWithTaskPick(text, linking, link),
        // One per pick, in the order made; a label erased since leaves its
        // pick behind.
        adds: (was: DraftPicks) => ({
          ...was,
          links: withNewRecordPick(was.links, text, link),
        }),
      };
    }
    if (!active) return null;
    const next = draftWithMentionPick(text, active, row.label);
    if (row.kind === "member") {
      const person = { user_id: row.member.user_id, label: row.label };
      return {
        ...next,
        adds: (was: DraftPicks) => ({
          ...was,
          people: withMentionPick(was.people, person),
        }),
      };
    }
    // `@here` has no saved id to hold.
    const role = row.kind === "role" ? rolePickFor(row.role, row.label) : null;
    return {
      ...next,
      adds: role
        ? (was: DraftPicks) => ({
            ...was,
            roles: withRolePick(was.roles ?? [], role),
          })
        : null,
    };
  };

  return {
    open: rows.length > 0,
    rows,
    /** The list's name, and what each row shows. */
    said: mentionListSaid(rows, mentions, on, now),
    /** What was typed after the `@` or `+`, and which of them it is. */
    query: opened && {
      key: `${active ? "@" : "+"}${opened.start}:${opened.query}`,
      words: opened.query,
    },
    pick: (row: MentionRow) => {
      const next = picked(row);
      if (!next) return;
      if (next.adds) change(next.adds);
      setCursor(next.caret);
      // One already written changes no words, so nothing would draw again to
      // move the cursor: it moves now.
      if (next.text === text) {
        placeCursor(next.caret);
        return;
      }
      pending.current = next.caret;
      write(next.text);
    },
    /** Whether picking `row` would change the words, not just the cursor. */
    changesWords: (row: MentionRow) => {
      const next = picked(row);
      return next !== null && next.text !== text;
    },
    /** Closes this list alone. */
    dismiss: () => setDismissed(opened?.start ?? null),
    setFocused,
    /** The words changed by typing, with the cursor where that says it. */
    typed: (next: string, cursorAt?: number | null) => {
      setTyped(next);
      if (cursorAt !== undefined) setCursor(cursorAt);
    },
    /** The cursor moved. A run of words selected is not one in a handle. */
    selected: (start: number, end: number) =>
      setCursor(start === end ? end : -1),
    /** The picks `content` still writes, for its send. */
    picksFor: (content: string) => mentionPicksIn(content, people),
    rolePicksFor: (content: string) => rolePicksIn(content, roles),
    /** Where `content` writes them whole, for the field to draw as chips. */
    chipsIn: (content: string) => pickedMentionSpans(content, people, roles),
    /** The body `content` sends, each `+` label still whole as its token. */
    bodyFor: (content: string) => withRecordPicksApplied(content, links),
    /** The picks as they stand, for `restorePicks` to put back. */
    heldPicks: (): DraftPicks => picks,
    /** Puts them back with their words: a Send later that failed (#6844). */
    restorePicks: (was: DraftPicks) => change(() => was),
    /** After a send or a save: they are spent. */
    clearPicks: () => {
      // Only this edit's: another opened since keeps its own.
      if (editing !== null)
        setEditHeld((was) => (was?.of === editing ? null : was));
      else if (kept) kept.spend?.();
      else setHeld(NO_DRAFT_PICKS);
    },
  };
}
