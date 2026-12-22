"use client";

import { failureLine } from "@repo/hooks/error-copy";
import { useState } from "react";
import {
  MEMBERS_PAGE_WORDS as WORDS,
  SETTINGS_WINDOW_WORDS,
  useCreateCustomField,
  useDeleteCustomField,
  useMemberFieldOrder,
  useUpdateCustomField,
  type UpdateCustomFieldInput,
} from "@repo/hooks";
import {
  CONTROL_WORDS,
  EMPTY_FIELD_DRAFT,
  MEMBER_FIELD_LABEL_MAX_LENGTH,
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
import { useNetwork } from "@/lib/providers/network-provider";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Field, TextField } from "../ui/field";
import { NumberField } from "../ui/number-field";
import { IconButton } from "../ui/icon-button";
import { Picker } from "../ui/picker";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { AddLine, Sortable } from "../ui/sortable";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { Switch } from "../ui/switch";
import { S } from "../ui/symbol";
import { errorToast } from "../ui/toast";
import { useUnsavedGuard } from "../ui/unsaved-guard";
import {
  BackLink,
  Footnote,
  OpenName,
  useRefuseOffline,
} from "./members-parts";
import { RowValue } from "./notifications-page";
import { SavedField, SavedNumberRow, savedOrSaid } from "./saved-field";

/** `item` for the empty field "Add a field" opens. */
export const NEW_FIELD = "new";

/**
 * Members and invites › Member fields in the new Frapp (3F6, #7448): the
 * chapter's own questions every member answers under More details
 * (`chapter_custom_fields`), opened inside the window. One group of rows,
 * dragged into order, each the field's name and its facts (type, flags,
 * who sees it), its name opening the field. "Add a field" ends the group.
 * A field opens in place with its name, type, who sees it, Required and
 * Sensitive, and a pick-one field's options; each saves the moment it
 * changes. Slack's custom profile fields are the same list.
 *
 * Today's pages are web's `settings-fields-tab.tsx` and the phone's
 * `member-fields.tsx`; the phone's new view is
 * `apps/mobile/frapp/settings/members-fields.tsx`, in the same words
 * (`MEMBER_FIELDS_COPY`).
 */
export function MemberFieldsView({
  allowed,
  item,
  onBack,
}: {
  /** Whether the viewer can change the fields (`chapter-config:manage`). */
  allowed: boolean;
  /** A field's id, or `new`, to open on. */
  item?: string;
  onBack: () => void;
}) {
  const [open, setOpen] = useState<string | null>(item ?? null);
  const order = useMemberFieldOrder((error: unknown) =>
    errorToast({
      line: failureLine(error, WORDS.orderFailed),
      track: "members-fields: order failed",
    }),
  );
  const remove = useDeleteField(() => setOpen(null));

  if (!allowed) {
    return (
      <section className="fr:flex fr:flex-col fr:gap-1">
        <BackLink to={WORDS.title} onBack={onBack} />
        <EmptyLine>{SETTINGS_WINDOW_WORDS.notYours}</EmptyLine>
      </section>
    );
  }
  const read = order.read;
  const saved = read.data ?? [];
  if (open === NEW_FIELD) {
    return (
      <NewField
        existingKeys={saved.map((field) => field.key)}
        onBack={() => setOpen(null)}
        onCreated={setOpen}
      />
    );
  }
  if (open && read.data) {
    const field = saved.find((entry) => entry.id === open);
    return (
      <section className="fr:flex fr:flex-col fr:gap-1">
        <BackLink
          to={MEMBER_FIELDS_COPY.pageTitle}
          onBack={() => setOpen(null)}
        />
        {field ? (
          <FieldEditor
            key={field.id}
            field={field}
            onDelete={() => remove.ask(field)}
          />
        ) : (
          <EmptyLine>
            {MEMBER_FIELDS_COPY.gone} {MEMBER_FIELDS_COPY.goneDetail}
          </EmptyLine>
        )}
        {remove.dialog}
      </section>
    );
  }

  return (
    <section
      id="settings-custom-member-fields"
      className="fr:flex fr:flex-col fr:gap-1"
    >
      <BackLink to={WORDS.title} onBack={onBack} />
      <SectionHeader
        title={MEMBER_FIELDS_COPY.pageTitle}
        count={read.data ? saved.length : undefined}
      />
      {read.data === undefined ? (
        read.isError ? (
          <ErrorCard
            title={MEMBER_FIELDS_COPY.loadFailed}
            error={read.error}
            onRetry={() => void read.refetch()}
          />
        ) : (
          <Skeleton label={MEMBER_FIELDS_COPY.pageTitle}>
            <Group>
              <SkeletonRow lead="none" />
              <SkeletonRow lead="none" />
            </Group>
          </Skeleton>
        )
      ) : (
        <FieldList
          fields={order.fields}
          saving={order.saving}
          onMove={order.move}
          onOpen={setOpen}
          onDelete={remove.ask}
        />
      )}
      {read.data !== undefined && saved.length === 0 ? (
        <Footnote>{MEMBER_FIELDS_COPY.empty}</Footnote>
      ) : (
        <Footnote>{MEMBER_FIELDS_COPY.footnote}</Footnote>
      )}
      {remove.dialog}
    </section>
  );
}

