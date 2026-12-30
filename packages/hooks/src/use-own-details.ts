import { useState } from "react";
import {
  can,
  CUSTOM_FIELD_AUDIENCE_LINE,
  NICKNAME_COPY,
  NICKNAME_MAX_LENGTH,
  OWN_CUSTOM_FIELDS_COPY as COPY,
} from "@repo/validation";
import { canTryAgain, errorCopy, failureLine } from "./error-copy";
import { onFirstTry } from "./first-try";
import {
  ownCustomFieldFormChanges,
  ownCustomFieldMaxLength,
  ownCustomFieldShownValue,
  ownCustomFieldTidied,
  useOwnCustomFields,
  useUpdateOwnCustomFields,
  type OwnCustomField,
} from "./own-custom-fields";
import { useFieldFailure, type SaysToasts } from "./use-failure-line";
import { useOwnNicknameRow } from "./use-nickname";
import { useOneSend } from "./use-one-send";
import { usePermissionList } from "./use-user";

/**
 * Your chapter's own fields and your nickname in it, on your Profile (web's
 * and the phone's `own-details.tsx`): what each row shows, who else sees it,
 * and what a change sends. Each app draws the rows, the picks and the dialogs.
 */

/** The name a failed save's toast goes by: a new save takes the last one down. */
const SAVE_FAILED = "own-details: save failed";

/** The API writes its refusals of these for the member (`checkCustomFieldValue`). */
const REFUSALS = { serverWritesForMembers: true } as const;

type Toasts = Pick<SaysToasts, "toast" | "errorToast">;

/** The one field's change, or why it can't be sent as it is. */
function changeOf(field: OwnCustomField, value: string) {
  const { values, problems } = ownCustomFieldFormChanges([field], {
    [field.field_id]: value,
  });
  return { values, problem: problems[field.field_id] ?? null };
}

/** Who sees a field, where that is fewer than the whole chapter. */
function markOf(field: OwnCustomField) {
  return field.visibility === "chapter"
    ? undefined
    : ({
        symbol: "hidden",
        word: CUSTOM_FIELD_AUDIENCE_LINE[field.visibility],
      } as const);
}

/**
 * The rows. No fields for a chapter with none, or for a member who can't read
 * the directory (`members:view`, the route's gate). `nickname` is `null` while
 * the chapter shows no nicknames (#8231).
 */
export function useOwnDetails({
  toast,
  errorToast,
  clearFailure,
}: Toasts & { clearFailure: (track: string) => void }) {
  const enabled = can("members:view", usePermissionList());
  const read = useOwnCustomFields({ enabled });
  const update = useUpdateOwnCustomFields();
  const nickname = useOwnNicknameRow();
  const [editing, setEditing] = useState<string | null>(null);
  const fields = enabled ? (read.data ?? []) : [];

  /** Saves a pick or a switch where it stands; `""` takes the value away. */
  const saveNow = (field: OwnCustomField, value: string) => {
    const { values, problem } = changeOf(field, value);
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
          line: failureLine(error, COPY.saveFailed, REFUSALS),
          track: SAVE_FAILED,
          retry: canTryAgain(error) ? () => saveNow(field, value) : undefined,
        }),
    );
  };

  return {
    /** The rows are still being read. */
    coming: onFirstTry(read) || nickname.coming,
    fields: fields.map((field) => ({ field, mark: markOf(field) })),
    /** A pick or a switch is being saved. */
    saving: update.isPending,
    saveNow,
    /** The field whose editor is open, as last read. */
    editing: fields.find((field) => field.field_id === editing) ?? null,
    edit: (field: OwnCustomField) => setEditing(field.field_id),
    stopEditing: () => setEditing(null),
    nickname: nickname.shown ? nickname : null,
  };
}

/**
 * One typed field's dialog (text, a number, a decimal, a phone), from what is
 * saved. Checked on Save, never per key. What can't be saved is said under the
 * field, by the check or by the API; what trying again can fix is `failure`,
 * for the toast. Mounted once per opening.
 */
export function useOwnDetailForm({
  field,
  onClose,
  toast,
  errorToast,
}: Toasts & { field: OwnCustomField; onClose: () => void }) {
  const update = useUpdateOwnCustomFields();
  const { pending, send } = useOneSend();
  const [value, setValue] = useState(() => ownCustomFieldShownValue(field));
  const refused = useFieldFailure();
  const save = () => {
    refused.clear();
    const { values, problem } = changeOf(field, value);
    if (problem) {
      refused.refuse(problem);
      return;
    }
    if (values.length === 0) {
      onClose();
      return;
    }
    void send(() => update.mutateAsync(values), {
      done: (_saved, open) => {
        toast({ line: COPY.saved });
        if (open) onClose();
      },
      failed: (error, open) => {
        if (open) {
          refused.say(
            error,
            errorCopy(error, COPY.saveFailed, REFUSALS),
            COPY.saveFailed,
          );
        } else {
          errorToast({
            line: failureLine(error, COPY.saveFailed, REFUSALS),
            track: SAVE_FAILED,
          });
        }
      },
    });
  };
  return {
    value,
    /** A new value clears the last refusal. */
    setValue: (next: string) => {
      refused.clear();
      setValue(next);
    },
    /** Leaving the field writes a whole number the way it reads. */
    tidy: () => setValue(ownCustomFieldTidied(field, value)),
    maxLength: ownCustomFieldMaxLength(field),
    /** Closing would lose what was typed. */
    changed: value !== ownCustomFieldShownValue(field),
    error: refused.error,
    failure: refused.failure,
    pending,
    save,
  };
}

/**
 * Your nickname's dialog, which says a failure as a typed field's does. Blank
 * clears it. Mounted once per opening.
 */
export function useNicknameForm({
  row,
  onClose,
  toast,
  errorToast,
}: Toasts & {
  row: Pick<ReturnType<typeof useOwnNicknameRow>, "value" | "save">;
  onClose: () => void;
}) {
  const { pending, send } = useOneSend();
  const [value, setValue] = useState(row.value ?? "");
  const refused = useFieldFailure();
  const what = NICKNAME_COPY.saveFailed;
  return {
    value,
    /** A new value clears the last refusal. */
    setValue: (next: string) => {
      refused.clear();
      setValue(next);
    },
    /** Past the limit, so a long paste is refused in words, not cut short. */
    maxLength: NICKNAME_MAX_LENGTH + 8,
    error: refused.error,
    failure: refused.failure,
    pending,
    save: () => {
      refused.clear();
      void send(() => row.save(value), {
        done: ({ problem, saved }, open) => {
          if (problem) {
            refused.refuse(problem);
            return;
          }
          if (saved) toast({ line: NICKNAME_COPY.saved });
          if (open) onClose();
        },
        failed: (error, open) => {
          if (open) refused.say(error, errorCopy(error, what, REFUSALS), what);
          else {
            errorToast({
              line: failureLine(error, what, REFUSALS),
              track: "own-details: nickname not saved",
            });
          }
        },
      });
    },
  };
}
