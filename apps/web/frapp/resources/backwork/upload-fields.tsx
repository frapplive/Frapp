"use client";

import { useState, type ReactNode } from "react";
import {
  BACKWORK_UPLOAD_WORDS as W,
  type BackworkDraft,
  type BackworkDraftFields,
} from "@repo/hooks";
import {
  ASSIGNMENT_TYPES,
  DOCUMENT_VARIANTS,
  SEMESTERS,
  isUnredactedStudentCopy,
} from "@repo/validation";
import type { BulkFields } from "@/lib/backwork-bulk/fields";
import { guardIntDraft } from "@/lib/parse-guarded-int";
import {
  cellPatch,
  cellText,
  type DraftColumn,
} from "@/lib/backwork-bulk/drafts";
import { Field, TextField } from "@repo/ui/web/field";
import { Picker } from "@repo/ui/web/picker";
import { Choice } from "@repo/ui/web/segments";

/** A cleared pick: the kit's options need a value, and none is blank. */
const NONE = "\u0000none";

/** The board's words for the three copies (P3HBackworkUpload). */
const COPY_LABELS: Record<(typeof DOCUMENT_VARIANTS)[number], string> = {
  "Student Copy": "Student copy",
  "Blank Copy": "Blank",
  "Answer Key": "Answer key",
};

const choices = (values: readonly string[]) => [
  { value: NONE, label: W.none },
  ...values.map((value) => ({ value, label: value })),
];

type Key = DraftColumn;

/**
 * One field. While the AI's value is unedited its label says so ("Professor,
 * filled in by AI"), read and heard alike, until someone edits it.
 */
function Labelled({
  label,
  ai,
  children,
}: {
  label: string;
  ai: boolean;
  children: ReactNode;
}) {
  return (
    <div className="fr:flex fr:min-w-0 fr:flex-col">
      <Field label={ai ? W.aiFilled(label) : label}>{children}</Field>
    </div>
  );
}

/**
 * The details, in the board's order (P3HBackworkUpload): Department and
 * Course number side by side, Professor, then Semester and Year, Kind and
 * Number, and the copy as three answers. The title comes first, since it
 * starts as the file's name, which may name a student.
 *
 * `text` draws a text field for a key and `pick` sets a choice: the document
 * in hand keeps what is typed as it is typed, and a saved draft saves a
 * field when it loses focus (`DraftFieldsForm`).
 */
function FieldsLayout({
  text,
  value,
  pick,
  ai,
  disabled,
  studentCopyOff,
  extra,
}: {
  text: (key: Key, label: string, numeric?: boolean) => ReactNode;
  value: (key: Key) => string;
  pick: (key: Key, value: string) => void;
  ai: (key: Key) => boolean;
  disabled: boolean;
  /** An as-is upload can't be a Student copy (§ Drafts). */
  studentCopyOff: boolean;
  extra?: ReactNode;
}) {
  const picker = (key: Key, label: string, options: readonly string[]) => (
    <Labelled label={label} ai={ai(key)}>
      <Picker
        value={value(key) || NONE}
        onChange={(next) => pick(key, next === NONE ? "" : next)}
        options={choices(options)}
        disabled={disabled}
      />
    </Labelled>
  );
  const copy = value("document_variant");
  return (
    <fieldset
      disabled={disabled}
      className="fr:m-0 fr:flex fr:min-w-0 fr:flex-col fr:gap-3 fr:border-0 fr:p-0"
    >
      <Labelled label={W.titleField} ai={ai("title")}>
        {text("title", W.titleField)}
      </Labelled>
      <div className="fr:grid fr:grid-cols-2 fr:gap-3">
        <Labelled label={W.department} ai={ai("department_code")}>
          {text("department_code", W.department)}
        </Labelled>
        <Labelled label={W.courseNumber} ai={ai("course_number")}>
          {text("course_number", W.courseNumber)}
        </Labelled>
      </div>
      <Labelled label={W.professor} ai={ai("professor_name")}>
        {text("professor_name", W.professor)}
      </Labelled>
      <div className="fr:grid fr:grid-cols-2 fr:items-start fr:gap-3">
        {picker("semester", W.semester, SEMESTERS)}
        <Labelled label={W.year} ai={ai("year")}>
          {text("year", W.year, true)}
        </Labelled>
      </div>
      <div className="fr:grid fr:grid-cols-2 fr:items-start fr:gap-3">
        {picker("assignment_type", W.kind, ASSIGNMENT_TYPES)}
        <Labelled label={W.number} ai={ai("assignment_number")}>
          {text("assignment_number", W.number, true)}
        </Labelled>
      </div>
      <div className="fr:flex fr:flex-col fr:gap-1">
        <Choice
          track="upload-fields: ai filled"
          label={ai("document_variant") ? W.aiFilled(W.copy) : W.copy}
          options={DOCUMENT_VARIANTS.filter(
            (variant) => !(studentCopyOff && variant === "Student Copy"),
          ).map((variant) => ({ value: variant, label: COPY_LABELS[variant] }))}
          value={(copy || null) as (typeof DOCUMENT_VARIANTS)[number] | null}
          onChange={(next) => pick("document_variant", next)}
        />
        {ai("document_variant") ? (
          <span className="fr:text-meta fr:text-text-muted">
            {W.aiFilled(W.copy)}
          </span>
        ) : null}
      </div>
      {extra}
    </fieldset>
  );
}