function FieldList({
  fields,
  saving,
  onMove,
  onOpen,
  onDelete,
}: {
  fields: readonly ChapterCustomField[];
  saving: boolean;
  onMove: (from: number, to: number) => void;
  onOpen: (id: string) => void;
  onDelete: (field: ChapterCustomField) => void;
}) {
  const { isOffline } = useNetwork();
  return (
    <Sortable
      label={MEMBER_FIELDS_COPY.pageTitle}
      movable={!isOffline && fields.length > 1}
      gripSpace
      waiting={saving}
      onMove={onMove}
      rows={fields.map((field) => ({
        key: field.id,
        label: field.label,
        title: <OpenName name={field.label} onOpen={() => onOpen(field.id)} />,
        meta: `${memberFieldFacts(field)} · ${MEMBER_FIELD_VISIBILITY_LABEL[field.visibility]}`,
        // Its one action is a button, not a one-item menu (#7900).
        trailing: (
          <IconButton
            size="small"
            label={`${MEMBER_FIELDS_COPY.deleteField}: ${field.label}`}
            word={MEMBER_FIELDS_COPY.deleteField}
            disabled={isOffline}
            onClick={() => onDelete(field)}
          >
            <S.delete aria-hidden="true" />
          </IconButton>
        ),
      }))}
    >
      <Row
        size="compact"
        lead={
          <S.plus
            aria-hidden="true"
            className="fr:size-icon-small fr:text-text-muted"
          />
        }
        title={MEMBER_FIELDS_COPY.addField}
        onOpen={() => onOpen(NEW_FIELD)}
      />
    </Sortable>
  );
}

/** Delete, confirmed, from a row's menu or a field's "...". */
function useDeleteField(onDeleted: () => void) {
  const del = useDeleteCustomField();
  const refuseOffline = useRefuseOffline();
  const [asking, setAsking] = useState<ChapterCustomField | null>(null);
  const [open, setOpen] = useState(false);
  const words = deleteMemberFieldConfirm(asking?.label ?? "");
  const confirm = () => {
    if (!asking) return;
    const field = asking;
    setOpen(false);
    if (refuseOffline()) return;
    del
      .mutateAsync(field.id)
      .then(onDeleted)
      .catch((error: unknown) =>
        errorToast({
          line: failureLine(error, WORDS.deleteFailed(field.label)),
          track: "members-fields: delete failed",
        }),
      );
  };
  return {
    ask: (field: ChapterCustomField) => {
      setAsking(field);
      setOpen(true);
    },
    dialog: (
      <Dialog
        track="members-fields: words title"
        open={open}
        onOpenChange={setOpen}
        title={words.title}
        line={words.body}
        actions={
          <>
            <Button variant="quiet" onClick={() => setOpen(false)}>
              {CONTROL_WORDS.cancel}
            </Button>
            <Button
              track="members-fields: words action"
              variant="danger"
              onClick={confirm}
            >
              {words.action}
            </Button>
          </>
        }
      />
    ),
  };
}

const TYPE_OPTIONS = MEMBER_FIELD_TYPES.map((type) => ({
  value: type,
  label: MEMBER_FIELD_TYPE_LABEL[type],
}));

const VISIBILITY_OPTIONS = MEMBER_FIELD_VISIBILITIES.map((visibility) => ({
  value: visibility,
  label: MEMBER_FIELD_VISIBILITY_LABEL[visibility],
}));

/**
 * One field: its name, then what it asks and who sees it, each saved the
 * moment it changes. The type is fixed once made, since the API can't
 * change it. Delete is the header's "...", red and last.
 */
