import { View } from "react-native";
import { useRouter } from "expo-router";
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
import { useMemberFieldOrder } from "@repo/hooks/members-settings";
import {
  CONTROL_WORDS,
  MEMBER_FIELD_LABEL_MAX_LENGTH,
  MEMBER_FIELD_TYPE_LABEL,
  MEMBER_FIELDS_COPY,
  type ChapterCustomField,
  type CustomFieldType,
  type CustomFieldVisibility,
} from "@repo/validation";
import { useConnection } from "@/lib/connection/use-connection";
import { settingsPageRoute } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { Button, IconButton } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Field, TextField } from "../ui/field";
import { LockedValue } from "../ui/locked";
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
import { SavedField, SavedNumberRow } from "./saved-field";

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
  const order = useMemberFieldList({ errorToast });
  const remove = useDeleteField(() => undefined);
  const { isOffline } = useConnection();
  const chatOnly = useChatOnly();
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
            movable={!isOffline && !chatOnly && order.fields.length > 1}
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
              meta: memberFieldMeta(field),
              // Its one action is a button, not a one-item menu (#7900).
              trailing:
                isOffline || chatOnly ? undefined : (
                  <IconButton
                    track="members-fields: delete field"
                    size="small"
                    symbol="delete"
                    label={`${MEMBER_FIELDS_COPY.deleteField}: ${field.label}`}
                    onPress={() => remove.ask(field)}
                  />
                ),
            }))}
          >
            {chatOnly ? null : (
              <Row
                size="compact"
                lead={
                  <Symbol name="plus" size="small" tint={color.textMuted} />
                }
                title={MEMBER_FIELDS_COPY.addField}
                onOpen={() => open(fieldRoute(NEW_FIELD))}
              />
            )}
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
        onClose={close}
        title={words.title}
        line={words.body}
        actions={
          <>
            <Button
              variant="quiet"
              label={CONTROL_WORDS.cancel}
              onPress={close}
            />
            <Button
              track="members-fields: words action"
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

/** One field's screen: its rows (`FieldEditor`), with Delete in the header. */
function FieldScreen({ id }: { id: string }) {
  const chatOnly = useChatOnly();
  const router = useRouter();
  const order = useMemberFieldOrder(() => undefined);
  const remove = useDeleteField(() => router.back());
  const read = order.read;
  const field = read.data?.find((entry) => entry.id === id);
  // Delete is the field's one action: a button, not a one-item menu (#7900).
  const deleteButton =
    field && !chatOnly ? (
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
        <FieldEditor field={field} />
      )}
      {remove.dialog}
    </Screen>
  );
}

/** One field, each row saved the moment it changes (web's `FieldEditor`). */
function FieldEditor({ field }: { field: ChapterCustomField }) {
  const refuseOffline = useRefuseOffline();
  const { isOffline } = useConnection();
  const chatOnly = useChatOnly();
  const edit = useMemberFieldEditor(field, {
    errorToast,
    refuseOffline,
    isOffline,
  });
  return (
    <View style={styles.groups}>
      <SavedField
        label={MEMBER_FIELDS_COPY.name}
        value={field.label}
        required
        maxLength={MEMBER_FIELD_LABEL_MAX_LENGTH}
        disabled={isOffline}
        onSave={edit.rename}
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
                size="small"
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
            disabled={isOffline}
            check={edit.checkMaxLength}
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
    </View>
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

/**
 * A pick-one field's options, dragged into order, removed with a row's
 * button, and "Add an option" last (web's `OptionsList`).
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
    <View style={styles.section}>
      <SectionHeader title={MEMBER_FIELDS_COPY.options} />
      <Sortable
        label={MEMBER_FIELDS_COPY.options}
        movable={list.movable}
        onMove={list.move}
        rows={choices.map((choice) => ({
          key: choice,
          label: choice,
          title: choice,
          trailing: list.removable ? (
            <IconButton
              track="members-fields: remove"
              size="small"
              symbol="close"
              label={WORDS.remove(choice)}
              onPress={() => list.remove(choice)}
            />
          ) : undefined,
        }))}
      >
        <AddLine
          label={MEMBER_FIELDS_COPY.addOption}
          placeholder={MEMBER_FIELDS_COPY.addOption}
          maxLength={MEMBER_FIELD_CHOICE_MAX_LENGTH}
          ruled={choices.length > 0}
          disabled={disabled}
          onAdd={list.add}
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
  const refuseOffline = useRefuseOffline();
  const { draft, set, setType, missing, changed, pending, submit } =
    useNewMemberField({
      existing: order.read.data ?? [],
      errorToast,
      refuseOffline,
      onCreated: (id) => router.replace(fieldRoute(id)),
      onUnnamed: () => router.back(),
    });
  const guard = useUnsavedGuard({ changed });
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
              label={MEMBER_FIELDS_COPY.createField}
              unmet={missing}
              pending={pending}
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
                size="small"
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
                size="small"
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
