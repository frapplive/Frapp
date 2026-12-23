"use client";

import { useState, type ReactElement, type ReactNode } from "react";
import {
  ownCustomFieldDraft,
  ownCustomFieldFormChanges,
  ownCustomFieldOffersNotSet,
  ownCustomFieldTidied,
  useOwnCustomFields,
  useUpdateOwnCustomFields,
  type OwnCustomField,
} from "@repo/hooks/own-custom-fields";
import { canTryAgain, failureLine } from "@repo/hooks/error-copy";
import { onFirstTry } from "@repo/hooks/first-try";
import { OWN_PROFILE_WORDS as WORDS } from "@repo/hooks/own-profile";
import { usePermissionList } from "@repo/hooks/use-user";
import { useOwnNicknameRow } from "@repo/hooks/use-nickname";
import { formatCustomFieldValue } from "@repo/formatting";
import {
  can,
  CUSTOM_FIELD_AUDIENCE_LINE,
  NICKNAME_COPY,
  NICKNAME_MAX_LENGTH,
  customFieldTextMaxLength,
  OWN_CUSTOM_FIELDS_COPY as COPY,
  ownCustomFieldRule,
  PHONE_MAX_LENGTH,
} from "@repo/validation";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { Dialog } from "../ui/dialog";
import {
  actionFailure,
  type ActionFailure,
  useFailureToast,
} from "../ui/failure-toast";
import { Field, TextField } from "../ui/field";
import { FOCUS_CLASS } from "../ui/focus";
import { AboutMark } from "../ui/about-mark";
import { Picker } from "../ui/picker";
import { Switch } from "../ui/switch";
import { clearFailure, errorToast, toast } from "../ui/toast";

/** The name its error toast goes by: a new save takes the last one down. */
const SAVE_FAILED = "own-details: save failed";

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
 * Only what changed is sent (`ownCustomFieldFormChanges`), checked on save,
 * not per key.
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
  const enabled = can("members:view", usePermissionList());
  const query = useOwnCustomFields({ enabled });
  const update = useUpdateOwnCustomFields();
  const fields = enabled ? (query.data ?? []) : [];
  const [editing, setEditing] = useState<string | null>(null);
  const saveOne = (field: OwnCustomField, value: string) => {
    const { values, problems } = ownCustomFieldFormChanges([field], {
      [field.field_id]: value,
    });
    const problem = problems[field.field_id];
    if (problem) {
      errorToast({
        line: `${COPY.saveFailed}. ${problem}`,
        track: SAVE_FAILED,
      });
      return;
    }
    if (values.length === 0) return;
    clearFailure(SAVE_FAILED);
    update.mutateAsync(values).then(
      () => toast({ line: COPY.saved }),
      (error: unknown) =>
        errorToast({
          line: failureLine(error, COPY.saveFailed),
          track: SAVE_FAILED,
          retry: canTryAgain(error) ? () => saveOne(field, value) : undefined,
        }),
    );
  };
  const typed = fields.find((field) => field.field_id === editing) ?? null;
  const rows = fields.map((field) => {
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
  });
  const editors =
    fields.length > 0 ? (
      <Dialog
        track="own-details: typed label"
        open={typed !== null}
        onOpenChange={(open) => (open ? undefined : setEditing(null))}
        title={typed?.label ?? WORDS.moreDetails}
      >
        {typed ? (
          <TypedForm field={typed} onClose={() => setEditing(null)} />
        ) : null}
      </Dialog>
    ) : null;
  // Your nickname in this chapter (#8231) leads, while the chapter shows them.
  const nickname = useOwnNicknameRow();
  const [naming, setNaming] = useState(false);
  const coming = onFirstTry(query) || nickname.coming;
  if (!nickname.shown) return { rows, editors, coming };
  return {
    coming,
    rows: [
      <EditableFact
        key="nickname"
        label={nickname.label}
        value={nickname.value}
        onEdit={() => setNaming(true)}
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
  const [value, setValue] = useState(row.value ?? "");
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      noValidate
      className="fr:flex fr:flex-col fr:gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void row.save(value).then(({ problem: refused, saved }) => {
          if (refused) {
            setProblem(refused);
            return;
          }
          if (saved) toast({ line: NICKNAME_COPY.saved });
          onClose();
        });
      }}
    >
      <Field label={row.label} error={problem}>
        <TextField
          value={value}
          disabled={row.pending}
          autoFocus
          maxLength={NICKNAME_MAX_LENGTH + 8}
          onChange={(event) => {
            setProblem(null);
            setValue(event.target.value);
          }}
        />
      </Field>
      <div className="fr:flex fr:flex-wrap fr:justify-end fr:gap-2">
        <Button size="small" onClick={onClose}>
          {WORDS.cancel}
        </Button>
        <Button size="small" variant="main" type="submit" pending={row.pending}>
          {WORDS.save}
        </Button>
      </div>
    </form>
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
  return (
    <div
      role="listitem"
      className="fr:flex fr:min-h-row fr:min-w-0 fr:items-center fr:gap-1 fr:pr-2"
    >
      <span className="fr:min-w-0 fr:flex-1 fr:truncate fr:px-control-inset fr:py-2 fr:text-meta fr:text-text-muted">
        {field.label}
      </span>
      {note ? <AboutMark word={note} mark="hidden" /> : null}
      {control}
    </div>
  );
}

/**
 * One fact you can change: a row that fills on hover and opens its editor,
 * with no pencil (Paul, 2026-12-14: the page is yours, so every fact on it
 * is). A missing value reads Add, muted, inside the same row: only your
 * chapter's fields show one, since your own facts are left out until given.
 * `note` is who sees it, as a symbol beside the value.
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
        "fr:flex fr:min-h-row fr:min-w-0 fr:items-center fr:gap-1 fr:rounded-tile fr:pr-2 fr:transition-colors fr:hover:bg-fill-hover",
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
      {note ? <AboutMark word={note} mark="hidden" /> : null}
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
  const [failure, setFailure] = useState<ActionFailure | null>(null);
  const submit = () => {
    setFailure(null);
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
        setFailure(actionFailure(error, failureLine(error, COPY.saveFailed))),
    );
  };
  useFailureToast(failure, { track: "own-details: not saved", retry: submit });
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
