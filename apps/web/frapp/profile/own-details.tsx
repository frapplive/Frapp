"use client";

import type { ReactElement } from "react";
import {
  ownCustomFieldOptions,
  type OwnCustomField,
} from "@repo/hooks/own-custom-fields";
import { OWN_PROFILE_WORDS as WORDS } from "@repo/hooks/own-profile";
import {
  useNicknameForm,
  useOwnDetailForm,
  useOwnDetails,
} from "@repo/hooks/use-own-details";
import type { useOwnNicknameRow } from "@repo/hooks/use-nickname";
import { formatCustomFieldValue } from "@repo/formatting";
import type { ActionFailure } from "@repo/ui/web/failure-toast";
import { TypeRow, type TypeRowProps } from "@repo/ui/web/form-row";
import { Group } from "@repo/ui/web/group";
import { Picker } from "@repo/ui/web/picker";
import { Switch } from "@repo/ui/web/switch";
import { clearFailure, errorToast, toast } from "@repo/ui/web/toast";
import { FactRow, type FactRowProps } from "@repo/ui/web/fact";
import { useUnsavedGuard } from "@repo/ui/web/unsaved-guard";
import { EditFrame, type ProfileLevel } from "./edit-frame";

const TOASTS = { toast, errorToast, clearFailure };

/** Your nickname's row, where a field's has its id. */
const NICKNAME = "nickname";

/** A pick can't hold an empty value, so "Not set" is this one. */
const NOT_SET = "__not_set__";

/**
 * Your chapter's own fields (#7898 row 3): T-shirt size, allergies, an
 * emergency contact. They sit in your Profile's one card under your facts,
 * with no heading of their own (Paul, 2026-12-14: one card, not twelve
 * surfaces), each changed where it stands and saved on its own, as Slack's
 * profile fields are: a pick saves on the pick, yes or no is a switch in its
 * row, and a typed one opens the form the facts above it open, on itself. One with no value
 * reads Add, since this card is its only editor. A field fewer than the
 * whole chapter sees carries a struck-through eye whose word says who does.
 * What a change sends is `useOwnDetails`', the phone's too.
 *
 * `rows` are the card's rows and `form` what one of them opened, which the
 * page shows in its own place. A row opens its form at the address that names
 * it (`open`), and `at` is the one it is at. Nothing draws for a chapter with no fields, or before you
 * can read the directory (`members:view`, the route's gate).
 */
export function useOwnDetailRows({
  at,
  open,
  level,
}: {
  at: string | null;
  open: (row: string) => void;
  level: ProfileLevel;
}): {
  rows: ReactElement[];
  form: ReactElement | null;
  /** The rows are still being read. */
  coming: boolean;
} {
  const details = useOwnDetails(TOASTS);
  const { nickname, coming } = details;
  const typed = details.fields.find(
    ({ field }) => field.field_id === at && !savesInItsRow(field),
  )?.field;
  const rows = details.fields.map(({ field, mark }) =>
    savesInItsRow(field) ? (
      <InlineFact
        key={field.field_id}
        field={field}
        mark={mark}
        disabled={details.saving}
        onSave={(value) => details.saveNow(field, value)}
      />
    ) : (
      <FactRow
        key={field.field_id}
        label={field.label}
        value={formatCustomFieldValue(field.type, field.value)}
        mark={mark}
        track="Profile fact"
        onPress={() => open(field.field_id)}
      />
    ),
  );
  if (nickname) {
    // Your nickname in this chapter (#8231) leads.
    rows.unshift(
      <FactRow
        key="nickname"
        label={nickname.label}
        value={nickname.value}
        track="Profile fact"
        onPress={() => open(NICKNAME)}
      />,
    );
  }
  return {
    rows,
    coming,
    form:
      nickname && at === NICKNAME ? (
        <NicknameForm row={nickname} level={level} />
      ) : typed ? (
        <TypedForm key={typed.field_id} field={typed} level={level} />
      ) : null,
  };
}

/** A pick and a yes-or-no have no form. */
const savesInItsRow = ({ type }: OwnCustomField) =>
  type === "select" || type === "boolean";

/** Your nickname's form. Blank clears it. */
function NicknameForm({
  row,
  level,
}: {
  row: ReturnType<typeof useOwnNicknameRow>;
  level: ProfileLevel;
}) {
  const form = useNicknameForm({
    row,
    onClose: level.done,
    toast,
    errorToast,
    keeps: true,
  });
  return (
    <DetailForm
      {...form}
      title={row.label}
      track="own-details: save nickname"
      back={level.back}
    />
  );
}

/** A typed field's form. */
function TypedForm({
  field,
  level,
}: {
  field: OwnCustomField;
  level: ProfileLevel;
}) {
  const form = useOwnDetailForm({
    field,
    onClose: level.done,
    toast,
    errorToast,
    keeps: true,
  });
  return (
    <DetailForm
      {...form}
      title={field.label}
      track="own-details: save"
      kind={KINDS[field.type]}
      onBlur={form.tidy}
      back={level.back}
    />
  );
}

const KINDS: Partial<Record<OwnCustomField["type"], TypeRowProps["kind"]>> = {
  phone: "phone",
  number: "number",
  decimal: "decimal",
};

/** One row to type in, in the frame Edit profile has, saved on its own. */
function DetailForm({
  title,
  value,
  setValue,
  maxLength,
  kind,
  onBlur,
  error,
  changed,
  restored,
  startOver,
  pending,
  failure,
  track,
  save,
  back,
}: {
  title: string;
  value: string;
  setValue: (value: string) => void;
  maxLength?: number;
  kind?: TypeRowProps["kind"];
  onBlur?: () => void;
  error: string | null;
  /** Its X would lose what was typed. */
  changed: boolean;
  restored: boolean;
  startOver: () => void;
  pending: boolean;
  failure: ActionFailure | null;
  track: string;
  save: () => void;
  back: ProfileLevel["back"];
}) {
  const guard = useUnsavedGuard({ changed });
  return (
    <EditFrame
      title={title}
      track={track}
      saving={pending}
      back={back}
      guard={guard}
      restored={restored}
      onDiscard={startOver}
      failure={failure}
      onSave={save}
    >
      <Group>
        <TypeRow
          title={title}
          value={value}
          placeholder={WORDS.add}
          maxLength={maxLength}
          kind={kind}
          error={error}
          autoFocus
          onChange={setValue}
          onBlur={onBlur}
        />
      </Group>
    </EditFrame>
  );
}

/** A pick or a yes-or-no, changed in its own row and saved at once. */
function InlineFact({
  field,
  mark,
  disabled,
  onSave,
}: {
  field: OwnCustomField;
  mark?: FactRowProps["mark"];
  disabled: boolean;
  onSave: (value: string) => void;
}) {
  const control =
    field.type === "boolean" ? (
      <Switch
        track="own-details: field label"
        label={field.label}
        checked={field.value === "true"}
        disabled={disabled}
        onCheckedChange={(on) => onSave(on ? "true" : "false")}
      />
    ) : (
      <Picker
        label={field.label}
        value={field.value ?? null}
        placeholder={WORDS.add}
        disabled={disabled}
        options={ownCustomFieldOptions(field).map(({ value, label }) => ({
          value: value || NOT_SET,
          label,
        }))}
        onChange={(next) => onSave(next === NOT_SET ? "" : next)}
        align="end"
      />
    );
  return <FactRow label={field.label} mark={mark} control={control} />;
}
