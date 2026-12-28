import { useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { featurePage } from "@repo/hooks/settings-feature-page";
import {
  NEW_STAGE_AFTER,
  stageListEdits,
  renameStageLabel,
  stagePlaces,
  stageRows,
  tagMenuEntries,
  useStageRename,
  useTagEditing,
  type NameEditorProps,
} from "@repo/hooks/recruitment-lists-model";
import {
  RECRUITMENT_WORDS as WORDS,
  useRecruitmentStages,
  useRecruitmentTags,
} from "@repo/hooks/recruitment-settings";
import {
  CONTROL_WORDS,
  OFFLINE_WORD,
  RUSH_STAGE_LABEL_MAX,
  RUSH_TAG_LABEL_MAX,
  type RushStageCategory,
} from "@repo/validation";
import { useConnection } from "@/lib/connection/use-connection";
import { space } from "@repo/theme/phone";
import { KindBar } from "@repo/ui/phone/kind-mark";
import { Button } from "@repo/ui/phone/button";
import { IconButton } from "@repo/ui/phone/icon-button";
import { Dialog } from "@repo/ui/phone/dialog";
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
import { Switch } from "@repo/ui/phone/switch";
import { tellAs } from "@repo/ui/phone/toast";
import { ReadOnlyLine } from "./chapter-profile-field";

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

export function StagesScreen() {
  const { isOffline } = useConnection();
  const stages = useRecruitmentStages({ tell });
  const edits = stageListEdits(stages.drafts, stages.change, tell);
  const { setRenaming, nameEditor } = useStageRename(edits.replace);
  const [adding, setAdding] = useState(false);
  const loaded = !stages.pipeline.isPending && !stages.pipeline.isError;
  const manage = stages.access.manage && !isOffline;
  const rows = stageRows(stages.drafts);

  let body = null;
  if (stages.pipeline.isError) {
    body = (
      <ErrorCard
        title={WORDS.stages.loadFailed}
        error={stages.pipeline.error}
        onRetry={() => void stages.pipeline.refetch()}
      />
    );
  } else if (loaded) {
    body = (
      <View style={styles.stack}>
        {stages.access.manage ? null : <ReadOnlyLine why={WORDS.cantChange} />}
        <Sortable
          label={WORDS.stages.title}
          movable={manage && rows.some(({ row }) => !row.fixed)}
          onMove={edits.move}
          rows={rows.map(({ draft, colour, row }) => ({
            ...row,
            lead: <KindBar color={colour} />,
            trailing: manage ? (
              <View style={styles.stageTools}>
                <IconButton
                  track="recruitment-lists: rename stage label"
                  size="small"
                  symbol="edit"
                  label={renameStageLabel(draft.label)}
                  onPress={() => setRenaming(draft)}
                />
                <Switch
                  track="recruitment-lists: show"
                  label={WORDS.stages.show(draft.label)}
                  checked={!draft.hidden}
                  onCheckedChange={(shown) =>
                    edits.replace(draft.rowKey, { hidden: !shown })
                  }
                />
              </View>
            ) : undefined,
          }))}
        />
        {stages.problem ? (
          <GroupNote tone="bad" alert>
            {stages.problem}
          </GroupNote>
        ) : null}
      </View>
    );
  }
  return (
    <Screen
      bar={{
        backTo: RECRUITMENT_TITLE,
        main:
          loaded && stages.access.manage
            ? {
                label: WORDS.stages.newStage,
                symbol: "plus",
                unmet: isOffline ? OFFLINE_WORD : null,
                onPress: () => setAdding(true),
              }
            : undefined,
      }}
      header={<Header title={WORDS.stages.title} />}
    >
      {body}
      <NameSheet {...nameEditor} />
      {adding ? (
        <NewStage
          places={stagePlaces(stages.drafts)}
          onClose={() => setAdding(false)}
          onAdd={edits.add}
        />
      ) : null}
    </Screen>
  );
}

/** A new stage: its name, and the one it goes after. */
function NewStage({
  places,
  onClose,
  onAdd,
}: {
  places: ReturnType<typeof stagePlaces>;
  onClose: () => void;
  onAdd: (category: RushStageCategory, name: string) => void;
}) {
  const [after, setAfter] = useState(NEW_STAGE_AFTER);
  return (
    <NameForm
      title={WORDS.stages.newStage}
      value=""
      maxLength={RUSH_STAGE_LABEL_MAX}
      onClose={onClose}
      onSave={(name) => {
        onAdd(after, name);
        onClose();
      }}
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
  const tags = useRecruitmentTags({ tell });
  const { setRenaming, nameEditor, deleting, setDeleting, confirmDelete } =
    useTagEditing(tags);
  // The empty list's button puts the line to type the first tag in its place.
  const [adding, setAdding] = useState(false);
  const manage = tags.access.manage;
  const none = tags.tags.length === 0 && !adding;

  let body = null;
  if (tags.pipeline.isError) {
    body = (
      <ErrorCard
        title={WORDS.tags.loadFailed}
        error={tags.pipeline.error}
        onRetry={() => void tags.pipeline.refetch()}
      />
    );
  } else if (!tags.pipeline.isPending) {
    body = (
      <View style={styles.stack}>
        {manage ? null : <ReadOnlyLine why={WORDS.cantChange} />}
        {none ? (
          <Group>
            <EmptyPlace
              place="tags"
              onAdd={manage ? () => setAdding(true) : undefined}
              unmet={isOffline ? OFFLINE_WORD : null}
            />
          </Group>
        ) : (
          <Group>
            {tags.tags.map((tag) => (
              <Row
                key={tag.id}
                size="base"
                title={tag.label}
                menu={
                  manage
                    ? tagMenuEntries(tag, {
                        offline: isOffline,
                        icons: {
                          rename: "edit" as const,
                          delete: "delete" as const,
                        },
                        onRename: setRenaming,
                        onDelete: setDeleting,
                      })
                    : undefined
                }
              />
            ))}
            {manage && !tags.full ? (
              <AddLine
                autoFocus={adding}
                label={WORDS.tags.add}
                placeholder={WORDS.tags.add}
                maxLength={RUSH_TAG_LABEL_MAX}
                disabled={isOffline}
                ruled={false}
                onAdd={tags.add}
              />
            ) : null}
          </Group>
        )}
        {manage && tags.full ? <GroupNote>{WORDS.tagsFull}</GroupNote> : null}
      </View>
    );
  }
  return (
    <Screen
      bar={{ backTo: RECRUITMENT_TITLE }}
      header={<Header title={WORDS.tags.title} />}
    >
      {body}
      <NameSheet {...nameEditor} />
      <Dialog
        track="recruitment-lists: delete title"
        open={deleting !== null}
        title={deleting ? WORDS.tags.deleteTitle(deleting.label) : ""}
        line={WORDS.tags.deleteBody}
        onClose={() => setDeleting(null)}
        actions={
          <>
            <Button
              variant="quiet"
              label={CONTROL_WORDS.cancel}
              onPress={() => setDeleting(null)}
            />
            <Button
              variant="danger"
              label={WORDS.tags.deleteAction}
              pending={tags.pending}
              unmet={isOffline ? OFFLINE_WORD : null}
              onPress={confirmDelete}
            />
          </>
        }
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
  const [name, setName] = useState(value);
  const trimmed = name.trim();
  const save = () => {
    if (trimmed) onSave(trimmed);
  };
  return (
    <Sheet
      track="recruitment-lists: title"
      open
      onClose={onClose}
      title={title}
      changed={name !== value}
      commit={{
        label: WORDS.save,
        unmet: trimmed ? null : WORDS.nameMissing,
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
