import { type ReactNode, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  AGENDA_PHONE_FOLD,
  AGENDA_WORDS,
  useEventAgenda,
  type AgendaRowView,
  type EventAgenda,
} from "@repo/hooks/event-agenda";
import type { EventPage } from "@repo/hooks/event-page";
import { EVENT_AGENDA_ITEM_MAX } from "@repo/validation";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { color, size, space, text } from "../theme";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { Chip } from "../ui/chip";
import type { MenuEntry } from "../ui/menu";
import { LinkButton, SectionHeader } from "../ui/section-header";
import {
  AddLine,
  ShowAllLine,
  Sortable,
  type SortableRow,
} from "../ui/sortable";
import { toast, toastLine } from "../ui/toast";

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
  const hold = usePaidWriteHold();
  const agenda = useEventAgenda(page, {
    // A lapsed chapter reads the agenda but gets no controls whose writes
    // would only be refused.
    canEdit: page.canEdit && !hold.hold,
    onProblem: (title, detail) =>
      toast({ line: detail ? toastLine(title, detail) : title }),
  });
  const [unfolded, setUnfolded] = useState(false);
  if (!agenda.visible) return null;

  // Only a reader's list folds: an editor orders the whole of it.
  const folds =
    !agenda.reshape && !agenda.checking && agenda.own.length > AGENDA_PHONE_FOLD;
  const own =
    folds && !unfolded ? agenda.own.slice(0, AGENDA_PHONE_FOLD) : agenda.own;

  return (
    <View style={styles.section}>
      <View>
        <SectionHeader
          title={AGENDA_WORDS.heading}
          count={agenda.progress ?? (agenda.count > 0 ? agenda.count : undefined)}
        />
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
          {agenda.reshape && !agenda.full ? (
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
      </View>
      {agenda.newBusiness &&
      (agenda.newBusiness.length > 0 || agenda.canEdit) ? (
        <View>
          <SectionHeader
            title={AGENDA_WORDS.newBusiness}
            count={
              agenda.newBusiness.length > 0
                ? agenda.newBusiness.length
                : undefined
            }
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
                placeholder={
                  agenda.newBusiness.length === 0
                    ? AGENDA_WORDS.newBusinessEmpty
                    : AGENDA_WORDS.add
                }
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
      rows={rows.map((row) => agendaRow(agenda, row, open))}
      movable={open && rows.length > 1}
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

/** One item as the kit's sortable row, as web's `agendaRow` builds it. */
function agendaRow(
  agenda: EventAgenda,
  { item, depth, marker, source, canIndent, canOutdent }: AgendaRowView,
  open: boolean,
): SortableRow {
  const menu: MenuEntry[] = [];
  if (canIndent) {
    menu.push({
      label: AGENDA_WORDS.indent,
      icon: "indent",
      disabled: agenda.waiting,
      onSelect: () => agenda.indent(item.id),
    });
  }
  if (canOutdent) {
    menu.push({
      label: AGENDA_WORDS.outdent,
      icon: "outdent",
      disabled: agenda.waiting,
      onSelect: () => agenda.outdent(item.id),
    });
  }
  if (agenda.checking) {
    menu.push({
      label: item.tabled ? AGENDA_WORDS.unmarkTabled : AGENDA_WORDS.markTabled,
      icon: "tabled",
      disabled: agenda.waiting,
      // The mark as this row shows it, flipped (#6483).
      onSelect: () => agenda.setTabled(item.id, !item.tabled),
    });
  }
  if (open) {
    if (menu.length > 0) menu.push("separator");
    menu.push({
      label: AGENDA_WORDS.remove,
      icon: "delete",
      danger: true,
      disabled: agenda.waiting,
      onSelect: () => agenda.remove(item.id),
    });
  }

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
        checked={item.done}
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
  const list = agenda.suggestions;
  if (!list || (list.rows.length === 0 && !list.writing && !list.failed)) {
    return null;
  }
  return (
    <View accessibilityLabel={AGENDA_WORDS.suggested}>
      <SectionHeader
        title={AGENDA_WORDS.suggested}
        count={list.rows.length > 0 ? list.rows.length : undefined}
        action={
          list.canRefresh ? (
            <LinkButton label={AGENDA_WORDS.suggestAgain} onPress={list.refresh} />
          ) : undefined
        }
      />
      {list.rows.length > 0 ? (
        <Sortable
          label={AGENDA_WORDS.suggested}
          movable={false}
          onMove={() => {}}
          rows={list.rows.map(({ suggestion, source }) => ({
            key: suggestion.id,
            label: suggestion.text,
            title: suggestion.text,
            meta: source ?? undefined,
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
                accessibilityLabel={AGENDA_WORDS.suggestAddLabel(
                  suggestion.text,
                )}
                size="base"
                unmet={agenda.full ? AGENDA_WORDS.suggestFull : null}
                pending={list.busy === suggestion.id}
                onPress={() => list.add(suggestion.id)}
              />
            ),
          }))}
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
});
