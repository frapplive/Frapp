"use client";

import { useState } from "react";
import {
  EMPTY_FIELD_DRAFT,
  MEMBER_FIELD_TYPE_LABEL,
  MEMBER_FIELD_TYPES,
  MEMBER_FIELD_VISIBILITIES,
  MEMBER_FIELD_VISIBILITY_LABEL,
  MEMBER_FIELDS_COPY,
  addChoice,
  createFieldBody,
  deleteMemberFieldConfirm,
  memberFieldFacts,
  newFieldBlocker,
  parseMaxLength,
  withChoices,
  withMaxLength,
  type ChapterCustomField,
  type CustomFieldType,
  type CustomFieldVisibility,
  type NewFieldDraft,
} from "@repo/validation";
import { failureLine } from "./error-copy";
import {
  MEMBERS_PAGE_WORDS as WORDS,
  movedList,
  useMemberFieldOrder,
} from "./members-settings";
import {
  hasKeptDraft,
  readKeptDraft,
  useKeptDraftKeys,
  useKeptFormDraft,
} from "./kept-drafts";
import { savedOrSaid } from "./saved-or-said";
import { useStillHere } from "./still-here";
import {
  useCreateCustomField,
  useDeleteCustomField,
  useUpdateCustomField,
  type UpdateCustomFieldInput,
} from "./use-custom-fields";
import type { FailureToasts } from "./use-failure-line";

/*
 * Settings › Members and invites › Member fields (3F6, #7448; #7508): the
 * list's order, a field's saves, its options, its delete and a new field's
 * draft, on web (`apps/web/frapp/settings/members-fields.tsx`) and the phone
 * (`apps/mobile/frapp/settings/members-fields.tsx`). Each app draws them,
 * and moves between the list, a field and a new one its own way.
 */

/** What the app hands in: its error toast, and whether it can send now. */
type MemberFieldsEnv = {
  errorToast: FailureToasts["errorToast"];
  /** Says a change can't be made offline, and is true when it can't. */
  refuseOffline: () => boolean;
};

export const MEMBER_FIELD_TYPE_OPTIONS = MEMBER_FIELD_TYPES.map((type) => ({
  value: type,
  label: MEMBER_FIELD_TYPE_LABEL[type],
}));

export const MEMBER_FIELD_VISIBILITY_OPTIONS = MEMBER_FIELD_VISIBILITIES.map(
  (visibility) => ({
    value: visibility,
    label: MEMBER_FIELD_VISIBILITY_LABEL[visibility],
  }),
);

/** The most characters one option of a pick-one field takes. */
export const MEMBER_FIELD_CHOICE_MAX_LENGTH = 120;

/** A row's muted line: the field's type and flags, then who sees it. */
export function memberFieldMeta(field: ChapterCustomField): string {
  return `${memberFieldFacts(field)} · ${MEMBER_FIELD_VISIBILITY_LABEL[field.visibility]}`;
}

/** The list in the officer's order, a move that fails said in a toast. */
export function useMemberFieldList({
  errorToast,
}: Pick<MemberFieldsEnv, "errorToast">) {
  return useMemberFieldOrder((error) =>
    errorToast({
      line: failureLine(error, WORDS.orderFailed),
      track: "members-fields: order failed",
    }),
  );
}

/** Delete, asked first, from a row or from the field itself. */
export function useDeleteMemberField({
  errorToast,
  refuseOffline,
  onDeleted,
}: MemberFieldsEnv & { onDeleted: () => void }) {
  const del = useDeleteCustomField();
  // Kept once the question closes, so it holds its words while it fades.
  const [asking, setAsking] = useState<ChapterCustomField | null>(null);
  const [open, setOpen] = useState(false);
  return {
    ask: (field: ChapterCustomField) => {
      setAsking(field);
      setOpen(true);
    },
    open,
    close: () => setOpen(false),
    words: deleteMemberFieldConfirm(asking?.label ?? ""),
    confirm: () => {
      if (!asking || !open) return;
      setOpen(false);
      if (refuseOffline()) return;
      del
        .mutateAsync(asking.id)
        .then(onDeleted)
        .catch((error: unknown) =>
          errorToast({
            line: failureLine(error, WORDS.deleteFailed(asking.label)),
            track: "members-fields: delete failed",
          }),
        );
    },
  };
}

/**
 * One made field: each control saves the moment it changes. A pick or a
 * switch that fails says so in a toast; the name and the longest answer
 * resolve to their failure, which their own field says. The type is fixed
 * once made, since the API can't change it.
 */