/** The document in hand: what is typed is kept as it is typed. */
export function DocumentFieldsForm({
  value,
  onChange,
  disabled,
}: {
  value: BulkFields;
  onChange: (next: BulkFields) => void;
  disabled: boolean;
}) {
  const set = (key: keyof BulkFields, next: string) =>
    onChange({ ...value, [key]: next });
  return (
    <FieldsLayout
      disabled={disabled}
      studentCopyOff={false}
      value={(key) => value[key]}
      ai={() => false}
      pick={set}
      text={(key, _label, numeric) => (
        <TextField
          size="base"
          value={value[key]}
          inputMode={numeric ? "numeric" : undefined}
          onChange={(event) => {
            // A number takes today's keystroke guard: anything it can't
            // read keeps the previous text (`guardIntDraft`).
            const next = numeric
              ? guardIntDraft(event.target.value)
              : event.target.value;
            if (next !== undefined) set(key, next);
          }}
        />
      )}
      extra={
        <Field label={W.tags}>
          <TextField
            size="base"
            value={value.tags}
            placeholder={W.tagsHint}
            onChange={(event) => set("tags", event.target.value)}
          />
        </Field>
      }
    />
  );
}

/**
 * A saved draft, open beside the list: a text field saves when it loses
 * focus or on Enter (Escape puts it back), a choice when it is picked, and a
 * value the API wouldn't take, or one that didn't save, goes back (§ Drafts
 * and the Review Table). A field the AI filled carries its mark until edited.
 */
export function DraftFieldsForm({
  draft,
  disabled,
  onSave,
}: {
  draft: BackworkDraft;
  disabled: boolean;
  onSave: (fields: BackworkDraftFields) => Promise<boolean>;
}) {
  const ai = (key: Key) =>
    draft.draft_fields?.ai_filled?.includes(key) ?? false;
  return (
    <FieldsLayout
      disabled={disabled}
      studentCopyOff={isUnredactedStudentCopy(
        "Student Copy",
        draft.is_redacted,
      )}
      value={(key) => cellText(draft, key)}
      ai={ai}
      pick={(key, next) => {
        const patch = cellPatch(key, next);
        if (patch) void onSave(patch);
      }}
      text={(key, label, numeric) => (
        <DraftText
          // A value saved from elsewhere (Set for selected, the AI fill)
          // resets the field.
          key={`${draft.id}-${key}-${cellText(draft, key)}`}
          stored={cellText(draft, key)}
          numeric={numeric ?? false}
          label={ai(key) ? W.aiFilled(label) : label}
          onCommit={(raw) => {
            if (raw.trim() === cellText(draft, key)) return true;
            const patch = cellPatch(key, raw);
            if (!patch) return false;
            return onSave(patch);
          }}
        />
      )}
    />
  );
}

function DraftText({
  stored,
  numeric,
  label,
  onCommit,
}: {
  stored: string;
  numeric: boolean;
  label: string;
  /** False, now or once the save answers, when the field should go back. */
  onCommit: (raw: string) => boolean | Promise<boolean>;
}) {
  const [value, setValue] = useState(stored);
  const commit = () => {
    const outcome = onCommit(value);
    if (outcome === false) setValue(stored);
    else if (outcome !== true) {
      void outcome.then((saved) => {
        if (!saved) setValue(stored);
      });
    }
  };
  return (
    <TextField
      size="base"
      aria-label={label}
      value={value}
      inputMode={numeric ? "numeric" : undefined}
      onChange={(event) => setValue(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          commit();
        } else if (event.key === "Escape") {
          setValue(stored);
        }
      }}
    />
  );
}
