"use client";

import { useState, type ReactElement, type ReactNode } from "react";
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
import { formatCustomFieldValue } from "@repo/formatting";
import {
  NICKNAME_MAX_LENGTH,
  customFieldTextMaxLength,
  OWN_CUSTOM_FIELDS_COPY as COPY,
  ownCustomFieldRule,
  PHONE_MAX_LENGTH,
} from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { Dialog } from "@repo/ui/web/dialog";
import { useFailureToast } from "@repo/ui/web/failure-toast";
import { Field, TextField } from "@repo/ui/web/field";
import { Picker } from "@repo/ui/web/picker";
import { Switch } from "@repo/ui/web/switch";
import { clearFailure, errorToast, toast } from "@repo/ui/web/toast";
import { FactRow, type FactRowProps } from "@repo/ui/web/fact";

const TOASTS = { toast, errorToast, clearFailure };

/** A pick can't hold an empty value, so "Not set" is this one. */
const NOT_SET = "__not_set__";

/**
 * Your chapter's own fields (#7898 row 3): T-shirt size, allergies, an
 * emergency contact. They sit in your Profile's one card under your facts,
 * with no heading of their own (Paul, 2026-12-14: one card, not twelve
 * surfaces), each changed where it stands and saved on its own, as Slack's
 * profile fields are: a pick saves on the pick, yes or no is a switch in its
 * row, and a typed one opens a short dialog with Save. One with no value
 * reads Add, since this card is its only editor. A field fewer than the
 * whole chapter sees carries a struck-through eye whose word says who does.
 * What a change sends is `useOwnDetails`', the phone's too.
 *
 * `rows` are the card's rows and `editors` the typed field's dialog, drawn
 * by the page. Nothing draws for a chapter with no fields, or before you
 * can read the directory (`members:view`, the route's gate).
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
    field.type === "select" || field.type === "boolean" ? (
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
        onPress={() => details.edit(field)}
      />
    ),
  );
  const editors =
    rows.length > 0 ? (
      <Dialog
        track="own-details: typed label"
        open={editing !== null}
        onOpenChange={(open) => (open ? undefined : details.stopEditing())}
        title={editing?.label ?? WORDS.moreDetails}
      >
        {editing ? (
          <TypedForm
            key={editing.field_id}
            field={editing}
            onClose={details.stopEditing}
          />
        ) : null}
      </Dialog>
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
        track="Profile fact"
        onPress={() => setNaming(true)}
      />,
      ...rows,
    ],
    editors: (
      <>
        {editors}
        <Dialog
          track="own-details: nickname label"
          open={naming}
          onOpenChange={setNaming}
          title={nickname.label}
        >
          {naming ? (
            <NicknameForm row={nickname} onClose={() => setNaming(false)} />
          ) : null}
        </Dialog>
      </>
    ),
  };
}

/** Your nickname's short dialog: its box, then Cancel and Save. Blank clears it. */
function NicknameForm({
  row,
  onClose,
}: {
  row: ReturnType<typeof useOwnNicknameRow>;
  onClose: () => void;
}) {
  const form = useNicknameForm({ row, onClose, toast, errorToast });
  return (
    <DetailForm pending={form.pending} onSave={form.save} onCancel={onClose}>
      <Field label={row.label} error={form.error}>
        <TextField
          value={form.value}
          disabled={form.pending}
          autoFocus
          maxLength={NICKNAME_MAX_LENGTH + 8}
          onChange={(event) => form.setValue(event.target.value)}
        />
      </Field>
    </DetailForm>
  );
}

/** A short dialog's one box, then Cancel and Save. */
function DetailForm({
  pending,
  onSave,
  onCancel,
  children,
}: {
  pending: boolean;
  onSave: () => void;
  onCancel: () => void;
  children: ReactNode;
}) {
  return (
    <form
      noValidate
      className="fr:flex fr:flex-col fr:gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        onSave();
      }}
    >
      {children}
      <div className="fr:flex fr:flex-wrap fr:justify-end fr:gap-2">
        <Button label={WORDS.cancel} size="small" onClick={onCancel} />
        <Button
          label={WORDS.save}
          size="small"
          variant="main"
          type="submit"
          pending={pending}
        />
      </div>
    </form>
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
        options={[
          ...(ownCustomFieldOffersNotSet(field) && field.value !== null
            ? [{ value: NOT_SET, label: COPY.notSet }]
            : []),
          ...(field.choices ?? []).map((choice) => ({
            value: choice,
            label: choice,
          })),
        ]}
        onChange={(next) => onSave(next === NOT_SET ? "" : next)}
        align="end"
      />
    );
  return <FactRow label={field.label} mark={mark} control={control} />;
}

/** A typed field's short dialog: its box, then Cancel and Save. */
function TypedForm({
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
    <DetailForm pending={form.pending} onSave={form.save} onCancel={onClose}>
      <Field label={field.label} error={form.error}>
        <TextField
          value={form.value}
          disabled={form.pending}
          autoFocus
          type={field.type === "phone" ? "tel" : "text"}
          inputMode={
            field.type === "phone"
              ? "tel"
              : field.type === "number"
                ? "numeric"
                : field.type === "decimal"
                  ? "decimal"
                  : undefined
          }
          maxLength={
            field.type === "phone"
              ? PHONE_MAX_LENGTH
              : customFieldTextMaxLength(ownCustomFieldRule(field))
          }
          onChange={(event) => form.setValue(event.target.value)}
          onBlur={form.tidy}
        />
      </Field>
    </DetailForm>
  );
}
