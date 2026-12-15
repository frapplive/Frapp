import { useState } from "react";
import { StyleSheet, View } from "react-native";
import {
  EVENT_TYPES_WORDS as WORDS,
  useEventTypeForm,
  useEventTypesSettings,
  type EventType,
} from "@repo/hooks";
import { usePointWords } from "@repo/hooks/use-point-words";
import {
  CONTROL_WORDS,
  OFFLINE_WORD,
  eventTypeColorKeyOrNull,
} from "@repo/validation";
import { useConnection } from "@/lib/connection/use-connection";
import { color, space } from "../theme";
import { Button } from "../ui/button";
import { EventDot } from "../ui/chip";
import { Dialog } from "../ui/dialog";
import { Field, TextField } from "../ui/field";
import { NumberField } from "../ui/number-field";
import { Header } from "../ui/header";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { Choice } from "../ui/segments";
import { Sheet } from "../ui/sheet";
import { EmptyLine, ErrorCard } from "../ui/states";
import { Symbol } from "../ui/symbol";
import { toast } from "../ui/toast";
import { ReadOnlyLine } from "./chapter-profile-field";
import { Footnote } from "./feature-page-screen";

/**
 * Settings › Chapter › Calendar › Events › Event types on the phone (3F8,
 * #7450): the same list, form, words and order as web's
 * `apps/web/frapp/settings/event-types.tsx`. New type and a row's edit open
 * a sheet; Delete type asks first. The model is `@repo/hooks`'
 * `event-types-settings.ts`.
 */
export function EventTypesScreen({ backTo }: { backTo: string }) {
  const { query, types, canManage, full } = useEventTypesSettings();
  const { isOffline } = useConnection();
  const words = usePointWords();
  const [editing, setEditing] = useState<EventType | "new" | null>(null);
  const opens = <Symbol name="open" size="small" tint={color.textFaint} />;

  let body;
  if (query.isError) {
    body = (
      <ErrorCard
        title={WORDS.failed}
        error={query.error}
        onRetry={() => void query.refetch()}
      />
    );
  } else if (query.isPending) {
    body = null;
  } else {
    body = (
      <View style={styles.stack}>
        <Footnote>{WORDS.line(words)}</Footnote>
        {canManage ? (
          <Button
            variant="quiet"
            size="base"
            label={WORDS.newType}
            unmet={full ? WORDS.full : isOffline ? OFFLINE_WORD : null}
            onPress={() => setEditing("new")}
          />
        ) : (
          // A role that can't change them reads them as facts.
          <ReadOnlyLine why={WORDS.cantChange} />
        )}
        {types.length === 0 ? (
          <EmptyLine line={WORDS.none} />
        ) : (
          <Group>
            {types.map((type) => {
              const colour = eventTypeColorKeyOrNull(type.color_key);
              return (
                <Row
                  key={type.id}
                  size="base"
                  lead={colour ? <EventDot type={colour} /> : undefined}
                  title={type.name}
                  meta={WORDS.describe(type, words)}
                  trailing={canManage ? opens : undefined}
                  onOpen={canManage ? () => setEditing(type) : undefined}
                />
              );
            })}
          </Group>
        )}
      </View>
    );
  }

  return (
    <Screen header={<Header lead="back" backTo={backTo} title={WORDS.title} />}>
      {body}
      {editing !== null ? (
        <EventTypeForm
          key={editing === "new" ? "new" : editing.id}
          type={editing === "new" ? null : editing}
          types={types}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </Screen>
  );
}

function tell(line: string) {
  toast({ line });
}

const ATTENDANCE = [
  { value: "optional", label: WORDS.optional },
  { value: "required", label: WORDS.required },
] as const;

function EventTypeForm({
  type,
  types,
  onClose,
}: {
  type: EventType | null;
  types: readonly EventType[];
  onClose: () => void;
}) {
  const { isOffline } = useConnection();
  const words = usePointWords();
  const form = useEventTypeForm({ type, types, tell });
  const [confirming, setConfirming] = useState(false);
  const unmet = isOffline ? OFFLINE_WORD : form.unmet;
  const save = () => {
    if (unmet || form.saving) return;
    void form.save().then((done) => {
      if (done) onClose();
    });
  };
  // The form owns its sheet, so a close asks before throwing typing away,
  // as Document types' does (sweep 12-14).
  return (
    <Sheet
      open
      onClose={onClose}
      title={type ? WORDS.editType : WORDS.newType}
      changed={form.changed}
    >
      <View style={styles.form}>
        <Field label={WORDS.name}>
          <TextField
            size="base"
            autoFocus
            value={form.draft.name}
            maxLength={form.nameMax}
            onChangeText={(name) => form.set({ name })}
            returnKeyType="next"
          />
        </Field>
        <Field label={WORDS.points(words)}>
          <NumberField
            value={form.draft.points}
            onChange={(points) => form.set({ points })}
            onSubmit={save}
          />
        </Field>
        <Choice<"optional" | "required">
          label={WORDS.attendance}
          value={form.draft.required ? "required" : "optional"}
          onChange={(next) => form.set({ required: next === "required" })}
          options={ATTENDANCE}
        />
        <Button
          variant="main"
          label={type ? WORDS.save : WORDS.add}
          pending={form.saving}
          unmet={unmet}
          onPress={save}
        />
        {type ? (
          <Button
            variant="quietDanger"
            label={WORDS.delete}
            onPress={() => setConfirming(true)}
          />
        ) : null}
        {confirming && type ? (
          <Dialog
            open
            title={WORDS.deleteTitle(type.name)}
            line={WORDS.deleteLine(words)}
            onClose={() => setConfirming(false)}
            actions={
              <>
                <Button
                  variant="quiet"
                  size="base"
                  label={CONTROL_WORDS.cancel}
                  onPress={() => setConfirming(false)}
                />
                <Button
                  variant="danger"
                  size="base"
                  label={WORDS.deleteConfirm}
                  pending={form.deleting}
                  unmet={isOffline ? OFFLINE_WORD : null}
                  onPress={() =>
                    void form.remove().then((done) => {
                      setConfirming(false);
                      if (done) onClose();
                    })
                  }
                />
              </>
            }
          />
        ) : null}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space[4] },
  form: { gap: space[4], paddingHorizontal: space[4], paddingBottom: space[4] },
});
