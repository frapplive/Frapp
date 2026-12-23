import { type ReactElement, type ReactNode, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { formatCustomFieldValue } from "@repo/formatting";
import { usePermissionList } from "@repo/hooks";
import { canTryAgain, errorCopy, failureLine } from "@repo/hooks/error-copy";
import { onFirstTry } from "@repo/hooks/first-try";
import {
  ownCustomFieldFormChanges,
  ownCustomFieldOffersNotSet,
  ownCustomFieldShownValue,
  ownCustomFieldTidied,
  useOwnCustomFields,
  useUpdateOwnCustomFields,
  type OwnCustomField,
} from "@repo/hooks/own-custom-fields";
import { OWN_PROFILE_WORDS as WORDS } from "@repo/hooks/own-profile";
import { useOwnNicknameRow } from "@repo/hooks/use-nickname";
import {
  can,
  CUSTOM_FIELD_AUDIENCE_LINE,
  NICKNAME_COPY,
  NICKNAME_MAX_LENGTH,
  customFieldTextMaxLength,
  OWN_CUSTOM_FIELDS_COPY,
  ownCustomFieldRule,
  PHONE_MAX_LENGTH,
} from "@repo/validation";
import { color, size, space, text } from "../theme";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Field, TextField } from "../ui/field";
import { PickerList } from "../ui/picker";
import { Sheet } from "../ui/sheet";
import { Switch } from "../ui/switch";
import { clearFailure, errorToast, toast } from "../ui/toast";
import { OwnFactRow } from "./fact-row";
import { useFailureToast } from "../ui/failure-toast";
import { useFieldFailure } from "@repo/hooks/use-failure-line";

/** The name its error toast goes by: a new save takes the last one down. */
const SAVE_FAILED = "own-details: save failed";

