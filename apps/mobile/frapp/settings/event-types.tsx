import {
  EVENT_TYPES_WORDS as WORDS,
  useEventTypeForm,
  useEventTypesSettings,
  type EventType,
} from "@repo/hooks";
import { usePointWords } from "@repo/hooks/use-point-words";
import { KindTicket } from "@repo/ui/phone/kind-mark";
import { eventTypeColorKeyOrNull } from "@repo/validation";
import { Field } from "@repo/ui/phone/field";
import { NumberField } from "@repo/ui/phone/number-field";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { Choice } from "@repo/ui/phone/segments";
import { Switch } from "@repo/ui/phone/switch";
import { TypesListScreen, type UseTypeForm } from "./types-list";

/**
 * Settings › Chapter › Calendar › Events › Event types on the phone (3F8,
 * #7450): the same list, form, words and order as web's
 * `apps/web/frapp/settings/event-types.tsx`. Drawn by the shared types list
 * (`types-list.tsx`, #7922), which this kind feeds a ticket in its color, its
 * describe line and its Points, Attendance and study hours (#8758) fields.
 * The model is `@repo/hooks`' `event-types-settings.ts`.
 */
export function EventTypesScreen({ backTo }: { backTo: string }) {
  const settings = useEventTypesSettings();
  const words = usePointWords();
  return (
    <TypesListScreen
      backTo={backTo}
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

/**
 * An event type's form: its name, then Points and Attendance, and whether a
 * mark at one gives study hours, where the chapter keeps hours (#8758).
 */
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
    fields: (submit) => (
      <>
        <Field label={WORDS.points(words)}>
          <NumberField
            value={form.draft.points}
            onChange={(points) => form.set({ points })}
            onSubmit={submit}
          />
        </Field>
        <Choice<"optional" | "required">
          label={WORDS.attendance}
          value={form.draft.required ? "required" : "optional"}
          onChange={(next) => form.set({ required: next === "required" })}
          options={ATTENDANCE}
        />
        {form.hoursOn ? (
          <Group>
            <Row
              size="base"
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
  };
};
