"use client";

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  CirclePause,
  GripVertical,
  IndentDecrease,
  IndentIncrease,
  Loader2,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import Link from "next/link";
import { randomClientId } from "@repo/api-sdk";
import {
  useAgendaSuggestionActions,
  useAgendaSuggestions,
  useEventListsEditor,
  type EventListsRead,
} from "@repo/hooks";
import {
  addAgendaItem,
  AGENDA_CHECK_OFF_LOCKED_COPY,
  AGENDA_NEW_BUSINESS_EMPTY_COPY,
  AGENDA_TABLED_COPY,
  agendaProgressLabel,
  agendaSectionOf,
  agendaOutlineRows,
  canIndentAgendaItem,
  canOutdentAgendaItem,
  indentAgendaItem,
  moveAgendaItem,
  outdentAgendaItem,
  removeAgendaItem,
  stepAgendaItem,
  toggleAgendaTabled,
  type AgendaOutlineRow,
  type EventAgendaSection as AgendaPartKey,
  AGENDA_SUGGESTION_COPY,
  agendaFromMinutesLabel,
  agendaTabledFromLabel,
  agendaProblem,
  EVENT_AGENDA_ITEM_MAX,
  EVENT_AGENDA_MAX,
  normalizeAgendaText,
  toggleAgendaItem,
  type AgendaSuggestion,
  type EventAgendaItem,
  type EventAgendaTabledFrom,
  type EventAttachment,
} from "@repo/validation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { QUIET_LINK } from "@/components/ui/quiet-link";
import { FOCUS_RING, FOCUS_RING_OFFSET } from "@/components/ui/focus";
import { FrappLinksEditor } from "@/components/shared/frapp-links";
import { useSortableList } from "@/frapp/ui/sortable-list";
import { RowMenu, type RowMenuEntry } from "@/components/shared/row-menu";
import {
  dashboardCheckboxHitAreaClassName,
  dashboardTableCheckboxClassName,
} from "@/components/shared/table-controls";
import { useSubscriptionGate } from "@/components/shared/subscription-gate";
import { toastFailure } from "@/lib/failure-toast";
import { useToast } from "@/lib/hooks/use-toast";
import { cn } from "@/lib/utils";

/**
 * An event's agenda and attachments on its sheet (#4934,
 * `spec/behavior/events.md` § Agenda and attachments). Everyone who can see
 * the event reads them; an `events:update` holder edits them in place, the
 * way Notion's and Fellow's meeting agendas are a checklist on the meeting
 * itself rather than a field in a form. Both lists share one editor
 * (`useEventListsEditor`), so a run of quick changes goes out as one save
 * of this meeting's whole lists, never the series'.
 */

const SECTION = "grid gap-2";
const HEADING = "text-sm font-semibold text-foreground";
const LABEL = "text-caption text-muted-foreground";
const SUBHEADING = "text-caption font-semibold text-muted-foreground";

/** Whether Chapter Files is on: `null` while the module read can't say. */
export type DocumentsModule = boolean | null;

