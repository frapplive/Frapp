import { failureLine } from "@repo/hooks/error-copy";
import { useState } from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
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
import { useConnection } from "@/lib/connection/use-connection";
import { settingsPageRoute } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { Button, IconButton } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Field, TextField } from "../ui/field";
import { NumberField } from "../ui/number-field";
import { Header } from "../ui/header";
import { Picker } from "../ui/picker";
import { Group, Row, GroupNote } from "../ui/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "../ui/section-header";
import { AddLine, Sortable } from "../ui/sortable";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { Switch } from "../ui/switch";
import { Symbol } from "../ui/symbol";
import { errorToast } from "../ui/toast";
import { useUnsavedGuard } from "../ui/unsaved-guard";
import { color } from "../theme";
import {
  OpenName,
  membersStyles as styles,
  useRefuseOffline,
} from "./members-parts";
import { SavedField, SavedNumberRow, savedOrSaid } from "./saved-field";

/** `item` for the empty field "Add a field" opens. */
const NEW_FIELD = "new";

const fieldRoute = (item?: string) =>
  settingsPageRoute({ id: "members" }, { view: "fields", item });

/**
 * Members and invites › Member fields on the phone (3F6, #7448): web's view
 * (`apps/web/frapp/settings/members-fields.tsx`) as screens of their own,
 * in the same structure, words and order. The list (`?view=fields`), one
 * field (`&item=<id>`) and a new one (`&item=new`). It takes the place of
 * today's `member-fields` and `member-field` screens for the new tree.
 */
export function MemberFieldsScreen({
  allowed,
  item,
}: {
  allowed: boolean;
  item?: string;
}) {
  if (!allowed) {
    return (
      <Screen
        header={
          <Header
            lead="back"
            backTo={WORDS.title}
            title={MEMBER_FIELDS_COPY.pageTitle}
          />
        }
      >
        <EmptyLine line={SETTINGS_WINDOW_WORDS.notYours} />
      </Screen>
    );
  }
  if (item === NEW_FIELD) return <NewFieldScreen />;
  if (item) return <FieldScreen id={item} />;
  return <FieldListScreen />;
}

function FieldListScreen() {
  const open = useShellNav();
  const order = useMemberFieldOrder((error: unknown) =>
    errorToast({
      line: failureLine(error, WORDS.orderFailed),
      track: "members-fields: order failed",
    }),
  );
  const remove = useDeleteField(() => undefined);
  const { isOffline } = useConnection();
  const read = order.read;
  const saved = read.data ?? [];
  return (
    <Screen
      header={
        <Header
          lead="back"
          backTo={WORDS.title}
          title={MEMBER_FIELDS_COPY.pageTitle}
        />
      }
    >
      <View style={styles.section}>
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
          <Sortable
            label={MEMBER_FIELDS_COPY.pageTitle}
            movable={!isOffline && order.fields.length > 1}
            waiting={order.saving}
            onMove={order.move}
            rows={order.fields.map((field) => ({
              key: field.id,
              label: field.label,
              title: field.label,
              titleControl: (
                <OpenName
                  name={field.label}
                  onOpen={() => open(fieldRoute(field.id))}
                />
              ),
              meta: `${memberFieldFacts(field)} · ${MEMBER_FIELD_VISIBILITY_LABEL[field.visibility]}`,
              // Its one action is a button, not a one-item menu (#7900).
              trailing: isOffline ? undefined : (
                <IconButton
                  track="members-fields: delete field"
                  size="base"
                  symbol="delete"
                  label={`${MEMBER_FIELDS_COPY.deleteField}: ${field.label}`}
                  onPress={() => remove.ask(field)}
                />
              ),
            }))}
          >
            <Row
              size="compact"
              lead={<Symbol name="plus" size="small" tint={color.textMuted} />}
              title={MEMBER_FIELDS_COPY.addField}
              onOpen={() => open(fieldRoute(NEW_FIELD))}
            />
          </Sortable>
        )}
        <GroupNote>
          {read.data !== undefined && saved.length === 0
            ? MEMBER_FIELDS_COPY.empty
            : MEMBER_FIELDS_COPY.footnote}
        </GroupNote>
      </View>
      {remove.dialog}
    </Screen>
  );
}

