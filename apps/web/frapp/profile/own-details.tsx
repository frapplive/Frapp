"use client";

import { useState } from "react";
import { Pencil } from "lucide-react";
import {
  ownCustomFieldDraft,
  ownCustomFieldFormChanges,
  ownCustomFieldOffersNotSet,
  ownCustomFieldTidied,
  useOwnCustomFields,
  useUpdateOwnCustomFields,
  type OwnCustomField,
} from "@repo/hooks/own-custom-fields";
import { errorCopy } from "@repo/hooks/error-copy";
import { OWN_PROFILE_WORDS as WORDS } from "@repo/hooks/own-profile";
import { usePermissionList } from "@repo/hooks/use-user";
import { formatCustomFieldValue } from "@repo/formatting";
import {
  can,
  CUSTOM_FIELD_AUDIENCE_LINE,
  customFieldTextMaxLength,
  OWN_CUSTOM_FIELDS_COPY as COPY,
  ownCustomFieldRule,
  PHONE_MAX_LENGTH,
} from "@repo/validation";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { Dialog } from "../ui/dialog";
import { Field, TextField } from "../ui/field";
import { FOCUS_CLASS } from "../ui/focus";
import { LockMark } from "../ui/lock-mark";
import { Picker } from "../ui/picker";
import { Group } from "../ui/row";
import { Switch } from "../ui/switch";
import { toast } from "../ui/toast";

/** A pick can't hold an empty value, so "Not set" is this one. */
const NOT_SET = "__not_set__";

/**
 * Your own More details on About (#7898 row 3): the fields your chapter
 * keeps on a member (T-shirt size, allergies, an emergency contact), each
 * changed where it stands and saved on its own, as Slack's profile fields
 * are: a pick saves on the pick, yes or no is a switch in its row, and a
 * typed one opens a short dialog with Save. One with no value reads Add. A
 * field fewer than the whole chapter sees carries a struck-through eye whose
 * word says who does. Only what changed is sent
 * (`ownCustomFieldFormChanges`), checked on save, not per key.
 *
 * Nothing draws for a chapter with no fields, or before you can read the
 * directory (`members:view`, the route's gate).
 */
export function OwnDetails() {
  const enabled = can("members:view", usePermissionList());
  const query = useOwnCustomFields({ enabled });
  const update = useUpdateOwnCustomFields();
  const fields = query.data ?? [];
  const [editing, setEditing] = useState<string | null>(null);
  if (!enabled || fields.length === 0) return null;
  const saveOne = (field: OwnCustomField, value: string) => {
    const { values, problems } = ownCustomFieldFormChanges([field], {
      [field.field_id]: value,
    });
    const problem = problems[field.field_id];
    if (problem) {
      toast({ line: `${COPY.saveFailed}. ${problem}` });
      return;
    }
    if (values.length === 0) return;
    update.mutateAsync(values).then(
      () => toast({ line: COPY.saved }),
      (error: unknown) =>
        toast({ line: `${COPY.saveFailed}. ${errorCopy(error)}` }),
    );
  };
  const typed = fields.find((field) => field.field_id === editing) ?? null;
  return (
    <section
      className="fr:flex fr:flex-col fr:gap-2"
      aria-label={WORDS.moreDetails}
    >
      <h3 className="fr:m-0 fr:text-label fr:font-regular fr:text-text-muted">
        {WORDS.moreDetails}
      </h3>
      <Group aria-label={WORDS.moreDetails} className="fr:grid fr:grid-cols-2">
        {fields.map((field) => {
          const note =
            field.visibility === "chapter"
              ? undefined
              : CUSTOM_FIELD_AUDIENCE_LINE[field.visibility];
          if (field.type === "select" || field.type === "boolean") {
            return (
              <InlineFact
                key={field.field_id}
                field={field}
                note={note}
                disabled={update.isPending}
                onSave={(value) => saveOne(field, value)}
              />
            );
          }
          return (
            <EditableFact
              key={field.field_id}
              label={field.label}
              value={formatCustomFieldValue(field.type, field.value)}
              note={note}
              onEdit={() => setEditing(field.field_id)}
            />
          );
        })}
      </Group>
      <Dialog
        open={typed !== null}
        onOpenChange={(open) => (open ? undefined : setEditing(null))}
        title={typed?.label ?? WORDS.moreDetails}
      >
        {typed ? (
          <TypedForm field={typed} onClose={() => setEditing(null)} />
        ) : null}
      </Dialog>
    </section>
  );
}