export function EventMeetingLists({
  eventId,
  lists,
  canEdit,
  upcoming,
  checkOffOpen,
  documentsOn,
  meetingsOn = false,
}: {
  eventId: string;
  lists: EventListsRead;
  /** Holds `events:update`, and the event is there to write to. */
  canEdit: boolean;
  /**
   * The meeting hasn't ended and the chapter has minutes on. Suggested
   * shows only while this holds and the meeting hasn't started either.
   */
  upcoming: boolean;
  /**
   * The meeting has started: its items can be checked off, and no longer
   * added, moved or removed.
   */
  checkOffOpen: boolean;
  documentsOn: DocumentsModule;
  /**
   * The chapter keeps minutes, so the agenda ends with New business, open
   * to an editor through the meeting (#6478).
   */
  meetingsOn?: boolean;
}) {
  // A paid write, like the sheet's Edit: a lapsed chapter or an offline
  // browser reads the lists but gets no controls that would only be refused.
  const gate = useSubscriptionGate();
  const editable = canEdit && gate.allowed;
  const editor = useEventListsEditor(eventId, lists, {
    onFailed: (error) =>
      toastFailure({
        title: "Couldn't save the agenda or attachments",
        error,
        fallback: "Your last change was undone. Try it again in a moment.",
      }),
  });
  // While an Add is out the agenda's controls wait: the server is writing
  // the list, and an edit now would send the copy without the new item.
  const [adding, setAdding] = useState(false);
  // Suggestions add items, so they go once the agenda is locked.
  const showSuggestions = editable && upcoming && !checkOffOpen;
  return (
    <>
      {/* A started meeting's empty agenda can't be started any more, so
          an editor gets no empty section for it, unless it ends with New
          business, which stays open (#6478). */}
      {editor.agenda.length > 0 ||
      (editable && (!checkOffOpen || meetingsOn)) ? (
        // The agenda and what's suggested for it read as one section.
        <div className="grid gap-3">
          <EventAgendaSection
            agenda={editor.agenda}
            canEdit={editable}
            checkOffOpen={checkOffOpen}
            itemsLocked={checkOffOpen}
            locked={adding}
            newBusiness={meetingsOn}
            onChange={(update) => editor.change("agenda", update)}
          />
          {showSuggestions ? (
            <AgendaSuggestions
              eventId={eventId}
              full={editor.agenda.length >= EVENT_AGENDA_MAX}
              settleAgenda={editor.settle}
              onAdding={setAdding}
            />
          ) : null}
        </div>
      ) : null}
      <EventAttachmentsSection
        attachments={editor.attachments}
        hidden={editor.attachmentsHidden}
        canEdit={editable}
        documentsOn={documentsOn}
        onChange={(update) => editor.change("attachments", update)}
      />
    </>
  );
}

/**
 * The agenda: a checklist for whoever can edit the event, numbered as an
 * outline for everyone else (#6478). Its own items come first, then **New
 * business**, the items raised at the meeting. An editor drags a row by its
 * grip to move it within its part (the grip's arrow keys do the same; a
 * top-level item moves with its sub-items), and acts on it from its row menu
 * (right-click, or the ⋯): Indent under the item above, Outdent, Mark
 * tabled once the meeting has started, and Remove. Ctrl+] and Ctrl+[ on a
 * focused grip indent and outdent, as in Google Docs. The checkboxes wait for the meeting to start (`agendaCheckOffOpen`);
 * from then on the agenda's own items only check off and table, while New
 * business stays open. `checkable={false}` is the event form's list
 * (`AgendaDraftList`): a new event has nothing to check off yet.
 */
