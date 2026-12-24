"use client";

import { useState } from "react";
import {
  MEMBERS_PAGE_WORDS as WORDS,
  SETTINGS_WINDOW_WORDS,
  useChatOnly,
} from "@repo/hooks";
import {
  MEMBER_FIELD_CHOICE_MAX_LENGTH,
  MEMBER_FIELD_TYPE_OPTIONS,
  MEMBER_FIELD_VISIBILITY_OPTIONS,
  memberFieldChoices,
  memberFieldMeta,
  useDeleteMemberField,
  useMemberFieldEditor,
  useMemberFieldList,
  useNewMemberField,
} from "@repo/hooks/member-fields-view";
import {
  CONTROL_WORDS,
  MEMBER_FIELD_LABEL_MAX_LENGTH,
  MEMBER_FIELD_TYPE_LABEL,
  MEMBER_FIELDS_COPY,
  type ChapterCustomField,
  type CustomFieldType,
  type CustomFieldVisibility,
} from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Field, TextField } from "../ui/field";
import { LockedValue } from "../ui/locked";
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
import { SavedField, SavedNumberRow } from "./saved-field";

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
  const order = useMemberFieldList({ errorToast });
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
        existing={saved}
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
  const chatOnly = useChatOnly();
  return (
    <Sortable
      label={MEMBER_FIELDS_COPY.pageTitle}
      movable={!isOffline && !chatOnly && fields.length > 1}
      gripSpace
      waiting={saving}
      onMove={onMove}
      rows={fields.map((field) => ({
        key: field.id,
        label: field.label,
        title: <OpenName name={field.label} onOpen={() => onOpen(field.id)} />,
        meta: memberFieldMeta(field),
        // Its one action is a button, not a one-item menu (#7900).
        trailing: chatOnly ? undefined : (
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
      {chatOnly ? null : (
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
      )}
    </Sortable>
  );
}

/** Delete's question, asked from a row or from the field itself. */
function useDeleteField(onDeleted: () => void) {
  const refuseOffline = useRefuseOffline();
  const { ask, open, close, words, confirm } = useDeleteMemberField({
    errorToast,
    refuseOffline,
    onDeleted,
  });
  return {
    ask,
    dialog: (
      <Dialog
        track="members-fields: words title"
        open={open}
        onOpenChange={(next) => {
          if (!next) close();
        }}
        title={words.title}
        line={words.body}
        actions={
          <>
            <Button variant="quiet" onClick={close}>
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

/**
 * One field: its name, then what it asks and who sees it, each saved the
 * moment it changes. The type is fixed once made, since the API can't
 * change it. Delete is a button in the header, and asks first.
 */
function FieldEditor({
  field,
  onDelete,
}: {
  field: ChapterCustomField;
  onDelete: () => void;
}) {
  const refuseOffline = useRefuseOffline();
  const { isOffline } = useNetwork();
  const chatOnly = useChatOnly();
  const edit = useMemberFieldEditor(field, {
    errorToast,
    refuseOffline,
    isOffline,
  });
  return (
    <div className="fr:flex fr:flex-col fr:gap-4">
      <SectionHeader
        title={field.label}
        action={
          chatOnly ? undefined : (
            <IconButton
              size="small"
              label={MEMBER_FIELDS_COPY.deleteField}
              onClick={onDelete}
            >
              <S.delete aria-hidden="true" />
            </IconButton>
          )
        }
      />
      <SavedField
        label={MEMBER_FIELDS_COPY.name}
        value={field.label}
        maxLength={MEMBER_FIELD_LABEL_MAX_LENGTH}
        required
        disabled={isOffline}
        onSave={edit.rename}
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
            chatOnly ? (
              <LockedValue>
                {
                  MEMBER_FIELD_VISIBILITY_OPTIONS.find(
                    (option) => option.value === field.visibility,
                  )?.label
                }
              </LockedValue>
            ) : (
              <Picker<CustomFieldVisibility>
                size="chip"
                align="end"
                label={MEMBER_FIELDS_COPY.visibleTo}
                value={field.visibility}
                options={MEMBER_FIELD_VISIBILITY_OPTIONS}
                disabled={isOffline}
                onChange={edit.setVisibility}
              />
            )
          }
        />
        <SwitchRow
          label={MEMBER_FIELDS_COPY.required}
          checked={field.required}
          disabled={isOffline}
          onChange={edit.setRequired}
        />
        <SwitchRow
          label={MEMBER_FIELDS_COPY.sensitive}
          checked={field.sensitive}
          disabled={isOffline}
          onChange={edit.setSensitive}
        />
        {field.type === "text" ? (
          <SavedNumberRow
            size="compact"
            title={MEMBER_FIELDS_COPY.maxLength}
            value={edit.maxLength}
            placeholder={MEMBER_FIELDS_COPY.noLimit}
            check={edit.checkMaxLength}
            disabled={isOffline}
            onSave={edit.saveMaxLength}
          />
        ) : null}
      </Group>
      {field.type === "select" ? (
        <OptionsList
          choices={edit.choices}
          keepOne
          disabled={isOffline || chatOnly}
          onChange={edit.setChoices}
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
 * with its button, and "Add an option" last. Each change saves the whole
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
  const list = memberFieldChoices({ choices, keepOne, disabled, onChange });
  return (
    <section className="fr:flex fr:flex-col fr:gap-1">
      <SectionHeader title={MEMBER_FIELDS_COPY.options} />
      <Sortable
        label={MEMBER_FIELDS_COPY.options}
        movable={list.movable}
        gripSpace
        onMove={list.move}
        rows={choices.map((choice) => ({
          key: choice,
          label: choice,
          title: choice,
          // The last choice of a field that keeps one has no Remove, as
          // the phone's list (#7900).
          trailing: list.removable ? (
            <IconButton
              size="small"
              label={WORDS.remove(choice)}
              word={CONTROL_WORDS.remove}
              onClick={() => list.remove(choice)}
            >
              <S.close aria-hidden="true" />
            </IconButton>
          ) : undefined,
        }))}
      >
        <AddLine
          label={MEMBER_FIELDS_COPY.addOption}
          placeholder={MEMBER_FIELDS_COPY.addOption}
          maxLength={MEMBER_FIELD_CHOICE_MAX_LENGTH}
          gripSpace
          disabled={disabled}
          onAdd={list.add}
        />
      </Sortable>
    </section>
  );
}

/**
 * "Add a field": the field's page, empty, held here until "Add field"
 * makes it. The button names what is missing while it can't be pressed; its key
 * comes from its name, so nobody types one. Back with something typed asks
 * first.
 */
function NewField({
  existing,
  onBack,
  onCreated,
}: {
  existing: readonly ChapterCustomField[];
  onBack: () => void;
  onCreated: (id: string) => void;
}) {
  const refuseOffline = useRefuseOffline();
  const { draft, set, setType, missing, changed, pending, submit } =
    useNewMemberField({
      existing,
      errorToast,
      refuseOffline,
      onCreated,
      onUnnamed: onBack,
    });
  const guard = useUnsavedGuard({ changed });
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
              pending={pending}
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
                options={MEMBER_FIELD_TYPE_OPTIONS}
                onChange={setType}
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
                options={MEMBER_FIELD_VISIBILITY_OPTIONS}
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