function FieldEditor({
  field,
  onDelete,
}: {
  field: ChapterCustomField;
  onDelete: () => void;
}) {
  const update = useUpdateCustomField();
  const refuseOffline = useRefuseOffline();
  const { isOffline } = useNetwork();
  const save = (body: UpdateCustomFieldInput, failed: string) => {
    if (refuseOffline()) return;
    update.mutateAsync({ id: field.id, body }).catch((error: unknown) =>
      errorToast({
        line: failureLine(error, failed),
        track: "members-fields: failed",
      }),
    );
  };
  // What a field that saves on its own sends: it says its own failure.
  const saveText = (body: UpdateCustomFieldInput, failed: string) =>
    isOffline
      ? Promise.resolve(WORDS.offline)
      : savedOrSaid(() => update.mutateAsync({ id: field.id, body }), failed);
  const changeFailed = WORDS.changeFailed(field.label);
  return (
    <div className="fr:flex fr:flex-col fr:gap-4">
      <SectionHeader
        title={field.label}
        action={
          <IconButton
            size="small"
            label={MEMBER_FIELDS_COPY.deleteField}
            onClick={onDelete}
          >
            <S.delete aria-hidden="true" />
          </IconButton>
        }
      />
      <SavedField
        label={MEMBER_FIELDS_COPY.name}
        value={field.label}
        maxLength={MEMBER_FIELD_LABEL_MAX_LENGTH}
        required
        disabled={isOffline}
        onSave={(label) => saveText({ label }, WORDS.renameFailed(field.label))}
      />
      <Group>
        <Row
          size="compact"
          title={MEMBER_FIELDS_COPY.type}
          trailing={<RowValue>{MEMBER_FIELD_TYPE_LABEL[field.type]}</RowValue>}
        />
        <Row
          size="compact"
          title={MEMBER_FIELDS_COPY.visibleTo}
          trailing={
            <Picker<CustomFieldVisibility>
              size="chip"
              align="end"
              label={MEMBER_FIELDS_COPY.visibleTo}
              value={field.visibility}
              options={VISIBILITY_OPTIONS}
              disabled={isOffline}
              onChange={(visibility) => save({ visibility }, changeFailed)}
            />
          }
        />
        <SwitchRow
          label={MEMBER_FIELDS_COPY.required}
          checked={field.required}
          disabled={isOffline}
          onChange={(required) => save({ required }, changeFailed)}
        />
        <SwitchRow
          label={MEMBER_FIELDS_COPY.sensitive}
          checked={field.sensitive}
          disabled={isOffline}
          onChange={(sensitive) => save({ sensitive }, changeFailed)}
        />
        {field.type === "text" ? (
          <SavedNumberRow
            size="compact"
            title={MEMBER_FIELDS_COPY.maxLength}
            value={String(field.options?.max_length ?? "")}
            placeholder={MEMBER_FIELDS_COPY.noLimit}
            check={(next) =>
              parseMaxLength(next) === undefined
                ? MEMBER_FIELDS_COPY.maxLengthFloor
                : null
            }
            disabled={isOffline}
            onSave={(next) =>
              saveText(
                {
                  options: withMaxLength(
                    field.options,
                    parseMaxLength(next) ?? null,
                  ),
                },
                changeFailed,
              )
            }
          />
        ) : null}
      </Group>
      {field.type === "select" ? (
        <OptionsList
          choices={field.options?.choices ?? []}
          keepOne
          disabled={isOffline}
          onChange={(next) =>
            save(
              { options: withChoices(field.options, next) },
              WORDS.optionsFailed,
            )
          }
        />
      ) : null}
    </div>
  );
}

function SwitchRow({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <Row
      size="compact"
      title={label}
      trailing={
        <Switch
          track="members-fields: label"
          label={label}
          checked={checked}
          disabled={disabled}
          onCheckedChange={onChange}
        />
      }
    />
  );
}

/** The longest answer's box: digits only, "No limit" while blank. */
function LengthField({
  value,
  disabled = false,
  onChange,
}: {
  value: string;
  disabled?: boolean;
  onChange: (next: string) => void;
}) {
  return (
    <NumberField
      value={value}
      disabled={disabled}
      placeholder={MEMBER_FIELDS_COPY.noLimit}
      onChange={onChange}
    />
  );
}

/**
 * A pick-one field's options: one row each, dragged into order, removed
 * from its menu, and "Add an option" last. Each change saves the whole
 * list, which the API takes in place of the old one; a made field keeps at
 * least one, since a pick-one field must offer one.
 */
