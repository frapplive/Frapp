"use client";

import {
  EVENT_TYPES_WORDS as WORDS,
  useEventTypeForm,
  useEventTypesSettings,
  type EventType,
} from "@repo/hooks";
import { usePointWords } from "@repo/hooks/use-point-words";
import { KindTicket } from "@repo/ui/web/kind-mark";
import { eventTypeColorKeyOrNull } from "@repo/validation";
import { Field } from "@repo/ui/web/field";
import { NumberField } from "@repo/ui/web/number-field";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";
import { Choice } from "@repo/ui/web/segments";
import { Switch } from "@repo/ui/web/switch";
import {
  TypesListView,
  TypesRow,
  type TypeFormView,
  type UseTypeForm,
} from "./types-list";

/**
 * Settings › Chapter › Calendar › Events › Event types (3F8, #7450): the
 * chapter's kinds of event, each with the points and attendance an event
 * picking it starts with, and whether going counts as study hours. Drawn by the shared types list (`types-list.tsx`,
 * #7922), which this kind feeds a ticket in its color, its describe line and its
 * Points and Attendance fields. Its colour is drawn, not picked: the server
 * gives each type its own (`color_key`).
 *
 * The phone's view is `apps/mobile/frapp/settings/event-types.tsx`: the same
 * list, form, words and order. The model is `@repo/hooks`'
 * `event-types-settings.ts`.
 */

/** The row on Calendar's Events tab: how many types, opening the list. */
export function EventTypesRow({ onOpen }: { onOpen: () => void }) {
  const { query, types } = useEventTypesSettings();
  return (
    <TypesRow
      setting="event-types"
      title={WORDS.title}
      count={query.data !== undefined ? types.length : null}
      onOpen={onOpen}
    />
  );
}

/** The list, opened as a view inside the window. */
export function EventTypesView() {
  const settings = useEventTypesSettings();
  const words = usePointWords();
  return (
    <TypesListView
      settings={settings}
      words={WORDS}
      useForm={useEventTypeFormView}
      lead={(type) => (
        <KindTicket
          color={eventTypeColorKeyOrNull(type.color_key) ?? "plain"}
        />
      )}
      meta={(type) => WORDS.describe(type, words)}
    />
  );
}

const ATTENDANCE = [
  { value: "optional", label: WORDS.optional },
  { value: "required", label: WORDS.required },
] as const;

/** An event type's form: its name, then Points and Attendance. */
const useEventTypeFormView: UseTypeForm<EventType> = (args) => {
  const words = usePointWords();
  const form = useEventTypeForm(args);
  return {
    name: form.draft.name,
    setName: (name) => form.set({ name }),
    nameMax: form.nameMax,
    unmet: form.unmet,
    saving: form.saving,
    deleting: form.deleting,
    changed: form.changed,
    save: form.save,
    remove: form.remove,
    deleteLine: WORDS.deleteLine(words),
    fields: (
      <>
        <Field label={WORDS.points(words)}>
          <NumberField
            value={form.draft.points}
            onChange={(points) => form.set({ points })}
          />
        </Field>
        <div className="fr:flex fr:flex-col fr:gap-1.5">
          <span className="fr:text-label fr:text-text-muted">
            {WORDS.attendance}
          </span>
          <Choice<"optional" | "required">
            label={WORDS.attendance}
            value={form.draft.required ? "required" : "optional"}
            onChange={(next) => form.set({ required: next === "required" })}
            options={ATTENDANCE}
          />
        </div>
        {form.hoursOn ? (
          <Group>
            <Row
              title={WORDS.study}
              trailing={
                <Switch
                  label={WORDS.study}
                  checked={form.draft.study}
                  onCheckedChange={(study) => form.set({ study })}
                />
              }
            />
          </Group>
        ) : null}
      </>
    ),
  } satisfies TypeFormView;
};
