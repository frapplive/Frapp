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

type Draft = {
  eventId: string;
  /** Each with an id of its own, so adding it again adds nothing twice. */
  items: { id: string; text: string }[];
};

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
}: {
  suggestionId: string;
  agenda: NonNullable<AiSuggestion["agenda_items"]>;
  /** The event picked on the card. */
  eventId: string;
  onAdded: (eventId: string) => void;
}) {
  const { add } = useAgendaItems();
  const kept = useCreateDraft<Draft>(
    {
      viewerId: useViewerUserId(),
      channelId: `ask:${suggestionId}`,
      onDone: () => onAdded(kept.draft.eventId),
    },
    "event",
    () => ({
      eventId,
      items: agenda.items.map((text) => ({ id: crypto.randomUUID(), text })),
    }),
  );
  const guard = useUnsavedGuard({ changed: kept.changed });
  const { items } = kept.draft;
  const event =
    agenda.events.find(({ id }) => id === kept.draft.eventId) ??
    agenda.events[0];
  const sent = items.flatMap(({ id, text }) => {
    const clean = normalizeAgendaText(text);
    return clean ? [{ id, text: clean }] : [];
  });
  const setItems = (next: Draft["items"]) =>
    kept.update({ ...kept.draft, items: next });

  return (
    <FormPane
      track="Ask agenda form submit"
      heading={AGENDA_WORDS.heading}
      actionLabel={ACT_COPY.add_to_agenda}
      unmet={sent.length > 0 ? null : AGENDA_WORDS.add}
      pending={kept.posting}
      onAction={() =>
        void kept.send(async () => {
          try {
            for (const item of sent) {
              await add.mutateAsync({ eventId: kept.draft.eventId, ...item });
            }
            return null;
          } catch (error) {
            return actionFailure(error, agendaItemProblem(error, "add"));
          }
        })
      }
      restored={kept.restored}
      onDiscard={kept.discard}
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
              onClick={() => setItems(items.filter((item) => item.id !== id))}
            />
          </div>
        ))}
        <AddLine
          label={AGENDA_WORDS.addLabel}
          placeholder={AGENDA_WORDS.add}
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
