import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { featurePage } from "@repo/hooks/settings-feature-page";
import {
  useNameForm,
  useNewStageForm,
  useStagesList,
  useTagsList,
  type NameEditorProps,
} from "@repo/hooks/recruitment-lists-model";
import { RECRUITMENT_WORDS as WORDS } from "@repo/hooks/recruitment-settings";
import {
  RUSH_STAGE_LABEL_MAX,
  RUSH_TAG_LABEL_MAX,
  type RushStageCategory,
} from "@repo/validation";
import { useConnection } from "@/lib/connection/use-connection";
import { space } from "@repo/theme/phone";
import { KindBar } from "@repo/ui/phone/kind-mark";
import { IconButton } from "@repo/ui/phone/icon-button";
import { EmptyPlace } from "@repo/ui/phone/empty-place";
import { Field, TextField } from "@repo/ui/phone/field";
import { Header } from "../ui/header";
import { Picker } from "@repo/ui/phone/picker";
import { Group, GroupNote } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { Screen } from "../ui/screen";
import { Sheet } from "@repo/ui/phone/sheet";
import { AddLine } from "@repo/ui/phone/add-line";
import { Sortable } from "@repo/ui/phone/sortable";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/phone/skeleton";
import { Switch } from "@repo/ui/phone/switch";
import { tellAs } from "@repo/ui/phone/toast";
import { ReadOnlyLine } from "./chapter-profile-field";
import { ConfirmDelete } from "./roles-parts";

/**
 * Settings › Chapter › Recruitment's Stages and Tags on the phone (3F9,
 * #7451): the same lists, words and order as web's
 * `apps/web/frapp/settings/recruitment-lists.tsx`, each its own screen
 * (`&view=stages`, `&view=tags`). A row's long press or "..." renames it;
 * a tag's deletes it after a confirm.
 */

/** The page's title, which its screens go back to. */
export const RECRUITMENT_TITLE = featurePage("recruitment").title;

const tell = tellAs("recruitment-lists: line");

/** The rows of one of Recruitment's tools while they are read. */
export function ToolLoading({ label }: { label: string }) {
  return (
    <Skeleton label={label}>
      <Group>
        <SkeletonRow lead="none" size="base" />
        <SkeletonRow lead="none" size="base" />
        <SkeletonRow lead="none" size="base" />
      </Group>
    </Skeleton>
  );
}

export function StagesScreen() {
  const { isOffline } = useConnection();
  const stages = useStagesList({ tell, isOffline });
  const { shows, failed, newStage } = stages;
  return (
    <Screen
      bar={{
        backTo: RECRUITMENT_TITLE,
        main:
          shows === "read" && stages.canManage
            ? {
                label: WORDS.stages.newStage,
                symbol: "plus",
                unmet: newStage.unmet,
                onPress: () => newStage.setOpen(true),
              }
            : undefined,
      }}
      header={<Header title={WORDS.stages.title} />}
    >
      <View style={styles.stack}>
        {failed ? <ErrorCard {...failed} /> : null}
        {shows === "loading" ? (
          <ToolLoading label={WORDS.stages.loading} />
        ) : shows ? (
          <>
            {stages.canManage ? null : <ReadOnlyLine why={WORDS.cantChange} />}
            <Sortable
              label={WORDS.stages.title}
              movable={stages.movable}
              onMove={stages.move}
              rows={stages.rows.map(({ colour, row, rename, shown }) => ({
                ...row,
                lead: <KindBar color={colour} />,
                trailing: stages.editable ? (
                  <View style={styles.stageTools}>
                    <IconButton
                      track="recruitment-lists: rename stage label"
                      size="small"
                      symbol="edit"
                      label={rename.label}
                      onPress={rename.open}
                    />
                    <Switch
                      track="recruitment-lists: show"
                      label={shown.label}
                      checked={shown.checked}
                      onCheckedChange={shown.change}
                    />
                  </View>
                ) : undefined,
              }))}
            />
          </>
        ) : null}
        {stages.problem ? (
          <GroupNote tone="bad" alert>
            {stages.problem}
          </GroupNote>
        ) : null}
      </View>
      <NameSheet {...stages.nameEditor} />
      {newStage.open ? (
        <NewStage
          places={newStage.places}
          onClose={() => newStage.setOpen(false)}
          onAdd={newStage.add}
        />
      ) : null}
    </Screen>
  );
}