export function EventAgendaSection({
  agenda,
  canEdit,
  checkOffOpen = true,
  checkable = true,
  itemsLocked = false,
  locked = false,
  bare = false,
  newBusiness = false,
  draft: heldDraft,
  onDraftChange,
  onChange,
}: {
  agenda: EventAgendaItem[];
  canEdit: boolean;
  /**
   * The add field's text, when the caller holds it: a form sends a line
   * typed but never entered (`agendaWithPending`).
   */
  draft?: string;
  onDraftChange?: (draft: string) => void;
  /** The meeting has started; before then the checkboxes wait. */
  checkOffOpen?: boolean;
  /** Draw checkboxes at all (not on the form's list). */
  checkable?: boolean;
  /**
   * The meeting has started: the agenda's own items are checked off and
   * tabled but no longer added, moved, nested or removed (Paul 2026-11-20,
   * "lock agenda edits once the meeting has started"). The API refuses such
   * a change too. New business stays open (#6478).
   */
  itemsLocked?: boolean;
  /** The controls show but wait (a suggestion is being added). */
  locked?: boolean;
  /** No heading: the form's row names the list. */
  bare?: boolean;
  /**
   * Offer an editor the New business part even while it is empty: the
   * chapter keeps minutes, so the event is a meeting with an order of
   * business. With items in it, it shows whatever this says.
   */
  newBusiness?: boolean;
  onChange: (update: (current: EventAgendaItem[]) => EventAgendaItem[]) => void;
}) {
  const { toast } = useToast();
  const [ownDraft, setOwnDraft] = useState("");
  const draft = heldDraft ?? ownDraft;
  const setDraft = onDraftChange ?? setOwnDraft;
  const [newBusinessDraft, setNewBusinessDraft] = useState("");
  const lockNoteId = useId();
  // Who may add, move and remove the agenda's own items: an editor, until
  // the meeting starts. New business stays open to an editor throughout.
  const reshape = canEdit && !itemsLocked;
  const ownRows = agendaOutlineRows(agenda, "agenda");
  const newBusinessRows = agendaOutlineRows(agenda, "new_business");
  const showNewBusiness =
    newBusinessRows.length > 0 || (canEdit && checkable && newBusiness);
  if (agenda.length === 0 && !reshape && !showNewBusiness) return null;

  function add(text: string, section: AgendaPartKey): boolean {
    const clean = normalizeAgendaText(text);
    if (!clean) return false;
    const problem = agendaProblem([...agenda, { text: clean }]);
    if (problem) {
      toast({ title: "Couldn't add that item", description: problem });
      return false;
    }
    const id = randomClientId();
    onChange((current) => addAgendaItem(current, clean, section, id));
    return true;
  }

  const full = agenda.length >= EVENT_AGENDA_MAX;
  const showChecks = canEdit && checkable;
  // Said once, not on every box: nothing to check off before the start.
  const waiting = showChecks && !checkOffOpen && agenda.length > 0;

  return (
    <section aria-label="Agenda" className={SECTION}>
      {bare ? null : (
        <div className="flex items-baseline justify-between gap-2">
          <h3 className={HEADING}>Agenda</h3>
          {agenda.length > 0 && checkOffOpen && checkable ? (
            <span className={LABEL}>{agendaProgressLabel(agenda)}</span>
          ) : null}
        </div>
      )}
      {waiting ? (
        <p id={lockNoteId} className={LABEL}>
          {AGENDA_CHECK_OFF_LOCKED_COPY}
        </p>
      ) : null}
      <AgendaPart
        label="Agenda items"
        rows={ownRows}
        agenda={agenda}
        canEdit={canEdit}
        reshape={reshape}
        gripSpace={reshape || (canEdit && showNewBusiness)}
        showChecks={showChecks}
        checkOffOpen={checkOffOpen}
        canTable={showChecks && checkOffOpen}
        locked={locked}
        describedBy={waiting ? lockNoteId : undefined}
        onChange={onChange}
      />
      {reshape && !full ? (
        <AgendaAddField
          label="Add an agenda item"
          placeholder={
            ownRows.length === 0 ? "Add the first item" : "Add an item"
          }
          value={draft}
          onValueChange={setDraft}
          disabled={locked}
          onAdd={(text) => add(text, "agenda")}
        />
      ) : null}
      {showNewBusiness ? (
        <div
          role="group"
          aria-labelledby={`${lockNoteId}-nb`}
          className="grid gap-1 pt-2"
        >
          <h4 id={`${lockNoteId}-nb`} className={SUBHEADING}>
            New business
          </h4>
          {newBusinessRows.length === 0 ? (
            <p className={LABEL}>{AGENDA_NEW_BUSINESS_EMPTY_COPY}</p>
          ) : null}
          <AgendaPart
            label="New business items"
            rows={newBusinessRows}
            agenda={agenda}
            canEdit={canEdit}
            reshape={canEdit}
            gripSpace={reshape || (canEdit && showNewBusiness)}
            showChecks={showChecks}
            checkOffOpen={checkOffOpen}
            canTable={showChecks && checkOffOpen}
            locked={locked}
            describedBy={waiting ? lockNoteId : undefined}
            onChange={onChange}
          />
          {canEdit && !full ? (
            <AgendaAddField
              label="Add a New business item"
              placeholder="Add an item"
              value={newBusinessDraft}
              onValueChange={setNewBusinessDraft}
              disabled={locked}
              onAdd={(text) => add(text, "new_business")}
            />
          ) : null}
        </div>
      ) : null}
      {canEdit && full && (reshape || showNewBusiness) ? (
        <p className={LABEL}>An agenda holds {EVENT_AGENDA_MAX} items.</p>
      ) : null}
    </section>
  );
}

