import { type ReactNode, useState } from "react";
import {
  AccessibilityInfo,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  AGENDA_PHONE_FOLD,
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
import { EVENT_AGENDA_ITEM_MAX, toastLine } from "@repo/validation";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { color, size, space, text } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { Checkbox } from "@repo/ui/phone/checkbox";
import { Chip } from "@repo/ui/phone/chip";
import type { MenuEntry } from "@repo/ui/phone/menu";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { LinkButton } from "@repo/ui/phone/link-button";
import { AddLine } from "@repo/ui/phone/add-line";
import { Sortable, type SortableRow } from "@repo/ui/phone/sortable";
import { errorToast } from "@repo/ui/phone/toast";

type Ready = Extract<EventPage, { status: "ready" }>;

/**
 * A meeting's agenda on the phone (cutover 3B9, #7283; R15Meetings' "The
 * agenda on the phone", R7Phones 5), web's `EventAgenda`
 * (`apps/web/frapp/events/event-agenda.tsx`) with its words in its order:
 * "Agenda N", the items with where each came from, "Add an item" as the
 * last row, New business, and Suggested. What it says, and for whom, is
 * `useEventAgenda` (`@repo/hooks/event-agenda`).
 *
 * A member reads the first five items, then "Show all N" (R7Phones 5).
 * Whoever may edit the event sees them all: a finger on a row's grip moves
 * it, and its "..." or a long press opens Indent, Outdent and Remove; a
 * screen reader gets Move up and Move down on the row. From the start the
 * agenda's own items are checked off or marked tabled (#6482), and New
 * business stays open.
 */
export function EventAgenda({ page }: { page: Ready }) {
  const agenda = useEventAgendaHere(page);
  if (!agenda.visible) return null;
  return <AgendaBody agenda={agenda} titled />;
}

/**
 * The agenda an event's screen holds, its holds and problems said as the
 * screen says them: the screen reads it once, for whether its Agenda tab
 * shows and for the tab itself, as web's `useEventAgendaHere`.
 */
export function useEventAgendaHere(page: Ready): EventAgenda {
  const hold = usePaidWriteHold();
  return useEventAgendaOnPage(page, hold.hold, (title, detail) =>
    errorToast({
      line: detail ? toastLine(title, detail) : title,
      track: "event-agenda: toast line",
    }),
  );
}

/**
 * The agenda in its own tab on the event's screen: the tab says Agenda and
 * its count, so only the progress line leads it once the meeting runs.
 */
export function AgendaTabPanel({ agenda }: { agenda: EventAgenda }) {
  return <AgendaBody agenda={agenda} titled={false} />;
}

function AgendaBody({
  agenda,
  titled,
}: {
  agenda: EventAgenda;
  /** Under its own heading, not in a tab. */
  titled: boolean;
}) {
  const [unfolded, setUnfolded] = useState(false);

  // Only a reader's list folds: an editor orders the whole of it.
  const folds =
    !agenda.reshape &&
    !agenda.checking &&
    agenda.own.length > AGENDA_PHONE_FOLD;
  const own =
    folds && !unfolded ? agenda.own.slice(0, AGENDA_PHONE_FOLD) : agenda.own;
  const adds = agenda.adds && !agenda.full;

  return (
    <View style={styles.section}>
      <View>
        {titled ? (
          <SectionHeader
            title={AGENDA_WORDS.heading}
            count={agendaHeadingCount(agenda)}
          />
        ) : agenda.progress ? (
          <Text style={[styles.note, styles.progress]}>{agenda.progress}</Text>
        ) : null}
        {own.length > 0 || adds ? (
          <AgendaPart
            agenda={agenda}
            label={AGENDA_WORDS.heading}
            rows={own}
            open={agenda.reshape}
          >
            {folds ? (
              <ShowAllLine
                label={
                  unfolded
                    ? AGENDA_WORDS.showFewer
                    : AGENDA_WORDS.showAll(agenda.own.length)
                }
                onPress={() => setUnfolded((was) => !was)}
              />
            ) : null}
            {adds ? (
              <AddLine
                label={AGENDA_WORDS.addLabel}
                placeholder={AGENDA_WORDS.add}
                maxLength={EVENT_AGENDA_ITEM_MAX}
                disabled={agenda.waiting}
                ruled={own.length > 0}
                onAdd={(line) => agenda.add(line, "agenda")}
              />
            ) : null}
          </AgendaPart>
        ) : null}
      </View>
      {agenda.newBusiness &&
      (agenda.newBusiness.length > 0 || agenda.canEdit) ? (
        <View>
          <SectionHeader
            title={AGENDA_WORDS.newBusiness}
            count={agendaNewBusinessCount(agenda.newBusiness)}
          />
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
                ruled={agenda.newBusiness.length > 0}
                onAdd={(line) => agenda.add(line, "new_business")}
              />
            ) : null}
          </AgendaPart>
        </View>
      ) : null}
      {agenda.canEdit && agenda.full ? (
        <Text style={styles.note}>{AGENDA_WORDS.full}</Text>
      ) : null}
      <AgendaSuggestions agenda={agenda} />
    </View>
  );
}

