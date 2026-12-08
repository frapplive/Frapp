"use client";

import {
  CirclePause,
  IndentDecrease,
  IndentIncrease,
  Trash2,
  X,
} from "lucide-react";
import type { ReactNode } from "react";
import {
  AGENDA_WORDS,
  useEventAgenda,
  type AgendaRowView,
  type EventAgenda,
} from "@repo/hooks/event-agenda";
import type { EventPage } from "@repo/hooks/event-page";
import { EVENT_AGENDA_ITEM_MAX } from "@repo/validation";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { Chip } from "../ui/chip";
import { IconButton } from "../ui/icon-button";
import type { MenuEntry } from "../ui/menu";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { AddLine, Sortable, type SortableRow } from "../ui/sortable";
import { toast } from "../ui/toast";

type Ready = Extract<EventPage, { status: "ready" }>;

/**
 * A meeting's agenda on its page (cutover 3B9, #7283; R15Meetings' "Adding
 * to the agenda"): "Agenda N", the items in order with where each came from,
 * "Add an item" as the list's last row, New business once the chapter keeps
 * minutes, and Suggested under it. What it says, and for whom, is
 * `useEventAgenda` (`@repo/hooks/event-agenda`), which the phone's
 * `event-agenda.tsx` reads too.
 *
 * Members read it. Whoever may edit the event drags a row by its grip (the
 * arrow keys move it a step, a parent with its sub-items), and acts on it
 * from its "..." or a right click: Indent, Outdent, and Remove, last and red.
 * From the meeting's start the agenda's own items lock: they are checked
 * off, or marked tabled from the same menu (#6482); New business stays open.
 */
export function EventAgenda({ page }: { page: Ready }) {
  const hold = usePaidWriteHold();
  const agenda = useEventAgenda(page, {
    // A lapsed chapter reads the agenda but gets no controls whose writes
    // would only be refused, as the page's Edit is held.
    canEdit: page.canEdit && !hold.hold,
    onProblem: (title, detail) =>
      toast({ line: detail ? `${title}. ${detail}` : title }),
  });
  if (!agenda.visible) return null;
  return (
    <section aria-label={AGENDA_WORDS.heading} className="fr:flex fr:flex-col fr:gap-2">
      <SectionHeader
        title={AGENDA_WORDS.heading}
        count={agenda.progress ?? (agenda.count > 0 ? agenda.count : undefined)}
      />
      <AgendaPart
        agenda={agenda}
        label={AGENDA_WORDS.heading}
        rows={agenda.own}
        open={agenda.reshape}
      >
        {agenda.reshape && !agenda.full ? (
          <AddLine
            label={AGENDA_WORDS.addLabel}
            placeholder={AGENDA_WORDS.add}
            maxLength={EVENT_AGENDA_ITEM_MAX}
            disabled={agenda.waiting}
            gripSpace={agenda.own.length > 0}
            onAdd={(text) => agenda.add(text, "agenda")}
          />
        ) : null}
      </AgendaPart>
      {agenda.newBusiness ? (
        <>
          <SectionHeader
            title={AGENDA_WORDS.newBusiness}
            count={
              agenda.newBusiness.length > 0
                ? agenda.newBusiness.length
                : undefined
            }
          />
          {agenda.newBusiness.length === 0 && !agenda.canEdit ? null : (
            <AgendaPart
              agenda={agenda}
              label={AGENDA_WORDS.newBusiness}
              rows={agenda.newBusiness}
              open={agenda.canEdit}
            >
              {agenda.canEdit && !agenda.full ? (
                <AddLine
                  label={AGENDA_WORDS.addNewBusinessLabel}
                  placeholder={
                    agenda.newBusiness.length === 0
                      ? AGENDA_WORDS.newBusinessEmpty
                      : AGENDA_WORDS.add
                  }
                  maxLength={EVENT_AGENDA_ITEM_MAX}
                  disabled={agenda.waiting}
                  gripSpace={agenda.newBusiness.length > 0}
                  onAdd={(text) => agenda.add(text, "new_business")}
                />
              ) : null}
            </AgendaPart>
          )}
        </>
      ) : null}
      {agenda.canEdit && agenda.full ? (
        <p className="fr:m-0 fr:text-meta fr:text-text-muted">{AGENDA_WORDS.full}</p>
      ) : null}
      <AgendaSuggestions agenda={agenda} />
    </section>
  );
}

/**
 * One part of the agenda, its own items or New business, in the kit's
 * `Sortable`: rows drag only within their part.
 */
function AgendaPart({
  agenda,
  label,
  rows,
  open,
  children,
}: {
  agenda: EventAgenda;
  label: string;
  rows: AgendaRowView[];
  /** This editor may add, order, nest and remove rows of this part. */
  open: boolean;
  children?: ReactNode;
}) {
  return (
    <Sortable
      label={label}
      rows={rows.map((row) => agendaRow(agenda, row, open))}
      movable={open && rows.length > 1}
      gripSpace={open && rows.length > 1}
      waiting={agenda.waiting}
      onMove={(from, to) => {
        const moved = rows[from]?.item.id;
        const onto = rows[to]?.item.id;
        if (moved && onto) agenda.move(moved, onto);
      }}
      onStep={(index, direction) => {
        const id = rows[index]?.item.id;
        return id ? agenda.step(id, direction) : null;
      }}
    >
      {children}
    </Sortable>
  );
}