/**
 * One part of the agenda, its own items or New business, as an ordered
 * outline: each row a sub-item one step in under its item. Rows drag only
 * within their part.
 */
function AgendaPart({
  label,
  rows,
  agenda,
  canEdit,
  reshape,
  gripSpace,
  showChecks,
  checkOffOpen,
  canTable,
  locked,
  describedBy,
  onChange,
}: {
  label: string;
  rows: AgendaOutlineRow[];
  agenda: EventAgendaItem[];
  canEdit: boolean;
  /** Add, move, nest and remove: the part is open to this editor. */
  reshape: boolean;
  /**
   * Keep the grip's room on a row with no grip, so both parts line up when
   * only New business is still open (#6478).
   */
  gripSpace: boolean;
  showChecks: boolean;
  checkOffOpen: boolean;
  /** Mark tabled: the meeting has started and this member edits it. */
  canTable: boolean;
  locked: boolean;
  describedBy?: string;
  onChange: (update: (current: EventAgendaItem[]) => EventAgendaItem[]) => void;
}) {
  const [said, setSaid] = useState("");
  const refocus = useRefocusGrip();
  const sortable = useSortableList({
    // Today's look: the grip's tooltip, and the rows' slide.
    titled: true,
    transition: "transform 150ms ease",
    count: rows.length,
    disabled: locked || !reshape,
    // By id, against the list as it stands when the update runs: a save
    // or a suggestion may have landed since this one was drawn.
    onMove: (from, to) => {
      const moved = rows[from]?.item.id;
      const onto = rows[to]?.item.id;
      if (!moved || !onto) return;
      setSaid("");
      onChange((current) => moveAgendaItem(current, moved, onto));
    },
  });
  if (rows.length === 0) return null;

  function nest(item: EventAgendaItem, inward: boolean) {
    onChange((current) =>
      inward
        ? indentAgendaItem(current, item.id)
        : outdentAgendaItem(current, item.id),
    );
    refocus(item.id);
    setSaid(
      inward
        ? `${item.text}, indented under the item above`
        : `${item.text}, moved back out a level`,
    );
  }

  // One step up or down for the keyboard: a top-level item passes the whole
  // group next to it (`stepAgendaItem`), so the arrows never split one.
  function step(item: EventAgendaItem, direction: "up" | "down") {
    onChange((current) => stepAgendaItem(current, item.id, direction));
    refocus(item.id);
    // Said as a drag's move is: where it landed in its part.
    const after = agendaOutlineRows(
      stepAgendaItem(agenda, item.id, direction),
      agendaSectionOf(item),
    );
    const at = after.findIndex((row) => row.item.id === item.id);
    setSaid(`${item.text}, ${at + 1} of ${after.length}`);
  }

  return (
    <>
      <ol aria-label={label} className="grid">
        {rows.map(({ item, depth, marker }, index) => {
          const indentable = reshape && canIndentAgendaItem(agenda, item.id);
          const outdentable = reshape && canOutdentAgendaItem(agenda, item.id);
          const entries: RowMenuEntry[] = [
            ...(indentable
              ? [
                  {
                    type: "item" as const,
                    key: "indent",
                    label: "Indent",
                    icon: IndentIncrease,
                    disabled: locked,
                    onSelect: () => nest(item, true),
                  },
                ]
              : []),
            ...(outdentable
              ? [
                  {
                    type: "item" as const,
                    key: "outdent",
                    label: "Outdent",
                    icon: IndentDecrease,
                    disabled: locked,
                    onSelect: () => nest(item, false),
                  },
                ]
              : []),
            ...(canTable
              ? [
                  {
                    type: "item" as const,
                    key: "table",
                    label: item.tabled
                      ? AGENDA_TABLED_COPY.unmark
                      : AGENDA_TABLED_COPY.mark,
                    icon: CirclePause,
                    disabled: locked,
                    onSelect: () =>
                      onChange((current) =>
                        // The mark as this row showed it, flipped: a
                        // replay on a newer agenda sets it, never undoes
                        // the same mark made there (#6483).
                        toggleAgendaTabled(current, item.id, !item.tabled),
                      ),
                  },
                ]
              : []),
            ...(reshape
              ? [
                  ...(indentable || outdentable || canTable
                    ? [{ type: "separator" as const, key: "sep" }]
                    : []),
                  {
                    type: "item" as const,
                    key: "remove",
                    label: "Remove",
                    icon: Trash2,
                    destructive: true,
                    disabled: locked,
                    onSelect: () =>
                      onChange((current) => removeAgendaItem(current, item.id)),
                  },
                ]
              : []),
          ];
          const row = (menuButton: ReactNode) => (
            <li
              key={item.id}
              ref={sortable.rowRef(index)}
              style={sortable.rowStyle(index)}
              className={cn(
                "group flex min-h-control-list-row items-center gap-1.5 rounded-md bg-background pointer-coarse:min-h-11",
                depth === 1 && "pl-6",
                sortable.dragging === index &&
                  "bg-surface-1 shadow-lg ring-1 ring-border",
              )}
            >
              {reshape ? (
                <AgendaGrip
                  itemId={item.id}
                  handle={sortable.handleProps(index, item.text)}
                  dragging={sortable.dragging === index}
                  onStep={(direction) => step(item, direction)}
                  onIndent={indentable ? () => nest(item, true) : undefined}
                  onOutdent={outdentable ? () => nest(item, false) : undefined}
                />
              ) : gripSpace ? (
                <span aria-hidden="true" className="-ml-1 w-5 shrink-0" />
              ) : null}
              {item.tabled ? (
                <Badge variant="warning" className="shrink-0">
                  {AGENDA_TABLED_COPY.badge}
                </Badge>
              ) : showChecks ? (
                <label className={dashboardCheckboxHitAreaClassName}>
                  <input
                    type="checkbox"
                    checked={item.done}
                    disabled={locked || !checkOffOpen}
                    aria-label={item.text}
                    aria-describedby={describedBy}
                    onChange={() =>
                      onChange((current) =>
                        toggleAgendaItem(current, item.id, !item.done),
                      )
                    }
                    className={cn(
                      dashboardTableCheckboxClassName,
                      !checkOffOpen && "cursor-not-allowed opacity-50",
                    )}
                  />
                </label>
              ) : (
                <span
                  aria-hidden="true"
                  className="w-5 shrink-0 text-center text-sm tabular-nums text-muted-foreground"
                >
                  {marker}.
                </span>
              )}
              <span
                className={cn(
                  "min-w-0 flex-1 break-words py-1.5 text-sm",
                  (item.done || item.tabled) && "text-muted-foreground",
                  item.done && !item.tabled && "line-through",
                )}
              >
                {!showChecks && item.done && !item.tabled ? (
                  <span className="sr-only">Done: </span>
                ) : null}
                {item.tabled ? (
                  <span className="sr-only">{AGENDA_TABLED_COPY.badge}: </span>
                ) : null}
                {item.text}
                {item.tabled_from ? (
                  <TabledFromLink from={item.tabled_from} />
                ) : null}
              </span>
              {menuButton}
            </li>
          );
          return canEdit && entries.length > 0 ? (
            <RowMenu
              key={item.id}
              entries={entries}
              label={`More for "${item.text}"`}
            >
              {row}
            </RowMenu>
          ) : (
            row(null)
          );
        })}
      </ol>
      {reshape ? (
        <p aria-live="polite" className="sr-only">
          {said || sortable.announcement}
        </p>
      ) : null}
    </>
  );
}

