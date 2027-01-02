"use client";

import type { ReactNode } from "react";
import { CHANNEL_MEETING_WORDS } from "@repo/hooks/channel-meeting";
import {
  AGENDA_WORDS,
  type AgendaRowView,
  type EventAgenda,
} from "@repo/hooks/event-agenda";
import {
  agendaHeadingCount,
  agendaMenu,
  agendaNewBusinessCount,
  agendaPartMoves,
  agendaSuggestionRow,
  agendaSuggestionsShown,
  useEventAgendaOnPage,
} from "@repo/hooks/event-agenda-view";
import type { EventPage } from "@repo/hooks/event-page";
import { EVENT_AGENDA_ITEM_MAX, frappLinkWebHref } from "@repo/validation";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { FOCUS_CLASS } from "@repo/ui/web/focus";
import { Button } from "@repo/ui/web/button";
import { Checkbox } from "@repo/ui/web/checkbox";
import { Chip } from "@repo/ui/web/chip";
import { IconButton } from "@repo/ui/web/icon-button";
import type { MenuEntry } from "@repo/ui/web/menu";
import { SectionHeader } from "@repo/ui/web/section-header";
import { LinkButton } from "@repo/ui/web/link-button";
import { pressAttributes } from "@repo/ui/web/press-name";
import { AddLine } from "@repo/ui/web/add-line";
import { Sortable, type SortableRow } from "@repo/ui/web/sortable";
import { errorToast } from "@repo/ui/web/toast";
import { Link } from "@repo/ui/web/page-move";

type Ready = Extract<EventPage, { status: "ready" }>;

/**
 * A meeting's agenda on its page (cutover 3B9, #7283; R15Meetings' "Adding
 * to the agenda"): "Agenda N", the items in order with where each came from,
 * "Add an item" as the list's last row, New business once the chapter keeps
 * minutes, and Suggested under it. What it says, and for whom, is
 * `useEventAgenda` (`@repo/hooks/event-agenda`, held and counted by
 * `@repo/hooks/event-agenda-view`), which the phone's
 * `event-agenda.tsx` reads too.
 *
 * Members read it. Whoever may edit the event drags a row by its grip (the
 * arrow keys move it a step, a parent with its sub-items), and acts on it
 * from its "..." or a right click: Indent, Outdent, and Remove, last and red.
 * From the meeting's start the agenda's own items lock: they are checked
 * off, or marked tabled from the same menu (#6482); New business stays open.
 */
export function EventAgenda({ page }: { page: Ready }) {
  const agenda = useEventAgendaHere(page);
  if (!agenda.visible) return null;
  return <AgendaBody agenda={agenda} titled />;
}

/**
 * The agenda an event's page holds, with its holds and its problems said as
 * the page says them: the page reads it once, for whether its Agenda tab
 * shows and for the tab itself.
 */
export function useEventAgendaHere(page: Ready): EventAgenda {
  const hold = usePaidWriteHold();
  return useEventAgendaOnPage(page, hold.hold, (title, detail) =>
    errorToast({
      line: detail ? `${title}. ${detail}` : title,
      track: "event-agenda: title",
    }),
  );
}

/**
 * The agenda in its own tab on the event's page: the tab already says
 * Agenda and its count, so only the progress line leads it once the meeting
 * runs ("3 of 7 done").
 */
export function AgendaTabPanel({ agenda }: { agenda: EventAgenda }) {
  return <AgendaBody agenda={agenda} titled={false} />;
}

