import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { featurePage } from "@repo/hooks/settings-feature-page";
import {
  stageListEdits,
  renameStageLabel,
  stageRow,
  tagMenuEntries,
  typedAdder,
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
  RUSH_STAGE_CATEGORIES,
  RUSH_STAGE_CATEGORY_LABELS,
  RUSH_STAGE_LABEL_MAX,
  RUSH_TAG_LABEL_MAX,
  type RushStageCategory,
} from "@repo/validation";
import { useConnection } from "@/lib/connection/use-connection";
import { space } from "@repo/theme/phone";
import { Button, IconButton } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { EmptyPlace } from "../ui/empty-place";
import { Field, TextField } from "../ui/field";
import { Header } from "../ui/header";
import { Group, Row, GroupNote } from "../ui/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "../ui/section-header";
import { Sheet } from "../ui/sheet";
import { AddLine, Sortable } from "../ui/sortable";
import { ErrorCard } from "../ui/states";
import { Switch } from "../ui/switch";
import { tellAs } from "../ui/toast";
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
  const edits = stageListEdits(stages.drafts, stages.change);
  const { setRenaming, nameEditor } = useStageRename(edits.replace);
  const manage = stages.access.manage && !isOffline;
  const category = (key: RushStageCategory) => {
    const own = edits.inCategory(key);
    const label = RUSH_STAGE_CATEGORY_LABELS[key];
    return (
      <View key={key}>
        <SectionHeader title={label} />
        <Sortable
          label={WORDS.stagesLabel(label)}
          movable={manage && own.length > 1}
          onMove={(from, to) => edits.move(key, from, to)}
          rows={own.map((draft) => ({
            ...stageRow(draft),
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
        >
          {manage ? (
            <AddLine
              label={WORDS.stages.newStage(label)}
              placeholder={WORDS.stages.newStage(label)}
              maxLength={RUSH_STAGE_LABEL_MAX}
              ruled={own.length > 0}
              onAdd={(typed) => edits.add(key, typed)}
            />
          ) : null}
        </Sortable>
      </View>
    );
  };

  let body = null;
  if (stages.pipeline.isError) {
    body = (
      <ErrorCard
        title={WORDS.stages.loadFailed}
        error={stages.pipeline.error}
        onRetry={() => void stages.pipeline.refetch()}
      />
    );
  } else if (!stages.pipeline.isPending) {
    body = (
      <View style={styles.stack}>
        {stages.access.manage ? null : <ReadOnlyLine why={WORDS.cantChange} />}
        <GroupNote>
          {stages.access.manage ? WORDS.stages.editHint : WORDS.stages.hint}
        </GroupNote>
        {RUSH_STAGE_CATEGORIES.map(category)}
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
      header={
        <Header
          lead="back"
          backTo={RECRUITMENT_TITLE}
          title={WORDS.stages.title}
        />
      }
    >
      {body}
      <NameSheet {...nameEditor} />
    </Screen>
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
        <GroupNote>{WORDS.tags.hint}</GroupNote>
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
                ruled={tags.tags.length > 0}
                onAdd={typedAdder(tags.add)}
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
      header={
        <Header
          lead="back"
          backTo={RECRUITMENT_TITLE}
          title={WORDS.tags.title}
        />
      }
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
}: Omit<NameEditorProps, "open">) {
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
    </Sheet>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space[4] },
  stageTools: { flexDirection: "row", alignItems: "center", gap: space[2] },
});