/**
 * Gives a moved row's grip focus back once the list has redrawn: by id, since
 * a group moves past several rows. Item ids are unique on the page, so the
 * grip is found without holding a ref to it. One frame at a time, cancelled
 * on unmount, so a move made just before the section closes can't pull focus
 * onto whatever the page draws next.
 */
function useRefocusGrip(): (id: string) => void {
  const frame = useRef(0);
  useEffect(() => {
    const pending = frame;
    return () => cancelAnimationFrame(pending.current);
  }, []);
  return useCallback((id: string) => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      for (const grip of document.querySelectorAll<HTMLElement>(
        "[data-agenda-grip]",
      )) {
        if (grip.dataset.agendaGrip === id) grip.focus();
      }
    });
  }, []);
}

/**
 * A row's grip: drag it (`useSortableList`), or move it a step with the
 * arrow keys (`stepAgendaItem`, a group at a time). Ctrl+] and Ctrl+[ (⌘ on
 * a Mac) indent and outdent, Google Docs' indent keys. Tab is left to move
 * focus: the grip is a stop in the page's tab order, so taking Tab would
 * re-nest every row a keyboard user passed (WCAG 2.1.2).
 */
function AgendaGrip({
  itemId,
  handle,
  dragging,
  onStep,
  onIndent,
  onOutdent,
}: {
  itemId: string;
  handle: ReturnType<ReturnType<typeof useSortableList>["handleProps"]>;
  dragging: boolean;
  onStep: (direction: "up" | "down") => void;
  onIndent?: () => void;
  onOutdent?: () => void;
}) {
  return (
    <button
      type="button"
      {...handle}
      data-agenda-grip={itemId}
      onKeyDown={(event) => {
        if (handle.disabled) return;
        if (event.key === "ArrowUp" || event.key === "ArrowDown") {
          event.preventDefault();
          onStep(event.key === "ArrowUp" ? "up" : "down");
          return;
        }
        const chord = event.ctrlKey || event.metaKey;
        if (chord && event.key === "]" && onIndent) {
          event.preventDefault();
          onIndent();
          return;
        }
        if (chord && event.key === "[" && onOutdent) {
          event.preventDefault();
          onOutdent();
          return;
        }
        handle.onKeyDown(event);
      }}
      className={cn(
        "-ml-1 flex h-control-row w-5 shrink-0 cursor-grab touch-none items-center justify-center rounded-sm text-muted-foreground opacity-0 transition-opacity active:cursor-grabbing group-hover:opacity-100 focus-visible:opacity-100 disabled:cursor-default pointer-coarse:h-11 pointer-coarse:opacity-100",
        dragging && "opacity-100",
        FOCUS_RING_OFFSET,
      )}
    >
      <GripVertical className="h-4 w-4" aria-hidden="true" />
    </button>
  );
}

