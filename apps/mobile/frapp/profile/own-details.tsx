import { type ReactElement, type ReactNode, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { formatCustomFieldValue } from "@repo/formatting";
import {
  ownCustomFieldOffersNotSet,
  type OwnCustomField,
} from "@repo/hooks/own-custom-fields";
import { OWN_PROFILE_WORDS as WORDS } from "@repo/hooks/own-profile";
import {
  useNicknameForm,
  useOwnDetailForm,
  useOwnDetails,
} from "@repo/hooks/use-own-details";
import type { useOwnNicknameRow } from "@repo/hooks/use-nickname";
import {
  NICKNAME_MAX_LENGTH,
  customFieldTextMaxLength,
  OWN_CUSTOM_FIELDS_COPY,
  ownCustomFieldRule,
  PHONE_MAX_LENGTH,
} from "@repo/validation";
import { color, size, space, text } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { Dialog } from "@repo/ui/phone/dialog";
import { Field, TextField } from "@repo/ui/phone/field";
import { PickerList } from "@repo/ui/phone/picker";
import { Sheet } from "@repo/ui/phone/sheet";
import { Switch } from "@repo/ui/phone/switch";
import { clearFailure, errorToast, toast } from "@repo/ui/phone/toast";
import { useFailureToast } from "@repo/ui/phone/failure-toast";
import { FactRow } from "@repo/ui/phone/fact";
import { AboutMark } from "@repo/ui/phone/word-mark";

const TOASTS = { toast, errorToast, clearFailure };

/**
 * Your chapter's own fields (#7898 row 3: T-shirt size, allergies, an
 * emergency contact) as rows of your Profile's one card, after your other
 * facts (Paul, 2026-12-14: one card, not a second "More details" one). Each
 * opens its editor on a press, and one with nothing set reads Add, because
 * this card is the only place they're filled in. A pick opens its choices
 * and saves on the pick; yes or no is a switch in its row, saved on the
 * flip; anything typed opens a short dialog with its keyboard, checked on
 * Save. A field fewer than the whole chapter sees carries a struck-through
 * eye whose word says who does. What a change sends is `useOwnDetails`',
 * web's too.
 *
 * `rows` go inside the card; `editors` (the pick sheet and the typing
 * dialog) render anywhere on the screen.
 */
export function useOwnDetailRows(): {
  rows: ReactElement[];
  editors: ReactNode;
  /** The rows are still being read. */
  coming: boolean;
} {
  const details = useOwnDetails(TOASTS);
  const { editing, nickname, coming } = details;
  const [naming, setNaming] = useState(false);
  const rows = details.fields.map(({ field, mark }) =>
    field.type === "boolean" ? (
      <View key={field.field_id} style={styles.switchRow}>
        <Text style={styles.label} numberOfLines={2}>
          {field.label}
        </Text>
        {mark ? <AboutMark word={mark.word} mark={mark.symbol} /> : null}
        <Switch
          track="own-details: field label"
          label={field.label}
          checked={field.value === "true"}
          disabled={details.saving}
          onCheckedChange={(on) =>
            details.saveNow(field, on ? "true" : "false")
          }
        />
      </View>
    ) : (
      <FactRow
        key={field.field_id}
        label={field.label}
        value={formatCustomFieldValue(field.type, field.value) ?? null}
        mark={mark}
        track="Chapter field"
        onPress={() => details.edit(field)}
      />
    ),
  );
  const editors =
    rows.length > 0 ? (
      <>
        <PickSheet
          field={editing?.type === "select" ? editing : null}
          onClose={details.stopEditing}
          onPick={(value) => {
            details.stopEditing();
            if (editing) details.saveNow(editing, value);
          }}
        />
        {editing && editing.type !== "select" ? (
          <TypeDialog
            key={editing.field_id}
            field={editing}
            onClose={details.stopEditing}
          />
        ) : null}
      </>
    ) : null;
  if (!nickname) return { rows, editors, coming };
  return {
    coming,
    rows: [
      // Your nickname in this chapter (#8231) leads.
      <FactRow
        key="nickname"
        label={nickname.label}
        value={nickname.value}
        track="Nickname"
        onPress={() => setNaming(true)}
      />,
      ...rows,
    ],
    editors: (
      <>
        {editors}
        {naming ? (
          <NicknameDialog row={nickname} onClose={() => setNaming(false)} />
        ) : null}
      </>
    ),
  };
}

/** Your nickname's dialog: its box, then Cancel and Save. Blank clears it. */
function NicknameDialog({
  row,
  onClose,
}: {
  row: ReturnType<typeof useOwnNicknameRow>;
  onClose: () => void;
}) {
  const form = useNicknameForm({ row, onClose, toast, errorToast });
  return (
    <Dialog
      track="own-details: row label"
      open
      onClose={onClose}
      title={row.label}
      actions={
        <>
          <Button variant="quiet" label={WORDS.cancel} onPress={onClose} />
          <Button
            variant="main"
            label={WORDS.save}
            pending={form.pending}
            onPress={form.save}
          />
        </>
      }
    >
      <Field label={row.label} error={form.error}>
        <TextField
          autoFocus
          value={form.value}
          maxLength={NICKNAME_MAX_LENGTH + 8}
          onChangeText={form.setValue}
          onSubmitEditing={form.save}
        />
      </Field>
    </Dialog>
  );
}

/** A select field's choices, "Not set" first where it may go back to empty. */
function PickSheet({
  field,
  onClose,
  onPick,
}: {
  field: OwnCustomField | null;
  onClose: () => void;
  onPick: (value: string) => void;
}) {
  const options = field
    ? [
        ...(ownCustomFieldOffersNotSet(field)
          ? [{ value: "", label: OWN_CUSTOM_FIELDS_COPY.notSet }]
          : []),
        ...(field.choices ?? []).map((choice) => ({
          value: choice,
          label: choice,
        })),
      ]
    : [];
  return (
    <Sheet
      track="own-details: field label"
      scrolls={false}
      edge="flush"
      open={field !== null}
      onClose={onClose}
      title={field?.label}
    >
      <PickerList
        value={field ? (field.value ?? "") : null}
        options={options}
        onPick={onPick}
      />
    </Sheet>
  );
}

/** The keyboard a typed field opens with. */
function keyboardOf(
  type: OwnCustomField["type"],
): "default" | "number-pad" | "decimal-pad" | "phone-pad" {
  if (type === "number") return "number-pad";
  if (type === "decimal") return "decimal-pad";
  if (type === "phone") return "phone-pad";
  return "default";
}

/**
 * One typed field (text, a number, a decimal, a phone) in a short dialog,
 * starting from what is saved, checked on Save, never per key; a refused
 * value stays typed with the reason under it.
 */
function TypeDialog({
  field,
  onClose,
}: {
  field: OwnCustomField;
  onClose: () => void;
}) {
  const form = useOwnDetailForm({ field, onClose, toast, errorToast });
  useFailureToast(form.failure, {
    track: "own-details: not saved",
    retry: form.save,
  });
  return (
    <Dialog
      track="own-details: field label"
      open
      onClose={onClose}
      title={field.label}
      actions={
        <>
          <Button variant="quiet" label={WORDS.cancel} onPress={onClose} />
          <Button
            variant="main"
            label={WORDS.save}
            pending={form.pending}
            onPress={form.save}
          />
        </>
      }
    >
      <Field label={field.label} error={form.error}>
        <TextField
          autoFocus
          value={form.value}
          placeholder={OWN_CUSTOM_FIELDS_COPY.notSet}
          keyboardType={keyboardOf(field.type)}
          maxLength={
            field.type === "phone"
              ? PHONE_MAX_LENGTH
              : customFieldTextMaxLength(ownCustomFieldRule(field))
          }
          onChangeText={form.setValue}
          onBlur={form.tidy}
          onSubmitEditing={form.save}
        />
      </Field>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    minHeight: size.row,
    paddingHorizontal: size.controlInset,
  },
  label: { ...text("label"), flex: 1, color: color.text },
});