export function useMemberFieldEditor(
  field: ChapterCustomField,
  {
    errorToast,
    refuseOffline,
    isOffline,
  }: MemberFieldsEnv & { isOffline: boolean },
) {
  const update = useUpdateCustomField();
  const send = (body: UpdateCustomFieldInput) =>
    update.mutateAsync({ id: field.id, body });
  const save = (body: UpdateCustomFieldInput, failed: string) => {
    if (refuseOffline()) return;
    send(body).catch((error: unknown) =>
      errorToast({
        line: failureLine(error, failed),
        track: "members-fields: failed",
      }),
    );
  };
  const saveTyped = (body: UpdateCustomFieldInput, failed: string) =>
    isOffline
      ? Promise.resolve(WORDS.offline)
      : savedOrSaid(() => send(body), failed);
  const changeFailed = WORDS.changeFailed(field.label);
  return {
    rename: (label: string) =>
      saveTyped({ label }, WORDS.renameFailed(field.label)),
    setVisibility: (visibility: CustomFieldVisibility) =>
      save({ visibility }, changeFailed),
    setRequired: (required: boolean) => save({ required }, changeFailed),
    setSensitive: (sensitive: boolean) => save({ sensitive }, changeFailed),
    /** A text field's longest answer as typed: blank is "No limit". */
    maxLength: String(field.options?.max_length ?? ""),
    checkMaxLength: (typed: string) =>
      parseMaxLength(typed) === undefined
        ? MEMBER_FIELDS_COPY.maxLengthFloor
        : null,
    saveMaxLength: (typed: string) =>
      saveTyped(
        {
          options: withMaxLength(field.options, parseMaxLength(typed) ?? null),
        },
        changeFailed,
      ),
    choices: field.options?.choices ?? [],
    setChoices: (choices: string[]) =>
      save(
        { options: withChoices(field.options, choices) },
        WORDS.optionsFailed,
      ),
  };
}

/**
 * A pick-one field's options: dragged into order, removed, and added to at
 * the end. Each change hands back the whole list, which the API takes in
 * place of the old one. A made field keeps at least one (`keepOne`), since a
 * pick-one field must offer one.
 */
export function memberFieldChoices({
  choices,
  keepOne,
  disabled,
  onChange,
}: {
  choices: readonly string[];
  keepOne: boolean;
  disabled: boolean;
  onChange: (next: string[]) => void;
}) {
  return {
    movable: !disabled && choices.length > 1,
    removable: !disabled && !(keepOne && choices.length <= 1),
    move: (from: number, to: number) => {
      if (choices[from] !== undefined) onChange(movedList(choices, from, to));
    },
    remove: (choice: string) =>
      onChange(choices.filter((entry) => entry !== choice)),
    /** `false` for a blank or one already there, so what was typed stays. */
    add: (typed: string): boolean => {
      const next = addChoice(choices, typed);
      if (next.length === choices.length) return false;
      onChange(next);
      return true;
    },
  };
}

const NEW_FIELD_FORM = "member-field";

/**
 * "Add a field": a field held here until "Add field" makes it. Its key comes
 * from its name and the keys already taken, so nobody types one. Leaving keeps
 * what was put in for the next time it opens (`restored`); one on its way to
 * the server isn't kept, so the next one opens empty.
 */
export function useNewMemberField({
  existing,
  errorToast,
  refuseOffline,
  onCreated,
  onUnnamed,
}: MemberFieldsEnv & {
  existing: readonly Pick<ChapterCustomField, "key">[];
  onCreated: (id: string) => void;
  /** Made, but the answer didn't say which field it is. */
  onUnnamed: () => void;
}) {
  const create = useCreateCustomField();
  const key = useKeptDraftKeys().draft(NEW_FIELD_FORM);
  const [opening] = useState(() => readKeptDraft<NewFieldDraft>(key));
  const [draft, setDraft] = useState(opening ?? EMPTY_FIELD_DRAFT);
  const kept = useKeptFormDraft(NEW_FIELD_FORM, true, draft, {
    restoredAtMount: opening !== undefined,
  });
  const here = useStillHere();
  const set = (patch: Partial<NewFieldDraft>) =>
    setDraft((current) => ({ ...current, ...patch }));
  const missing = newFieldBlocker(draft);
  return {
    draft,
    set,
    // What only the old type used goes, so it can't come back.
    setType: (type: CustomFieldType) =>
      set({ type, choices: [], maxLength: "" }),
    /** What is missing while the field can't be made, or `null`. */
    missing,
    changed: JSON.stringify(draft) !== JSON.stringify(EMPTY_FIELD_DRAFT),
    pending: create.isPending,
    /** It opened on what an earlier visit left. */
    restored: kept.restored,
    discard: () => {
      kept.discard();
      setDraft(EMPTY_FIELD_DRAFT);
    },
    submit: () => {
      if (missing || create.isPending || refuseOffline()) return;
      kept.hold();
      create.mutateAsync(createFieldBody(draft, existing)).then(
        (made) => {
          // Left meanwhile: what is kept or open by then is another field.
          if (!here.current) return;
          kept.drop();
          const id = (made as { id?: string } | undefined)?.id;
          if (id) onCreated(id);
          else onUnnamed();
        },
        (error: unknown) => {
          if (!hasKeptDraft(key)) kept.release();
          errorToast({
            line: failureLine(error, WORDS.addFieldFailed),
            track: "members-fields: add field failed",
          });
        },
      );
    },
  };
}