/** One item as the kit's sortable row: its lead, its words, its menu. */
function agendaRow(
  agenda: EventAgenda,
  { item, depth, marker, source, canIndent, canOutdent }: AgendaRowView,
  open: boolean,
): SortableRow {
  const menu: MenuEntry[] = [];
  if (canIndent) {
    menu.push({
      label: AGENDA_WORDS.indent,
      icon: <IndentIncrease />,
      disabled: agenda.waiting,
      onSelect: () => agenda.indent(item.id),
    });
  }
  if (canOutdent) {
    menu.push({
      label: AGENDA_WORDS.outdent,
      icon: <IndentDecrease />,
      disabled: agenda.waiting,
      onSelect: () => agenda.outdent(item.id),
    });
  }
  if (agenda.checking) {
    menu.push({
      label: item.tabled ? AGENDA_WORDS.unmarkTabled : AGENDA_WORDS.markTabled,
      icon: <CirclePause />,
      disabled: agenda.waiting,
      // The mark as this row shows it, flipped: a replay on a newer agenda
      // sets it, never undoes the same mark made there (#6483).
      onSelect: () => agenda.setTabled(item.id, !item.tabled),
    });
  }
  if (open) {
    if (menu.length > 0) menu.push("separator");
    menu.push({
      label: AGENDA_WORDS.remove,
      icon: <Trash2 />,
      danger: true,
      disabled: agenda.waiting,
      onSelect: () => agenda.remove(item.id),
    });
  }

  // Once the meeting has started an editor checks items off, and a tabled
  // item wears its mark where its box would be; before it, and for a
  // member, the outline's marker leads.
  let lead: ReactNode = (
    <span
      aria-hidden="true"
      className="fr:min-w-5 fr:text-body fr:tabular-nums fr:text-text-muted"
    >
      {marker}.
    </span>
  );
  let title: ReactNode = item.text;
  if (item.tabled) {
    lead = <Chip>{AGENDA_WORDS.tabled}</Chip>;
  } else if (agenda.checking) {
    lead = undefined;
    title = (
      <Checkbox
        checked={item.done}
        disabled={agenda.waiting}
        onCheckedChange={(done) => agenda.setDone(item.id, done)}
      >
        {item.text}
      </Checkbox>
    );
  } else if (item.done) {
    title = (
      <>
        <span className="fr:sr-only">{AGENDA_WORDS.done}: </span>
        {item.text}
      </>
    );
  }
  return {
    key: item.id,
    label: item.text,
    title,
    meta: source ?? undefined,
    lead,
    depth,
    quiet: item.done || item.tabled,
    struck: item.done && !item.tabled,
    menu: menu.length > 0 ? menu : undefined,
    onIndent: canIndent ? () => agenda.indent(item.id) : undefined,
    onOutdent: canOutdent ? () => agenda.outdent(item.id) : undefined,
  };
}

/**
 * Suggested (#5534): what earlier minutes tabled or sent on, then the
 * model's few ideas, kept apart from the agenda itself (R15Meetings, Tana).
 * Each row has Add and Dismiss. Nothing shows when there is nothing to
 * suggest.
 */
function AgendaSuggestions({ agenda }: { agenda: EventAgenda }) {
  const list = agenda.suggestions;
  if (!list || (list.rows.length === 0 && !list.writing && !list.failed)) {
    return null;
  }
  return (
    <section
      aria-label={AGENDA_WORDS.suggested}
      className="fr:mt-3 fr:flex fr:flex-col fr:gap-2"
    >
      <SectionHeader
        title={AGENDA_WORDS.suggested}
        count={list.rows.length > 0 ? list.rows.length : undefined}
        action={
          list.canRefresh ? (
            <LinkButton onClick={list.refresh}>{AGENDA_WORDS.suggestAgain}</LinkButton>
          ) : undefined
        }
      />
      {list.rows.length > 0 ? (
        <div
          role="list"
          className="fr:overflow-hidden fr:rounded-group fr:border fr:border-line fr:bg-raised"
        >
          {list.rows.map(({ suggestion, source }) => (
            <div
              key={suggestion.id}
              role="listitem"
              className="fr:flex fr:min-h-row fr:items-center fr:gap-3 fr:border-t fr:border-line fr:py-2 fr:pr-2 fr:pl-control-inset fr:first:border-t-0"
            >
              <div className="fr:min-w-0 fr:flex-1">
                <div className="fr:text-body fr:break-words fr:text-text">
                  {suggestion.text}
                </div>
                {source ? (
                  <div className="fr:text-meta fr:text-text-muted">{source}</div>
                ) : null}
              </div>
              <Button
                size="small"
                aria-label={AGENDA_WORDS.suggestAddLabel(suggestion.text)}
                unmet={agenda.full ? AGENDA_WORDS.suggestFull : null}
                pending={list.busy === suggestion.id}
                disabled={list.busy !== null && list.busy !== suggestion.id}
                onClick={() => list.add(suggestion.id)}
              >
                {AGENDA_WORDS.suggestAdd}
              </Button>
              <IconButton
                size="small"
                label={AGENDA_WORDS.suggestDismissLabel(suggestion.text)}
                disabled={list.busy !== null}
                onClick={() => list.dismiss(suggestion.id)}
              >
                <X aria-hidden="true" />
              </IconButton>
            </div>
          ))}
        </div>
      ) : null}
      {list.writing ? (
        <p role="status" className="fr:m-0 fr:text-meta fr:text-text-muted">
          {AGENDA_WORDS.suggestWriting}
        </p>
      ) : null}
      {list.failed ? (
        <p role="status" className="fr:m-0 fr:text-meta fr:text-text-muted">
          {AGENDA_WORDS.suggestFailed}
        </p>
      ) : null}
    </section>
  );
}