/** A pick or a yes-or-no, changed in its own row and saved at once. */
function InlineFact({
  field,
  note,
  disabled,
  onSave,
}: {
  field: OwnCustomField;
  note?: string;
  disabled: boolean;
  onSave: (value: string) => void;
}) {
  const control =
    field.type === "boolean" ? (
      <Switch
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
  return (
    <div
      role="listitem"
      className="fr:flex fr:min-h-row fr:min-w-0 fr:items-center fr:gap-1 fr:pr-2"
    >
      <span className="fr:min-w-0 fr:flex-1 fr:truncate fr:px-control-inset fr:py-2 fr:text-meta fr:text-text-muted">
        {field.label}
      </span>
      {note ? <LockMark word={note} symbol="hidden" /> : null}
      {control}
    </div>
  );
}

/**
 * One fact you can change: a row that looks pressable (a fill on hover, a
 * pencil at its end) and opens its editor. A missing value reads Add, muted,
 * inside the same row. `note` is who sees it, as a symbol beside the value.
 */
export function EditableFact({
  label,
  value,
  note,
  onEdit,
  wide = false,
}: {
  label: string;
  value: string | null;
  note?: string;
  onEdit: () => void;
  /** Takes both columns: an email. */
  wide?: boolean;
}) {
  return (
    <div
      role="listitem"
      className={cn(
        "fr:group fr:flex fr:min-h-row fr:min-w-0 fr:items-center fr:gap-1 fr:rounded-tile fr:pr-2 fr:transition-colors fr:hover:bg-fill-hover",
        wide && "fr:col-span-2",
      )}
    >
      <button
        type="button"
        onClick={onEdit}
        aria-label={`${label}: ${value ?? WORDS.add}`}
        className={cn(
          "fr:flex fr:min-w-0 fr:flex-1 fr:cursor-pointer fr:flex-col fr:justify-center fr:rounded-tile fr:border-0 fr:bg-transparent fr:px-control-inset fr:py-2 fr:text-left fr:font-sans",
          FOCUS_CLASS,
        )}
      >
        <span className="fr:text-meta fr:text-text-muted">{label}</span>
        {value === null ? (
          <span className="fr:text-body fr:text-text-faint">{WORDS.add}</span>
        ) : (
          <span className="fr:truncate fr:text-body fr:text-text">{value}</span>
        )}
      </button>
      {note ? <LockMark word={note} symbol="hidden" /> : null}
      <Pencil
        aria-hidden="true"
        className="fr:size-icon-small fr:shrink-0 fr:text-text-faint fr:opacity-hidden fr:transition-opacity fr:duration-micro fr:group-hover:opacity-shown fr:group-focus-within:opacity-shown fr:pointer-coarse:opacity-shown"
      />
    </div>
  );
}

/** A typed field's short dialog: its box, then Cancel and Save. */
function TypedForm({
  field,
  onClose,
}: {
  field: OwnCustomField;
  onClose: () => void;
}) {
  const update = useUpdateOwnCustomFields();
  // Starts from what is saved each time it opens.
  const [value, setValue] = useState(
    () => ownCustomFieldDraft([field])[field.field_id] ?? "",
  );
  const [problem, setProblem] = useState<string | null>(null);
  const submit = () => {
    const { values, problems } = ownCustomFieldFormChanges([field], {
      [field.field_id]: value,
    });
    const refused = problems[field.field_id];
    if (refused) {
      setProblem(refused);
      return;
    }
    if (values.length === 0) {
      onClose();
      return;
    }
    update.mutateAsync(values).then(
      () => {
        toast({ line: COPY.saved });
        onClose();
      },
      (error: unknown) =>
        toast({ line: `${COPY.saveFailed}. ${errorCopy(error)}` }),
    );
  };
  return (
    <form
      noValidate
      className="fr:flex fr:flex-col fr:gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <Field label={field.label} error={problem}>
        <TextField
          value={value}
          disabled={update.isPending}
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
          onChange={(event) => {
            setProblem(null);
            setValue(event.target.value);
          }}
          onBlur={
            field.type === "phone"
              ? () => value && setValue(ownCustomFieldTidied(field, value))
              : undefined
          }
        />
      </Field>
      <div className="fr:flex fr:flex-wrap fr:justify-end fr:gap-2">
        <Button size="small" onClick={onClose}>
          {WORDS.cancel}
        </Button>
        <Button
          size="small"
          variant="main"
          type="submit"
          pending={update.isPending}
        >
          {WORDS.save}
        </Button>
      </div>
    </form>
  );
}