/** The field under a part of the agenda that adds an item on Enter. */
function AgendaAddField({
  label,
  placeholder,
  value,
  onValueChange,
  disabled,
  onAdd,
}: {
  label: string;
  placeholder: string;
  value: string;
  onValueChange: (value: string) => void;
  disabled: boolean;
  /** Adds the line; false when it wasn't taken, so the field keeps it. */
  onAdd: (text: string) => boolean;
}) {
  const inputId = useId();
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (onAdd(value)) onValueChange("");
  }
  return (
    <form onSubmit={submit} className="flex items-center gap-1.5">
      <label htmlFor={inputId} className="sr-only">
        {label}
      </label>
      <Plus
        className="ml-0.5 h-4 w-4 shrink-0 text-muted-foreground"
        aria-hidden="true"
      />
      {/* Enter adds and keeps the caret here for the next one, as a
          checklist in Notion or Reminders does: no Add button to aim
          for between items. */}
      <input
        id={inputId}
        value={value}
        onChange={(event) => onValueChange(event.target.value)}
        disabled={disabled}
        placeholder={placeholder}
        maxLength={EVENT_AGENDA_ITEM_MAX}
        enterKeyHint="done"
        className={cn(
          "flex min-h-control-list-row w-full min-w-0 rounded-md bg-transparent px-2 text-sm caret-primary placeholder:text-muted hover:bg-card-hover focus:bg-surface-1 pointer-coarse:min-h-11",
          FOCUS_RING,
        )}
      />
    </form>
  );
}

