"use client";

import { type AiSuggestion, useViewerUserId } from "@repo/hooks";
import { agendaItemProblem, useAgendaItems } from "@repo/hooks/channel-meeting";
import { useCreateDraft } from "@repo/hooks/create-drafts";
import { AGENDA_WORDS } from "@repo/hooks/event-agenda";
import { askEditedEventDay } from "@repo/hooks/use-ask-proposal-card";
import { actionFailure } from "@repo/hooks/use-failure-line";
import {
  ACT_COPY,
  EVENT_AGENDA_ITEM_MAX,
  normalizeAgendaText,
} from "@repo/validation";
import { AddLine } from "@repo/ui/web/add-line";
import { EmojiText } from "@repo/ui/web/emoji";
import { TextField } from "@repo/ui/web/field";
import { IconButton } from "@repo/ui/web/icon-button";
import { Picker } from "@repo/ui/web/picker";
import { useUnsavedGuard } from "@repo/ui/web/unsaved-guard";
import { FormPane, PropertyRow } from "../ui/form-pane";

/** Each item with an id of its own, so adding it again adds nothing twice. */
type Agenda = { eventId: string; items: { id: string; text: string }[] };

type Draft = Agenda & {
  /**
   * What an Add that failed part of the way sent: some of it is on that
   * event's agenda.
   */
  sent?: Agenda;
};

/**
 * What to take off again so the agenda reads as `now` does. An item the
 * agenda holds can't be reworded there, and new ones go on its end, so that
 * is everything sent from the first one that has changed.
 */
function changedSince(sent: Agenda, now: Agenda): Agenda["items"] {
  if (sent.eventId !== now.eventId) return sent.items;
  const changed = sent.items.findIndex(
    ({ id, text }, place) =>
      now.items[place]?.id !== id || now.items[place].text !== text,
  );
  return changed === -1 ? [] : sent.items.slice(changed);
}

/**
 * Items Frapp Intelligence drafted for an event's agenda, to be reworded,
 * taken out or added to before they go on it. They go on one at a time, as
 * the member's own, by the same route the event's page adds them by.
 */
export function AskAgendaForm({
  suggestionId,
  agenda,
  eventId,
  onAdded,
  settle,
}: {
  suggestionId: string;
  agenda: NonNullable<AiSuggestion["agenda_items"]>;
  /** The event picked on the card. */
  eventId: string;
  /** Where the window goes once they are on it. */
  onAdded: () => void;
  /** Ends the card they were drafted on, whoever is looking. */
  settle: (eventId: string) => void;
}) {
  const { add, remove } = useAgendaItems();
  const drafted = (): Draft => ({
    eventId,
    items: agenda.items.map((text) => ({ id: crypto.randomUUID(), text })),
  });
  const kept = useCreateDraft<Draft>(
    {
      viewerId: useViewerUserId(),
      channelId: `ask:${suggestionId}`,
      onDone: onAdded,
      settle: () => settle(kept.draft.eventId),
    },
    "event",
    drafted,
  );
  const guard = useUnsavedGuard({ changed: kept.changed });
  const { items } = kept.draft;
  const event =
    agenda.events.find(({ id }) => id === kept.draft.eventId) ??
    agenda.events[0];
  const ready = items.flatMap(({ id, text }) => {
    const clean = normalizeAgendaText(text);
    return clean ? [{ id, text: clean }] : [];
  });
  const setItems = (next: Draft["items"]) =>
    kept.update({ ...kept.draft, items: next });
  const { sent } = kept.draft;
  // They go one at a time, and what is changed meanwhile wouldn't go.
  const held = kept.posting;

  const submit = () => {
    const now: Agenda = { eventId: kept.draft.eventId, items: ready };
    void kept.send(async () => {
      let doing: "add" | "remove" = "remove";
      try {
        for (const { id } of sent ? changedSince(sent, now) : []) {
          await remove.mutateAsync({ eventId: sent!.eventId, itemId: id });
        }
        doing = "add";
        for (const item of now.items) {
          await add.mutateAsync({ eventId: now.eventId, ...item });
        }
        return null;
      } catch (error) {
        return {
          ...actionFailure(error, agendaItemProblem(error, doing)),
          ...(doing === "add"
            ? { mark: (draft: Draft): Draft => ({ ...draft, sent: now }) }
            : {}),
        };
      }
    });
  };

  return (
    <FormPane
      track="Ask agenda form submit"
      heading={AGENDA_WORDS.heading}
      actionLabel={ACT_COPY.add_to_agenda}
      unmet={ready.length > 0 ? null : AGENDA_WORDS.add}
      pending={kept.posting}
      onAction={submit}
      restored={kept.restored}
      // What was sent is still on the agenda, to be taken off by the next Add.
      onDiscard={() =>
        sent ? kept.update({ ...drafted(), sent }) : kept.discard()
      }
      failure={kept.failure}
      guard={guard}
      title={
        event ? (
          <p className="fr:m-0 fr:text-display fr:text-text">
            <EmojiText text={event.name} />
          </p>
        ) : null
      }
    >
      {agenda.events.length > 1 ? (
        <PropertyRow label={ACT_COPY.pick_event}>
          <Picker
            label={ACT_COPY.pick_event}
            value={kept.draft.eventId}
            disabled={held}
            options={agenda.events.map((each) => ({
              value: each.id,
              label: each.name,
              detail: askEditedEventDay(each),
            }))}
            onChange={(next) => kept.update({ ...kept.draft, eventId: next })}
          />
        </PropertyRow>
      ) : null}
      <PropertyRow label={AGENDA_WORDS.heading} stacked>
        {items.map(({ id, text }, place) => (
          <div key={id} className="fr:flex fr:items-center fr:gap-2">
            <div className="fr:min-w-0 fr:flex-1">
              <TextField
                size="small"
                aria-label={`${AGENDA_WORDS.heading} ${place + 1}`}
                maxLength={EVENT_AGENDA_ITEM_MAX}
                value={text}
                readOnly={held}
                onChange={(change) =>
                  setItems(
                    items.map((item) =>
                      item.id === id
                        ? { ...item, text: change.target.value }
                        : item,
                    ),
                  )
                }
              />
            </div>
            <IconButton
              symbol="close"
              size="small"
              track="ask-agenda-form: remove"
              label={`${AGENDA_WORDS.remove} ${text}`.trim()}
              disabled={held}
              onClick={() => setItems(items.filter((item) => item.id !== id))}
            />
          </div>
        ))}
        <AddLine
          label={AGENDA_WORDS.addLabel}
          placeholder={AGENDA_WORDS.add}
          disabled={held}
          maxLength={EVENT_AGENDA_ITEM_MAX}
          onAdd={(text) => {
            const clean = normalizeAgendaText(text);
            if (!clean) return false;
            setItems([...items, { id: crypto.randomUUID(), text: clean }]);
            return true;
          }}
        />
      </PropertyRow>
    </FormPane>
  );
}