/** One part of the agenda in the kit's `Sortable`: rows move within it. */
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

/** Opens the rest of a folded list, or folds it again: its last row. */
function ShowAllLine({
  label,
  onPress,
}: {
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.showAll, pressed && styles.pressed]}
    >
      <Text style={styles.showAllText}>{label}</Text>
    </Pressable>
  );
}

/** The symbol each of the agenda menu's entries draws on the phone. */
const MENU_ICONS = {
  indent: "indent",
  outdent: "outdent",
  tabled: "tabled",
  remove: "delete",
} as const;

/** One item as the kit's sortable row, as web's `agendaRow` builds it. */
function agendaRow(agenda: EventAgenda, row: AgendaRowView): SortableRow {
  const { item, depth, marker, source } = row;
  const menu: MenuEntry[] = agendaMenu(agenda, row, MENU_ICONS, (entry) => {
    // Said for a screen reader, as web's keys say it.
    if (entry.key === "indent" || entry.key === "outdent") {
      AccessibilityInfo.announceForAccessibility(
        entry.key === "indent"
          ? AGENDA_WORDS.indented(item.text)
          : AGENDA_WORDS.outdented(item.text),
      );
    }
  });

  let lead: ReactNode = (
    <Text style={styles.marker} accessible={false}>
      {marker}.
    </Text>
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
  }
  return {
    key: item.id,
    label: item.tabled
      ? `${AGENDA_WORDS.tabled}: ${item.text}`
      : item.done && !agenda.checking
        ? `${AGENDA_WORDS.done}: ${item.text}`
        : item.text,
    title: item.text,
    titleControl,
    meta: source ?? undefined,
    lead,
    depth,
    quiet: item.done || item.tabled,
    struck: item.done && !item.tabled,
    menu: menu.length > 0 ? menu : undefined,
  };
}

/**
 * Suggested (#5534), web's `AgendaSuggestions`: each row's words and where
 * it came from, with Add; Dismiss is the row's long press and "...".
 */
function AgendaSuggestions({ agenda }: { agenda: EventAgenda }) {
  const list = agendaSuggestionsShown(agenda);
  if (!list) return null;
  return (
    <View accessibilityLabel={AGENDA_WORDS.suggested}>
      <SectionHeader
        title={AGENDA_WORDS.suggested}
        count={list.rows.length > 0 ? list.rows.length : undefined}
        action={
          list.canRefresh ? (
            <LinkButton
              label={AGENDA_WORDS.suggestAgain}
              onPress={list.refresh}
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
              lead: undefined,
              menu:
                list.busy === null
                  ? [
                      {
                        label: AGENDA_WORDS.suggestDismiss,
                        icon: "close",
                        onSelect: () => list.dismiss(suggestion.id),
                      },
                    ]
                  : undefined,
              trailing: (
                <Button
                  label={AGENDA_WORDS.suggestAdd}
                  says={AGENDA_WORDS.suggestAddLabel(suggestion.text)}
                  size="small"
                  unmet={agenda.full ? AGENDA_WORDS.suggestFull : null}
                  pending={list.busy === suggestion.id}
                  onPress={() => list.add(suggestion.id)}
                />
              ),
            };
          })}
        />
      ) : null}
      {list.writing ? (
        <Text accessibilityLiveRegion="polite" style={styles.note}>
          {AGENDA_WORDS.suggestWriting}
        </Text>
      ) : null}
      {list.failed ? (
        <Text accessibilityLiveRegion="polite" style={styles.note}>
          {AGENDA_WORDS.suggestFailed}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: space[4] },
  marker: {
    ...text("bodyLarge"),
    color: color.textMuted,
    fontVariant: ["tabular-nums"],
    minWidth: space[5],
  },
  note: {
    ...text("meta"),
    color: color.textMuted,
    paddingHorizontal: size.screenInset,
    paddingTop: space[2],
  },
  showAll: {
    minHeight: size.rowCompact,
    justifyContent: "center",
    paddingHorizontal: size.controlInset,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.line,
  },
  showAllText: { ...text("meta", "semibold"), color: color.textMuted },
  pressed: { backgroundColor: color.fillHover },
  /** Above the rows, where a heading's count would sit. */
  progress: { paddingTop: 0, paddingBottom: space[2] },
});