/**
 * The event form's Agenda row (Paul 2026-11-19, "where is the ability to add
 * agenda items"): the same list the event's page draws, typed before the
 * event exists, sent with the create. Nothing to check off yet.
 */
export function AgendaDraftList({
  agenda,
  onChange,
  draft,
  onDraftChange,
  disabled = false,
}: {
  agenda: EventAgendaItem[];
  onChange: (next: EventAgendaItem[]) => void;
  /** The add field's text: Create sends it even if Enter wasn't pressed. */
  draft: string;
  onDraftChange: (draft: string) => void;
  disabled?: boolean;
}) {
  return (
    <EventAgendaSection
      agenda={agenda}
      canEdit
      checkable={false}
      locked={disabled}
      bare
      draft={draft}
      onDraftChange={onDraftChange}
      onChange={(update) => onChange(update(agenda))}
    />
  );
}

/**
 * "Tabled from Tuesday, November 11 · 2nd time" under an agenda item or a
 * suggestion (#5534), linking to the minutes of that day. Everyone who sees
 * the agenda sees it; the minutes themselves open only for their audience.
 */
function TabledFromLink({ from }: { from: EventAgendaTabledFrom }) {
  const label = agendaTabledFromLabel(from);
  if (!label) return null;
  return <MinutesLink meetingId={from.meeting_id} label={label} />;
}

/**
 * A line under an item that opens the minutes it came from: "Tabled from
 * {day}", or "From the minutes of {day}" for an action item sent on (#5790).
 */
function MinutesLink({
  meetingId,
  label,
}: {
  meetingId: string;
  label: string;
}) {
  return (
    <Link
      href={`/meetings/${meetingId}`}
      className={cn(
        "block w-fit rounded-sm text-caption text-muted-foreground no-underline hover:underline",
        FOCUS_RING_OFFSET,
      )}
    >
      {label}
    </Link>
  );
}

/**
 * Suggested agenda items (#5534, `spec/behavior/events.md` § Suggested
 * agenda items) under the agenda, for whoever can edit it: what earlier
 * meetings with the same people tabled, first, then what the model
 * suggests. Each row has Add and Dismiss, the way Fellow suggests talking
 * points under a meeting's agenda and Linear offers suggested labels: one
 * tap takes it, one tap waves it off. Nothing shows when there's nothing
 * to suggest.
 */
