"use client";

import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import {
  recordMentionFact,
  taskMentionFacts,
  useNowDate,
  useRecordMentionOptions,
  useRecordMentionsOn,
  type MemberAvatarTint,
  type RecordMentionOption,
  type TaskMentionOption,
} from "@repo/hooks";
import {
  ASK_COPY,
  activeMentionQuery,
  activeTaskMentionQuery,
  COMPOSER_WORDS,
  draftWithMentionPick,
  draftWithTaskPick,
  mentionPickerRows,
  mentionPicksIn,
  pickedMentionSpans,
  mentionRoleHint,
  NO_DRAFT_PICKS,
  peopleCountLabel,
  recordPickLabel,
  reservedMentionName,
  roleColorOrNull,
  rolePickFor,
  rolePicksIn,
  withMentionPick,
  withNewRecordPick,
  withRecordPicksApplied,
  withRolePick,
  type DraftPicks,
  type MentionCandidate,
  type MentionPick,
  type MentionPickerRow,
  type MentionRolePick,
  type RecordMentionPick,
} from "@repo/validation";
import { cn } from "../ui/cn";
import { Face } from "../ui/face";
import { MENU_ITEM_CLASS, MENU_SEPARATOR_CLASS } from "../ui/menu";
import { FLOAT_ENTER_CLASS, FLOAT_SURFACE_CLASS } from "../ui/popover";
import { S } from "../ui/symbol";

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
 * Frapp's own row (#4713, #7370) comes first where Send would ask it
 * (`offersAsk`: a channel's composer, for a member with Ask), with what
 * picking it does beside it ("Only you see the answer"), as today's does.
 *
 * The same hook runs the `+` list (R6Composer, "Linking an event, task or
 * document"; #6450 step 3e, #6843), with the same keys: typing `+` lists the
 * events, tasks and documents the member can see, in that order
 * (`useRecordMentionOptions`), each kind while the chapter has it on, and
 * only while no `@` query is open, so the two never stand together. A pick
 * writes `+` and the name (`draftWithTaskPick`), and the send writes the
 * record's token where the draft still holds that label whole
 * (`withRecordPicksApplied`), so the message draws it as a pill.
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
  /**
   * The role's stored colour (`MentionRoleDto.color`): its row's glyph
   * wears it where it paints readably (`roleColorOrNull`), as its chip in a
   * message does (#7614), else none.
   */
  color?: string | null;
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
  /** A person's title, their highest-ranked office (`officeTitle`), beside their name. */
  titleOf: (userId: string) => string | null;
  avatarFor: (userId: string) => string | null;
  avatarTintFor: (userId: string) => MemberAvatarTint;
}

type Row =
  MentionPickerRow<MentionMember, MentionRoleRow> | RecordMentionOption;

/** A row of the `+` list: an event, a task or a document. */
const isRecordRow = (row: Row): row is RecordMentionOption =>
  row.kind === "task" || row.kind === "event" || row.kind === "document";

/** What a `+` row picks: the record, and the name its label is written from. */
function recordOf(row: RecordMentionOption): { id: string; name: string } {
  switch (row.kind) {
    case "task":
      return { id: row.task.id, name: row.task.title };
    case "event":
      return { id: row.event.id, name: row.event.name };
    case "document":
      return { id: row.document.id, name: row.document.title };
  }
}

/** A row's key, and its option's id for the field's active descendant. */
const rowKey = (row: Row) =>
  row.kind === "member"
    ? `member-${row.member.user_id}`
    : row.kind === "role"
      ? `role-${row.role.role_id}`
      : isRecordRow(row)
        ? `${row.kind}-${recordOf(row).id}`
        : "ask";

/**
 * The picks a field holds itself, by scope: an edit's, and a new message's
 * where nothing outside keeps its draft (`draftPicks`).
 */
type Held<T> = Record<string, T[]>;

/** `held` without `scope`'s picks. */
function without<T>(held: Held<T>, scope: string): Held<T> {
  if (!held[scope]) return held;
  const rest = { ...held };
  delete rest[scope];
  return rest;
}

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
  seed = null,
  draftPicks,
  onDraftPicksChange,
  offersAsk = false,
}: {
  field: RefObject<HTMLTextAreaElement | null>;
  /** Frapp is the list's first row: Send here would ask it (#7370). */
  offersAsk?: boolean;
  text: string;
  write: (next: string) => void;
  mentions: ComposerMentions | null | undefined;
  /**
   * What the field is writing: a new message, or an edit of one. Picks are
   * kept per scope, so a draft's picks wait while a message is edited.
   */
  scope: string;
  /**
   * The `+` picks an edit starts with: the tokens its words already hold,
   * shown as their labels (`recordTokensAsLabels`), so an unchanged mention
   * saves as the same token. Taken once each time it changes.
   */
  seed?: {
    scope: string;
    tasks: RecordMentionPick[];
    /** The people and roles its words already reach (`editMentionPicks`, #8371). */
    people?: readonly MentionPick[];
    roles?: readonly MentionRolePick[];
  } | null;
  /**
   * The new message's picks, where its words are kept beyond this composer
   * (a channel's draft, a thread's): whatever keeps the words keeps the picks
   * in the same record, so a `+` label coming back after a reload still sends
   * its task (#6844). Given with `onDraftPicksChange`. Without them the picks
   * live and end with this composer, as an edit's always do.
   */
  draftPicks?: DraftPicks;
  onDraftPicksChange?: (picks: DraftPicks) => void;
}) {
  const linksOn = useRecordMentionsOn().any;
  const now = useNowDate();
  const [caret, setCaret] = useState<number | null>(null);
  // The last text the member typed. Any other change (a send clearing the
  // box, an edit loading, a pick) forgets it, so the list stays shut.
  const [typedText, setTypedText] = useState<string | null>(null);
  if (typedText !== null && typedText !== text) setTypedText(null);
  const [focused, setFocused] = useState(false);
  // The `@` whose list Escape closed: it stays closed until another starts.
  const [dismissed, setDismissed] = useState<number | null>(null);
  const [highlight, setHighlight] = useState(0);
  const [picks, setPicks] = useState<Held<MentionPick>>({});
  const [taskPicks, setTaskPicks] = useState<Held<RecordMentionPick>>({});
  const [rolePicks, setRolePicks] = useState<Held<MentionRolePick>>({});
  // The draft's picks are the keeper's when there is one.
  const kept =
    scope === DRAFT_SCOPE && draftPicks && onDraftPicksChange
      ? { picks: draftPicks, change: onDraftPicksChange }
      : null;
  const scopePeople = kept ? kept.picks.people : (picks[scope] ?? []);
  const scopeTasks = kept ? kept.picks.links : (taskPicks[scope] ?? []);
  const scopeRoles = kept ? (kept.picks.roles ?? []) : (rolePicks[scope] ?? []);
  // An edit's picks end with it, saved or not: a later edit of the same
  // message starts with none but its seed. The draft's wait for it.
  const [scopeWas, setScopeWas] = useState(scope);
  if (scope !== scopeWas) {
    setScopeWas(scope);
    if (scopeWas !== DRAFT_SCOPE) {
      setPicks((held) => without(held, scopeWas));
      setTaskPicks((held) => without(held, scopeWas));
      setRolePicks((held) => without(held, scopeWas));
    }
  }
  const [seedWas, setSeedWas] = useState<typeof seed>(null);
  if (seed !== seedWas) {
    setSeedWas(seed);
    if (seed) {
      setTaskPicks((held) => ({ ...held, [seed.scope]: seed.tasks }));
      setPicks((held) => ({ ...held, [seed.scope]: [...(seed.people ?? [])] }));
      setRolePicks((held) => ({
        ...held,
        [seed.scope]: [...(seed.roles ?? [])],
      }));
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
  const typing = focused && typedText === text;
  const active =
    typing && mentions
      ? activeMentionQuery(text, at, mentions.spacedNames, [
          ...scopePeople.map((pick) => pick.label),
          ...scopeRoles.map((pick) => pick.label),
        ])
      : null;
  // A `+` list only while no `@` one is open, so the two never both open.
  const taskActive =
    typing && linksOn && !active
      ? activeTaskMentionQuery(
          text,
          at,
          scopeTasks.map((pick) => pick.label),
        )
      : null;
  const opened = active ?? taskActive;
  if (dismissed !== null && opened?.start !== dismissed) setDismissed(null);
  const shown = opened !== null && opened.start !== dismissed;
  const linkOptions = useRecordMentionOptions(
    shown && taskActive ? taskActive.query : null,
    now,
  ).options;
  const rows: Row[] = !shown
    ? []
    : active && mentions
      ? mentionPickerRows(mentions.members, mentions.roles, active.query, {
          ask: offersAsk,
        })
      : linkOptions;
  const open = rows.length > 0;
  // A new query starts at the first row.
  const query = opened
    ? `${active ? "@" : "+"}${opened.start}:${opened.query}`
    : null;
  const [highlightFor, setHighlightFor] = useState<string | null>(null);
  if (query !== highlightFor) {
    setHighlightFor(query);
    setHighlight(0);
  }
  const current = open ? Math.min(highlight, rows.length - 1) : -1;

  const pick = (row: Row) => {
    let next: { text: string; caret: number };
    if (isRecordRow(row)) {
      if (!taskActive) return;
      const record = recordOf(row);
      // The label a pick writes, the same on the phone.
      const linkPick: RecordMentionPick = {
        kind: row.kind,
        id: record.id,
        label: recordPickLabel(record.name, row.kind),
      };
      next = draftWithTaskPick(text, taskActive, linkPick);
      // One per pick, in the order made (`withRecordPicksApplied`); a label
      // erased since leaves its pick behind (`withNewRecordPick`), as the
      // phone's does.
      if (kept) {
        kept.change({
          ...kept.picks,
          links: withNewRecordPick(kept.picks.links, text, linkPick),
        });
      } else {
        setTaskPicks((held) => ({
          ...held,
          [scope]: withNewRecordPick(held[scope] ?? [], text, linkPick),
        }));
      }
    } else {
      if (!active) return;
      // The text a pick writes, the same on the phone.
      next = draftWithMentionPick(text, active, row.label);
    }
    if (row.kind === "member") {
      const pick = { user_id: row.member.user_id, label: row.label };
      if (kept) {
        kept.change({
          ...kept.picks,
          people: withMentionPick(kept.picks.people, pick),
        });
      } else {
        setPicks((held) => ({
          ...held,
          [scope]: withMentionPick(held[scope] ?? [], pick),
        }));
      }
    }
    // A role is held by its saved id (#7614), so the message draws it as
    // that role's chip even after a rename. `@here` has none to hold.
    const rolePick =
      row.kind === "role" ? rolePickFor(row.role, row.label) : null;
    if (rolePick) {
      if (kept) {
        kept.change({
          ...kept.picks,
          roles: withRolePick(kept.picks.roles ?? [], rolePick),
        });
      } else {
        setRolePicks((held) => ({
          ...held,
          [scope]: withRolePick(held[scope] ?? [], rolePick),
        }));
      }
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
    picksFor: (content: string) => mentionPicksIn(content, scopePeople),
    /**
     * Where `content` writes its picks whole, for the field to draw them as
     * chips (`FieldChips`), read as the phone's field reads them (#8370).
     */
    chipsIn: (content: string) =>
      pickedMentionSpans(content, scopePeople, scopeRoles),
    /** The role picks `content` still writes, for its send (`rolePicksIn`). */
    rolePicksFor: (content: string) => rolePicksIn(content, scopeRoles),
    /**
     * The body `content` sends: each `+` label picked here, where it still
     * stands whole, as its record's token (`withRecordPicksApplied`).
     */
    bodyFor: (content: string) => withRecordPicksApplied(content, scopeTasks),
    /** This scope's picks as they stand, for `restorePicks` to put back. */
    heldPicks: (): DraftPicks => ({
      people: scopePeople,
      links: scopeTasks,
      roles: scopeRoles,
    }),
    /**
     * Puts picks back with the words they were in: a Send later that
     * failed restores the box it cleared (#6844, #7614).
     */
    restorePicks: (held: DraftPicks) => {
      if (kept) {
        kept.change(held);
        return;
      }
      setPicks((was) => ({ ...was, [scope]: [...held.people] }));
      setTaskPicks((was) => ({ ...was, [scope]: [...held.links] }));
      setRolePicks((was) => ({ ...was, [scope]: [...(held.roles ?? [])] }));
    },
    /** After a send or a save: this scope's picks are spent. */
    clearPicks: () => {
      if (kept) {
        kept.change(NO_DRAFT_PICKS);
        return;
      }
      setPicks((held) => without(held, scope));
      setTaskPicks((held) => without(held, scope));
      setRolePicks((held) => without(held, scope));
    },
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
        setDismissed(opened?.start ?? null);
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
  below = false,
}: {
  id: string;
  rows: readonly Row[];
  current: number;
  /** Who `@` offers; a composer without them lists only what `+` links. */
  mentions: ComposerMentions | null | undefined;
  onPick: (row: Row) => void;
  /**
   * Under the field rather than over it: a field at the top of a dialog
   * (a scheduled message's edit), where the dialog would clip a list above.
   */
  below?: boolean;
}) {
  // The `+` list is named for the kinds the chapter has on.
  const on = useRecordMentionsOn();
  const linkKinds = (["event", "task", "document"] as const).filter(
    (kind) => on[`${kind}s`],
  );
  return (
    <ul
      id={id}
      role="listbox"
      aria-label={
        rows[0] && isRecordRow(rows[0])
          ? COMPOSER_WORDS.linkList(linkKinds)
          : COMPOSER_WORDS.mentionList
      }
      className={cn(
        FLOAT_SURFACE_CLASS,
        FLOAT_ENTER_CLASS,
        "fr:z-float fr:absolute fr:inset-x-0 fr:m-0 fr:list-none fr:p-1.5",
        below ? "fr:top-full fr:mt-2" : "fr:bottom-full fr:mb-2",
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
  mentions: ComposerMentions | null | undefined;
}) {
  if (row.kind === "task") {
    return <TaskRowBody task={row.task} />;
  }
  if (row.kind === "event") {
    return (
      <RecordRowBody
        symbol={<S.calendar />}
        name={row.event.name}
        when={row.event.start_time}
        kind="event"
      />
    );
  }
  if (row.kind === "document") {
    return (
      <RecordRowBody
        symbol={<S.document />}
        name={row.document.title}
        when={null}
        kind="document"
      />
    );
  }
  if (row.kind === "ask") {
    // Frapp's own mark in its gold, so the first row reads as Frapp at a
    // glance, and what picking it does said before it is picked.
    return (
      <>
        <span
          aria-hidden="true"
          data-mention-ask
          className="fr:grid fr:size-face-small fr:shrink-0 fr:place-items-center fr:rounded-full fr:bg-house-gold-wash fr:text-house-gold fr:[&>svg]:size-icon-small"
        >
          <S.ask />
        </span>
        <span className="fr:min-w-0 fr:flex-1 fr:truncate">{row.label}</span>
        <Trailing words={ASK_COPY.mention_hint} />
      </>
    );
  }
  if (!mentions) return null;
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
    const paint = roleColorOrNull(role.color);
    return (
      <>
        <span
          aria-hidden="true"
          className="fr:grid fr:size-face-small fr:shrink-0 fr:place-items-center fr:text-text-muted fr:[&>svg]:size-icon-small"
          // The role's colour by its chip's rule (#7614), so the row and
          // the chip it writes agree; the name says which role either way.
          style={paint ? { color: paint } : undefined}
        >
          <S.people />
        </span>
        <span className="fr:min-w-0 fr:flex-1 fr:truncate">{role.name}</span>
        <Trailing words={reach} />
      </>
    );
  }
  return null;
}

/**
 * A task the `+` list offers (R6Composer): the plus's Task symbol, the title
 * (muted once done), then who has it and its due or "Done", the pill's own
 * facts (`taskMentionFacts`), the due in the bad colour once overdue, as the task card says it. Who has it is what
 * tells two copies of a group task apart.
 */
function TaskRowBody({ task }: { task: TaskMentionOption }) {
  const facts = taskMentionFacts(task, useNowDate());
  return (
    <>
      <span
        aria-hidden="true"
        className="fr:grid fr:size-face-small fr:shrink-0 fr:place-items-center fr:text-text-muted fr:[&>svg]:size-icon-small"
      >
        <S.done />
      </span>
      <span
        className={cn(
          "fr:min-w-0 fr:flex-1 fr:truncate",
          task.done && "fr:text-text-muted",
        )}
      >
        {task.title}
      </span>
      {facts.length > 0 ? (
        <span className="fr:max-w-1/2 fr:shrink-0 fr:truncate fr:text-small fr:font-regular fr:text-text-faint">
          {facts.map((fact, index) => (
            <span
              key={fact.text}
              className={fact.overdue ? "fr:text-bad" : undefined}
            >
              {index > 0 ? " · " : ""}
              {fact.text}
            </span>
          ))}
        </span>
      ) : null}
    </>
  );
}

/**
 * An event or a document the `+` list offers (R6Composer): the kind's
 * symbol, the name, then the event's day or "Document", the pill's own quiet
 * word (`recordMentionFact`).
 */
function RecordRowBody({
  symbol,
  name,
  when,
  kind,
}: {
  symbol: ReactNode;
  name: string;
  when: string | null;
  kind: "event" | "document";
}) {
  return (
    <>
      <span
        aria-hidden="true"
        className="fr:grid fr:size-face-small fr:shrink-0 fr:place-items-center fr:text-text-muted fr:[&>svg]:size-icon-small"
      >
        {symbol}
      </span>
      <span className="fr:min-w-0 fr:flex-1 fr:truncate">{name}</span>
      <Trailing words={recordMentionFact(kind, when, useNowDate())} />
    </>
  );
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