type NewStageProps = {
  places: ReturnType<typeof useStagesList>["newStage"]["places"];
} & Parameters<typeof useNewStageForm>[0];

/** A new stage: its name, and the one it goes after. */
function NewStage({ places, onClose, onAdd }: NewStageProps) {
  const { after, setAfter, onSave } = useNewStageForm({ onAdd, onClose });
  return (
    <NameForm
      title={WORDS.stages.newStage}
      value=""
      maxLength={RUSH_STAGE_LABEL_MAX}
      onClose={onClose}
      onSave={onSave}
    >
      <Group>
        <Row
          size="base"
          title={WORDS.stages.goesAfter}
          trailing={
            <Picker<RushStageCategory>
              size="small"
              label={WORDS.stages.goesAfter}
              value={after}
              options={places}
              onChange={setAfter}
            />
          }
        />
      </Group>
    </NameForm>
  );
}

export function TagsScreen() {
  const { isOffline } = useConnection();
  const list = useTagsList({ tell, isOffline });
  const { shows, failed, deletion } = list;
  return (
    <Screen
      bar={{ backTo: RECRUITMENT_TITLE }}
      header={<Header title={WORDS.tags.title} />}
    >
      <View style={styles.stack}>
        {failed ? <ErrorCard {...failed} /> : null}
        {shows === "loading" ? (
          <ToolLoading label={WORDS.tags.loading} />
        ) : shows ? (
          <>
            {list.canManage ? null : <ReadOnlyLine why={WORDS.cantChange} />}
            <Group>
              {list.empty ? <EmptyPlace place="tags" {...list.empty} /> : null}
              {list.tags.map((tag) => (
                <Row
                  key={tag.id}
                  size="base"
                  title={tag.label}
                  menu={list.canManage ? list.menuOf(tag) : undefined}
                />
              ))}
              {list.addLine ? (
                <AddLine
                  label={WORDS.tags.add}
                  placeholder={WORDS.tags.add}
                  maxLength={RUSH_TAG_LABEL_MAX}
                  ruled={false}
                  {...list.addLine}
                />
              ) : null}
            </Group>
            {list.full ? <GroupNote>{WORDS.tagsFull}</GroupNote> : null}
          </>
        ) : null}
      </View>
      <NameSheet {...list.nameEditor} />
      <ConfirmDelete
        track="recruitment-lists: delete title"
        open={deletion.open}
        onClose={deletion.cancel}
        words={deletion.words}
        unmet={deletion.unmet}
        pending={deletion.pending}
        onConfirm={deletion.confirm}
      />
    </Screen>
  );
}

/**
 * A name typed in a sheet: a stage's or a tag's. Mounted only while open,
 * so each opening starts from the name it was given.
 */
function NameSheet({ open, ...form }: NameEditorProps) {
  return open ? <NameForm {...form} /> : null;
}

function NameForm({
  title,
  value,
  maxLength,
  onClose,
  onSave,
  children,
}: Omit<NameEditorProps, "open"> & {
  /** What else there is to say of it, under its name. */
  children?: ReactNode;
}) {
  const { name, setName, changed, unmet, save } = useNameForm({
    value,
    onSave,
  });
  return (
    <Sheet
      track="recruitment-lists: title"
      open
      onClose={onClose}
      title={title}
      changed={changed}
      commit={{
        label: WORDS.save,
        unmet,
        onPress: save,
      }}
    >
      <View style={styles.stack}>
        <Field label={WORDS.name}>
          <TextField
            autoFocus
            value={name}
            maxLength={maxLength}
            onChangeText={setName}
            onSubmitEditing={save}
            returnKeyType="done"
          />
        </Field>
        {children}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space[4] },
  stageTools: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    // With the list's own, the inset a row's switch has everywhere.
    paddingRight: space[2.5],
  },
});