function AgendaSuggestions({
  eventId,
  full,
  settleAgenda,
  onAdding,
}: {
  eventId: string;
  full: boolean;
  /** Wait for the agenda's own saves to land (the editor's `settle`). */
  settleAgenda: () => Promise<void>;
  onAdding: (adding: boolean) => void;
}) {
  const list = useAgendaSuggestions(eventId);
  const actions = useAgendaSuggestionActions(eventId, {
    flushAgenda: settleAgenda,
  });
  const [busy, setBusy] = useState<string | null>(null);

  if (list.suggestions.length === 0 && !list.writing && !list.refreshFailed) {
    return null;
  }

  async function act(row: AgendaSuggestion, action: "add" | "dismiss") {
    setBusy(row.id);
    if (action === "add") onAdding(true);
    try {
      await actions[action](row.id);
    } catch (error) {
      toastFailure({
        title:
          action === "add"
            ? AGENDA_SUGGESTION_COPY.addFailed
            : AGENDA_SUGGESTION_COPY.dismissFailed,
        error,
        fallback: "Try again in a moment.",
      });
    } finally {
      setBusy(null);
      if (action === "add") onAdding(false);
    }
  }

  return (
    <section aria-label={AGENDA_SUGGESTION_COPY.heading} className={SECTION}>
      <div className="flex items-center justify-between gap-2">
        <p className={LABEL}>{AGENDA_SUGGESTION_COPY.heading}</p>
        {list.aiAvailable && !list.writing ? (
          <button type="button" className={QUIET_LINK} onClick={list.refresh}>
            {AGENDA_SUGGESTION_COPY.refresh}
          </button>
        ) : null}
      </div>
      {list.suggestions.length > 0 ? (
        <ul className="grid gap-1">
          {list.suggestions.map((row) => (
            <li
              key={row.id}
              className="flex min-h-control-list-row items-center gap-2 pointer-coarse:min-h-11"
            >
              <span className="min-w-0 flex-1 break-words text-sm">
                {row.text}
                {row.tabled_from ? (
                  <TabledFromLink from={row.tabled_from} />
                ) : row.from_minutes ? (
                  <MinutesLink
                    meetingId={row.from_minutes.meeting_id}
                    label={agendaFromMinutesLabel(row.from_minutes)}
                  />
                ) : row.reason ? (
                  <span className="block text-caption text-muted-foreground">
                    {row.reason}
                  </span>
                ) : null}
              </span>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={full || busy !== null}
                aria-label={AGENDA_SUGGESTION_COPY.addLabel(row.text)}
                onClick={() => void act(row, "add")}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                {AGENDA_SUGGESTION_COPY.add}
              </Button>
              <IconButton
                label={AGENDA_SUGGESTION_COPY.dismissLabel(row.text)}
                disabled={busy !== null}
                onClick={() => void act(row, "dismiss")}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </IconButton>
            </li>
          ))}
        </ul>
      ) : null}
      {list.writing ? (
        <p className="flex items-center gap-2 text-caption text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          {AGENDA_SUGGESTION_COPY.writing}
        </p>
      ) : null}
      {full && list.suggestions.length > 0 ? (
        <p className="text-caption text-muted-foreground">
          {AGENDA_SUGGESTION_COPY.full(EVENT_AGENDA_MAX)}
        </p>
      ) : null}
      {list.refreshFailed && !list.writing ? (
        <p role="status" className="text-caption text-muted-foreground">
          {AGENDA_SUGGESTION_COPY.refreshFailed}
        </p>
      ) : null}
    </section>
  );
}

/**
 * The event's attachments: the shared Frapp link list
 * (`spec/behavior/frapp-links.md`), the same rows and picker as a task's
 * Attached row. A document keeps its name, as every event entry carries a
 * title for phone builds from before Frapp links.
 */
export function EventAttachmentsSection({
  attachments,
  hidden = 0,
  canEdit,
  documentsOn,
  onChange,
}: {
  attachments: EventAttachment[];
  /** Stored attachments this build can't show (`useEventListsEditor`). */
  hidden?: number;
  canEdit: boolean;
  documentsOn: DocumentsModule;
  onChange: (update: (current: EventAttachment[]) => EventAttachment[]) => void;
}) {
  if (attachments.length === 0 && !canEdit) return null;
  return (
    <section aria-label="Attachments" className={SECTION}>
      <h3 className={HEADING}>Attachments</h3>
      <FrappLinksEditor
        links={attachments}
        hidden={hidden}
        canEdit={canEdit}
        documentsOn={documentsOn}
        onChange={onChange}
      />
    </section>
  );
}