function OptionsList({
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
  return (
    <section className="fr:flex fr:flex-col fr:gap-1">
      <SectionHeader title={MEMBER_FIELDS_COPY.options} />
      <Sortable
        label={MEMBER_FIELDS_COPY.options}
        movable={!disabled && choices.length > 1}
        gripSpace
        onMove={(from, to) => {
          const next = [...choices];
          const [moved] = next.splice(from, 1);
          if (moved === undefined) return;
          next.splice(to, 0, moved);
          onChange(next);
        }}
        rows={choices.map((choice) => ({
          key: choice,
          label: choice,
          title: choice,
          // The last choice of a field that keeps one has no Remove, as
          // the phone's list (#7900).
          trailing:
            disabled || (keepOne && choices.length <= 1) ? undefined : (
              <IconButton
                size="small"
                label={WORDS.remove(choice)}
                word={CONTROL_WORDS.remove}
                onClick={() =>
                  onChange(choices.filter((entry) => entry !== choice))
                }
              >
                <S.close aria-hidden="true" />
              </IconButton>
            ),
        }))}
      >
        <AddLine
          label={MEMBER_FIELDS_COPY.addOption}
          placeholder={MEMBER_FIELDS_COPY.addOption}
          maxLength={120}
          gripSpace
          disabled={disabled}
          onAdd={(typed) => {
            const next = addChoice(choices, typed);
            if (next.length === choices.length) return false;
            onChange(next);
            return true;
          }}
        />
      </Sortable>
    </section>
  );
}

/**
 * "Add a field": the field's page, empty, held here until "Add field"
 * makes it. The button names what is missing while it can't be pressed
 * (principle 13); its key comes from its name, so nobody types one. Back
 * with something typed asks first (principle 21).
 */
function NewField({
  existingKeys,
  onBack,
  onCreated,
}: {
  existingKeys: readonly string[];
  onBack: () => void;
  onCreated: (id: string) => void;
}) {
  const create = useCreateCustomField();
  const refuseOffline = useRefuseOffline();
  const [draft, setDraft] = useState<NewFieldDraft>(EMPTY_FIELD_DRAFT);
  const set = (patch: Partial<NewFieldDraft>) =>
    setDraft((current) => ({ ...current, ...patch }));
  const missing = newFieldBlocker(draft);
  const guard = useUnsavedGuard({
    changed: JSON.stringify(draft) !== JSON.stringify(EMPTY_FIELD_DRAFT),
  });
  const submit = () => {
    if (missing || create.isPending || refuseOffline()) return;
    create
      .mutateAsync(
        createFieldBody(
          draft,
          existingKeys.map((key) => ({ key })),
        ),
      )
      .then((made) => {
        const id = (made as { id?: string } | undefined)?.id;
        if (id) onCreated(id);
        else onBack();
      })
      .catch((error: unknown) =>
        errorToast({
          line: failureLine(error, WORDS.addFieldFailed),
          track: "members-fields: add field failed",
        }),
      );
  };
  return (
    <section className="fr:flex fr:flex-col fr:gap-1">
      <BackLink
        to={MEMBER_FIELDS_COPY.pageTitle}
        onBack={() => guard.attempt(onBack)}
      />
      <div className="fr:flex fr:flex-col fr:gap-4">
        <SectionHeader
          title={MEMBER_FIELDS_COPY.addField}
          action={
            <Button
              variant="main"
              size="small"
              unmet={missing}
              pending={create.isPending}
              onClick={submit}
            >
              {MEMBER_FIELDS_COPY.createField}
            </Button>
          }
        />
        <Field label={MEMBER_FIELDS_COPY.name}>
          <TextField
            autoFocus
            value={draft.label}
            maxLength={MEMBER_FIELD_LABEL_MAX_LENGTH}
            onChange={(event) => set({ label: event.target.value })}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                submit();
              }
            }}
          />
        </Field>
        <Group>
          <Row
            size="compact"
            title={MEMBER_FIELDS_COPY.type}
            trailing={
              <Picker<CustomFieldType>
                size="chip"
                align="end"
                label={MEMBER_FIELDS_COPY.type}
                value={draft.type}
                options={TYPE_OPTIONS}
                // What only the old type used goes, so it can't come back.
                onChange={(type) => set({ type, choices: [], maxLength: "" })}
              />
            }
          />
          <Row
            size="compact"
            title={MEMBER_FIELDS_COPY.visibleTo}
            trailing={
              <Picker<CustomFieldVisibility>
                size="chip"
                align="end"
                label={MEMBER_FIELDS_COPY.visibleTo}
                value={draft.visibility}
                options={VISIBILITY_OPTIONS}
                onChange={(visibility) => set({ visibility })}
              />
            }
          />
          <SwitchRow
            label={MEMBER_FIELDS_COPY.required}
            checked={draft.required}
            disabled={false}
            onChange={(required) => set({ required })}
          />
          <SwitchRow
            label={MEMBER_FIELDS_COPY.sensitive}
            checked={draft.sensitive}
            disabled={false}
            onChange={(sensitive) => set({ sensitive })}
          />
        </Group>
        {draft.type === "text" ? (
          <Field label={MEMBER_FIELDS_COPY.maxLength}>
            <LengthField
              value={draft.maxLength}
              onChange={(maxLength) => set({ maxLength })}
            />
          </Field>
        ) : null}
        {draft.type === "select" ? (
          <OptionsList
            choices={draft.choices}
            keepOne={false}
            disabled={false}
            onChange={(choices) => set({ choices })}
          />
        ) : null}
      </div>
      {guard.dialog}
    </section>
  );
}