/**
 * Your chapter's own fields (#7898 row 3: T-shirt size, allergies, an
 * emergency contact) as rows of your Profile's one card, after your other
 * facts (Paul, 2026-12-14: one card, not a second "More details" one). Each
 * opens its editor on a press, and one with nothing set reads Add, because
 * this card is the only place they're filled in. A pick opens its choices
 * and saves on the pick; yes or no is a switch in its row, saved on the
 * flip; anything typed opens a short dialog with its keyboard, checked on
 * Save. Saved through `PATCH /v1/members/me/custom-fields`. No rows for a
 * chapter with no fields, or for a viewer the read refuses (`members:view`).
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
  const canView = can("members:view", usePermissionList());
  const read = useOwnCustomFields({ enabled: canView });
  const update = useUpdateOwnCustomFields();
  const [editing, setEditing] = useState<OwnCustomField | null>(null);
  // Your nickname in this chapter (#8231) leads, while the chapter shows them.
  const nickname = useOwnNicknameRow();
  const [naming, setNaming] = useState(false);
  // The chapter's own fields, under the nickname.
  const customRows = (): { rows: ReactElement[]; editors: ReactNode } => {
    const fields = read.data;
    if (!canView || !fields || fields.length === 0) {
      return { rows: [], editors: null };
    }

    const save = (fieldId: string, value: string | null) => {
      clearFailure(SAVE_FAILED);
      update.mutateAsync([{ field_id: fieldId, value }]).then(
        () => toast({ line: OWN_CUSTOM_FIELDS_COPY.saved }),
        (error: unknown) =>
          errorToast({
            line: failureLine(error, OWN_CUSTOM_FIELDS_COPY.saveFailed),
            track: SAVE_FAILED,
            retry: canTryAgain(error) ? () => save(fieldId, value) : undefined,
          }),
      );
    };

    return {
      rows: fields.map((field) =>
        field.type === "boolean" ? (
          <View key={field.field_id} style={styles.switchRow}>
            <Text style={styles.label} numberOfLines={2}>
              {field.label}
            </Text>
            <Switch
              track="own-details: field label"
              label={field.label}
              checked={field.value === "true"}
              disabled={update.isPending}
              onCheckedChange={(on) =>
                save(field.field_id, on ? "true" : "false")
              }
            />
          </View>
        ) : (
          <OwnFactRow
            key={field.field_id}
            label={field.label}
            value={formatCustomFieldValue(field.type, field.value) ?? null}
            // Who else sees it, when that isn't the whole chapter, as web
            // marks it (`CUSTOM_FIELD_AUDIENCE_LINE`).
            mark={
              field.visibility === "chapter"
                ? undefined
                : {
                    symbol: "hidden",
                    word: CUSTOM_FIELD_AUDIENCE_LINE[field.visibility],
                  }
            }
            onEdit={() => setEditing(field)}
          />
        ),
      ),
      editors: (
        <>
          <PickSheet
            field={editing?.type === "select" ? editing : null}
            onClose={() => setEditing(null)}
            onPick={(value) => {
              const field = editing;
              setEditing(null);
              if (field && value !== (field.value ?? "")) {
                save(field.field_id, value === "" ? null : value);
              }
            }}
          />
          <TypeDialog
            field={
              editing && editing.type !== "select" && editing.type !== "boolean"
                ? editing
                : null
            }
            onClose={() => setEditing(null)}
          />
        </>
      ),
    };
  };
  const custom = customRows();
  const coming = onFirstTry(read) || nickname.coming;
  if (!nickname.shown) return { ...custom, coming };
  return {
    coming,
    rows: [
      <OwnFactRow
        key="nickname"
        label={nickname.label}
        value={nickname.value}
        onEdit={() => setNaming(true)}
      />,
      ...custom.rows,
    ],
    editors: (
      <>
        {custom.editors}
        <NicknameDialog
          row={nickname}
          open={naming}
          onClose={() => setNaming(false)}
        />
      </>
    ),
  };
}

/** Your nickname's dialog: its box, then Cancel and Save. Blank clears it. */
function NicknameDialog({
  row,
  open,
  onClose,
}: {
  row: ReturnType<typeof useOwnNicknameRow>;
  open: boolean;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [wasOpen, setWasOpen] = useState(false);
  // Opened again: start from what is saved.
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setDraft(row.value ?? "");
      setProblem(null);
    }
  }
  const commit = () => {
    void row.save(draft).then(({ problem: refused, saved }) => {
      if (refused) {
        setProblem(refused);
        return;
      }
      if (saved) toast({ line: NICKNAME_COPY.saved });
      onClose();
    });
  };
  return (
    <Dialog
      track="own-details: row label"
      open={open}
      onClose={onClose}
      title={row.label}
      actions={
        <>
          <Button
            size="base"
            variant="quiet"
            label={WORDS.cancel}
            onPress={onClose}
          />
          <Button
            variant="main"
            size="base"
            label={WORDS.save}
            pending={row.pending}
            onPress={commit}
          />
        </>
      }
    >
      <Field label={row.label} error={problem}>
        <TextField
          size="base"
          autoFocus
          value={draft}
          maxLength={NICKNAME_MAX_LENGTH + 8}
          onChangeText={(next) => {
            setProblem(null);
            setDraft(next);
          }}
          onSubmitEditing={commit}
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
  field: OwnCustomField | null;
  onClose: () => void;
}) {
  const update = useUpdateOwnCustomFields();
  const [draft, setDraft] = useState("");
  const refused = useFieldFailure();
  const [shownFor, setShownFor] = useState<string | null>(null);
  // Opened on another field (or again): start from what is saved.
  const id = field?.field_id ?? null;
  if (id !== shownFor) {
    setShownFor(id);
    setDraft(field ? ownCustomFieldShownValue(field) : "");
    refused.clear();
  }
  const commit = () => {
    if (!field) return;
    const { values, problems } = ownCustomFieldFormChanges([field], {
      [field.field_id]: draft,
    });
    refused.clear();
    const problem = problems[field.field_id];
    if (problem) {
      refused.refuse(problem);
      return;
    }
    if (values.length === 0) {
      onClose();
      return;
    }
    update.mutate(values, {
      onSuccess: () => {
        toast({ line: OWN_CUSTOM_FIELDS_COPY.saved });
        onClose();
      },
      onError: (error) =>
        refused.say(
          error,
          errorCopy(error, OWN_CUSTOM_FIELDS_COPY.saveFailed),
          OWN_CUSTOM_FIELDS_COPY.saveFailed,
        ),
    });
  };
  useFailureToast(refused.failure, {
    track: "own-details: not saved",
    retry: commit,
  });
  return (
    <Dialog
      track="own-details: field label"
      open={field !== null}
      onClose={onClose}
      title={field?.label ?? WORDS.moreDetails}
      actions={
        <>
          <Button
            size="base"
            variant="quiet"
            label={WORDS.cancel}
            onPress={onClose}
          />
          <Button
            variant="main"
            size="base"
            label={WORDS.save}
            pending={update.isPending}
            onPress={commit}
          />
        </>
      }
    >
      {field ? (
        <Field label={field.label} error={refused.error}>
          <TextField
            size="base"
            autoFocus
            value={draft}
            placeholder={OWN_CUSTOM_FIELDS_COPY.notSet}
            keyboardType={keyboardOf(field.type)}
            maxLength={
              field.type === "phone"
                ? PHONE_MAX_LENGTH
                : customFieldTextMaxLength(ownCustomFieldRule(field))
            }
            onChangeText={(next) => {
              refused.clear();
              setDraft(next);
            }}
            onBlur={() => setDraft(ownCustomFieldTidied(field, draft))}
            onSubmitEditing={commit}
          />
        </Field>
      ) : null}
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