/** Delete, confirmed, from a row's menu or a field's "...". */
function useDeleteField(onDeleted: () => void) {
  const del = useDeleteCustomField();
  const refuseOffline = useRefuseOffline();
  const [asking, setAsking] = useState<ChapterCustomField | null>(null);
  const words = deleteMemberFieldConfirm(asking?.label ?? "");
  const confirm = () => {
    if (!asking) return;
    const field = asking;
    setAsking(null);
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
    ask: setAsking,
    dialog: (
      <Dialog
        track="members-fields: words title"
        open={asking !== null}
        onClose={() => setAsking(null)}
        title={words.title}
        line={words.body}
        actions={
          <>
            <Button
              size="base"
              variant="quiet"
              label={CONTROL_WORDS.cancel}
              onPress={() => setAsking(null)}
            />
            <Button
              track="members-fields: words action"
              size="base"
              variant="danger"
              label={words.action}
              onPress={confirm}
            />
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

/** One field, each row saved the moment it changes (web's `FieldEditor`). */
function FieldScreen({ id }: { id: string }) {
  const router = useRouter();
  const order = useMemberFieldOrder(() => undefined);
  const update = useUpdateCustomField();
  const refuseOffline = useRefuseOffline();
  const { isOffline } = useConnection();
  const remove = useDeleteField(() => router.back());
  const read = order.read;
  const field = read.data?.find((entry) => entry.id === id);
  const save = (body: UpdateCustomFieldInput, failed: string) => {
    if (!field || refuseOffline()) return;
    update.mutateAsync({ id: field.id, body }).catch((error: unknown) =>
      errorToast({
        line: failureLine(error, failed),
        track: "members-fields: failed",
      }),
    );
  };
  /** A typed field's save: its failure is said under the field. */
  const saveTyped = (
    body: UpdateCustomFieldInput,
    failed: string,
  ): Promise<true | string> =>
    !field
      ? Promise.resolve(failed)
      : isOffline
        ? Promise.resolve(WORDS.offline)
        : savedOrSaid(() => update.mutateAsync({ id: field.id, body }), failed);
  // Delete is the field's one action: a button, not a one-item menu (#7900).
  const deleteButton = field ? (
    <IconButton
      surface="glass"
      symbol="delete"
      label={MEMBER_FIELDS_COPY.deleteField}
      onPress={() => remove.ask(field)}
    />
  ) : undefined;
  return (
    <Screen
      header={
        <Header
          lead="back"
          backTo={MEMBER_FIELDS_COPY.pageTitle}
          title={field?.label ?? MEMBER_FIELDS_COPY.pageTitle}
          action={deleteButton}
        />
      }
    >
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
              <SkeletonRow lead="none" size="compact" />
            </Group>
          </Skeleton>
        )
      ) : !field ? (
        <EmptyLine
          line={`${MEMBER_FIELDS_COPY.gone} ${MEMBER_FIELDS_COPY.goneDetail}`}
        />
      ) : (
        <View style={styles.groups}>
          <SavedField
            label={MEMBER_FIELDS_COPY.name}
            value={field.label}
            required
            maxLength={MEMBER_FIELD_LABEL_MAX_LENGTH}
            disabled={isOffline}
            onSave={(label) =>
              saveTyped({ label }, WORDS.renameFailed(field.label))
            }
          />
          <Group>
            <Row
              size="compact"
              title={MEMBER_FIELDS_COPY.type}
              meta={MEMBER_FIELD_TYPE_LABEL[field.type]}
            />
            <Row
              size="compact"
              title={MEMBER_FIELDS_COPY.visibleTo}
              trailing={
                <Picker<CustomFieldVisibility>
                  size="chip"
                  label={MEMBER_FIELDS_COPY.visibleTo}
                  value={field.visibility}
                  options={VISIBILITY_OPTIONS}
                  disabled={isOffline}
                  onChange={(visibility) =>
                    save({ visibility }, WORDS.changeFailed(field.label))
                  }
                />
              }
            />
            <SwitchRow
              label={MEMBER_FIELDS_COPY.required}
              checked={field.required}
              disabled={isOffline}
              onChange={(required) =>
                save({ required }, WORDS.changeFailed(field.label))
              }
            />
            <SwitchRow
              label={MEMBER_FIELDS_COPY.sensitive}
              checked={field.sensitive}
              disabled={isOffline}
              onChange={(sensitive) =>
                save({ sensitive }, WORDS.changeFailed(field.label))
              }
            />
            {field.type === "text" ? (
              <SavedNumberRow
                size="compact"
                title={MEMBER_FIELDS_COPY.maxLength}
                value={longestAnswerText(field.options?.max_length ?? null)}
                placeholder={MEMBER_FIELDS_COPY.noLimit}
                disabled={isOffline}
                check={(next) =>
                  parseMaxLength(next) === undefined
                    ? MEMBER_FIELDS_COPY.maxLengthFloor
                    : null
                }
                onSave={(next) =>
                  saveTyped(
                    {
                      options: withMaxLength(
                        field.options,
                        parseMaxLength(next) ?? null,
                      ),
                    },
                    WORDS.changeFailed(field.label),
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
        </View>
      )}
      {remove.dialog}
    </Screen>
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

/** A text field's longest answer as typed: blank is "No limit". */
function longestAnswerText(max: number | null): string {
  return max === null ? "" : String(max);
}

/**
 * A pick-one field's options, dragged into order, removed from a row's
 * menu, and "Add an option" last (web's `OptionsList`).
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
    <View style={styles.section}>
      <SectionHeader title={MEMBER_FIELDS_COPY.options} />
      <Sortable
        label={MEMBER_FIELDS_COPY.options}
        movable={!disabled && choices.length > 1}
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
          trailing:
            disabled || (keepOne && choices.length <= 1) ? undefined : (
              <IconButton
                track="members-fields: remove"
                size="base"
                symbol="close"
                label={WORDS.remove(choice)}
                onPress={() =>
                  onChange(choices.filter((entry) => entry !== choice))
                }
              />
            ),
        }))}
      >
        <AddLine
          label={MEMBER_FIELDS_COPY.addOption}
          placeholder={MEMBER_FIELDS_COPY.addOption}
          maxLength={120}
          ruled={choices.length > 0}
          disabled={disabled}
          onAdd={(typed) => {
            const next = addChoice(choices, typed);
            if (next.length === choices.length) return false;
            onChange(next);
            return true;
          }}
        />
      </Sortable>
    </View>
  );
}

/**
 * "Add a field" (web's `NewField`): the field's screen, empty, until "Add
 * field" makes it, which then opens the field in its place. Add field says
 * what is missing while it can't be pressed; Cancel with something typed
 * asks first.
 */
function NewFieldScreen() {
  const router = useRouter();
  const order = useMemberFieldOrder(() => undefined);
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
          (order.read.data ?? []).map((field) => ({ key: field.key })),
        ),
      )
      .then((made) => {
        const id = (made as { id?: string } | undefined)?.id;
        if (id) router.replace(fieldRoute(id));
        else router.back();
      })
      .catch((error: unknown) =>
        errorToast({
          line: failureLine(error, WORDS.addFieldFailed),
          track: "members-fields: add field failed",
        }),
      );
  };
  return (
    <Screen
      header={
        <Header
          lead="cancel"
          title={MEMBER_FIELDS_COPY.addField}
          onLead={() => guard.attempt(() => router.back())}
          action={
            <Button
              variant="main"
              size="base"
              label={MEMBER_FIELDS_COPY.createField}
              unmet={missing}
              pending={create.isPending}
              onPress={submit}
            />
          }
        />
      }
    >
      <View style={styles.groups}>
        <Field label={MEMBER_FIELDS_COPY.name}>
          <TextField
            autoFocus
            value={draft.label}
            maxLength={MEMBER_FIELD_LABEL_MAX_LENGTH}
            returnKeyType="done"
            onChangeText={(label) => set({ label })}
            onSubmitEditing={submit}
          />
        </Field>
        <Group>
          <Row
            size="compact"
            title={MEMBER_FIELDS_COPY.type}
            trailing={
              <Picker<CustomFieldType>
                size="chip"
                label={MEMBER_FIELDS_COPY.type}
                value={draft.type}
                options={TYPE_OPTIONS}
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
            <NumberField
              value={draft.maxLength}
              placeholder={MEMBER_FIELDS_COPY.noLimit}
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
      </View>
      {guard.dialog}
    </Screen>
  );
}