function AgendaBody({
  agenda,
  titled,
}: {
  agenda: EventAgenda;
  /** Under its own heading (a meeting's chat pane), not in a tab. */
  titled: boolean;
}) {
  const adds = agenda.adds && !agenda.full;
  return (
    <section
      aria-label={AGENDA_WORDS.heading}
      className="fr:flex fr:flex-col fr:gap-2"
    >
      {titled ? (
        <SectionHeader
          title={AGENDA_WORDS.heading}
          count={agendaHeadingCount(agenda)}
        />
      ) : agenda.progress ? (
        <p className="fr:m-0 fr:text-label fr:text-text-muted">
          {agenda.progress}
        </p>
      ) : null}
      {agenda.own.length > 0 || adds ? (
        <AgendaPart
          agenda={agenda}
          label={AGENDA_WORDS.heading}
          rows={agenda.own}
          open={agenda.reshape}
        >
          {adds ? (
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
      ) : null}
      {agenda.newBusiness ? (
        <>
          <SectionHeader
            size={titled ? undefined : "title"}
            title={AGENDA_WORDS.newBusiness}
            count={agendaNewBusinessCount(agenda.newBusiness)}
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
                  placeholder={AGENDA_WORDS.add}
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
        <p className="fr:m-0 fr:text-meta fr:text-text-muted">
          {AGENDA_WORDS.full}
        </p>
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
      rows={rows.map((row) => agendaRow(agenda, row))}
      movable={open && rows.length > 1}
      waiting={agenda.waiting}
      {...agendaPartMoves(agenda, rows)}
    >
      {children}
    </Sortable>
  );
}

/** The symbol each of the agenda menu's entries draws on web. */
const MENU_ICONS = {
  indent: "indent",
  outdent: "outdent",
  tabled: "tabled",
  remove: "delete",
} as const;

/** One item as the kit's sortable row: its lead, its words, its menu. */
function agendaRow(agenda: EventAgenda, row: AgendaRowView): SortableRow {
  const { item, depth, marker, source, fromMessage, canIndent, canOutdent } =
    row;
  const menu: MenuEntry[] = agendaMenu(agenda, row, MENU_ICONS);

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
  let titleControl: ReactNode;
  if (item.tabled) {
    lead = <Chip label={AGENDA_WORDS.tabled} />;
  } else if (agenda.checking) {
    lead = undefined;
    titleControl = (
      <Checkbox
        track="event-agenda: item text"
        checked={item.done}
        quiet={item.done}
        disabled={agenda.waiting}
        onCheckedChange={(done) => agenda.setDone(item.id, done)}
      >
        {item.text}
      </Checkbox>
    );
  } else if (item.done) {
    titleControl = (
      <>
        <span className="fr:sr-only">{AGENDA_WORDS.done}: </span>
        {item.text}
      </>
    );
  }
  return {
    key: item.id,
    label: item.text,
    title: item.text,
    titleControl,
    meta: fromMessage ? (
      <>
        {source ? `${source} · ` : null}
        <Link
          {...pressAttributes("event-agenda: from chat")}
          href={frappLinkWebHref({
            id: item.id,
            kind: "message",
            channel_id: fromMessage.channel_id,
            message_id: fromMessage.message_id,
          })}
          at="side"
          className={`fr:font-semibold fr:text-accent-text fr:hover:underline ${FOCUS_CLASS}`}
        >
          {CHANNEL_MEETING_WORDS.fromChat}
        </Link>
      </>
    ) : (
      (source ?? undefined)
    ),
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
  const list = agendaSuggestionsShown(agenda);
  if (!list) return null;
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
            <LinkButton
              label={AGENDA_WORDS.suggestAgain}
              onClick={list.refresh}
            />
          ) : undefined
        }
      />
      {list.rows.length > 0 ? (
        <Sortable
          label={AGENDA_WORDS.suggested}
          movable={false}
          onMove={() => {}}
          rows={list.rows.map((view) => {
            const { suggestion } = view;
            return {
              ...agendaSuggestionRow(view),
              trailing: (
                <>
                  <Button
                    label={AGENDA_WORDS.suggestAdd}
                    size="small"
                    says={AGENDA_WORDS.suggestAddLabel(suggestion.text)}
                    unmet={agenda.full ? AGENDA_WORDS.suggestFull : null}
                    pending={list.busy === suggestion.id}
                    disabled={list.busy !== null && list.busy !== suggestion.id}
                    onClick={() => list.add(suggestion.id)}
                  />
                  <IconButton
                    symbol="close"
                    size="small"
                    label={AGENDA_WORDS.suggestDismissLabel(suggestion.text)}
                    word={AGENDA_WORDS.suggestDismiss}
                    disabled={list.busy !== null}
                    onClick={() => list.dismiss(suggestion.id)}
                  />
                </>
              ),
            };
          })}
        />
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
