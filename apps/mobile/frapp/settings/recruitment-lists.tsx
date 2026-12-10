import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { featurePage } from "@repo/hooks/settings-feature-page";
import type { StageDraft } from "@repo/hooks/rush-stage-drafts";
import {
  RECRUITMENT_WORDS as WORDS,
  useRecruitmentStages,
  useRecruitmentTags,
} from "@repo/hooks/recruitment-settings";
import type { RushTag } from "@repo/hooks/use-rush-pipeline";
import {
  CONTROL_WORDS,
  RUSH_STAGE_CATEGORIES,
  RUSH_STAGE_CATEGORY_LABELS,
  RUSH_STAGE_LABEL_MAX,
  RUSH_TAG_LABEL_MAX,
  type RushStageCategory,
} from "@repo/validation";
import { useConnection } from "@/lib/connection/use-connection";
import { color, space, text } from "../theme";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Field, TextField } from "../ui/field";
import { Header } from "../ui/header";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "../ui/section-header";
import { Sheet } from "../ui/sheet";
import { AddLine, Sortable } from "../ui/sortable";
import { EmptyLine, ErrorCard } from "../ui/states";
import { Switch } from "../ui/switch";
import { toast } from "../ui/toast";
import { Footnote } from "./feature-page-screen";

/**
 * Settings › Chapter › Recruitment's Stages and Tags on the phone (3F9,
 * #7451): the same lists, words and order as web's
 * `apps/web/frapp/settings/recruitment-lists.tsx`, each its own screen
 * (`&view=stages`, `&view=tags`). A row's long press or "..." renames it;
 * a tag's deletes it after a confirm.
 */

/** The page's title, which its screens go back to. */
export const RECRUITMENT_TITLE = featurePage("recruitment").title;

function tell(line: string) {
  toast({ line });
}

let added = 0;

export function StagesScreen() {
  const { isOffline } = useConnection();
  const stages = useRecruitmentStages({ tell });
  const [renaming, setRenaming] = useState<StageDraft | null>(null);
  const manage = stages.access.manage && !isOffline;
  const replace = (rowKey: string, patch: Partial<StageDraft>) =>
    stages.change(
      stages.drafts.map((draft) =>
        draft.rowKey === rowKey ? { ...draft, ...patch } : draft,
      ),
    );
  const category = (key: RushStageCategory) => {
    const own = stages.drafts.filter((draft) => draft.category === key);
    const label = RUSH_STAGE_CATEGORY_LABELS[key];
    return (
      <View key={key}>
        <SectionHeader title={label} />
        <Sortable
          label={WORDS.stagesLabel(label)}
          movable={manage && own.length > 1}
          onMove={(from, to) => {
            const moved = [...own];
            const [row] = moved.splice(from, 1);
            if (!row) return;
            moved.splice(to, 0, row);
            stages.change([
              ...stages.drafts.filter((draft) => draft.category !== key),
              ...moved,
            ]);
          }}
          rows={own.map((draft) => ({
            key: draft.rowKey,
            label: draft.label,
            title: draft.label,
            meta: draft.hidden ? WORDS.stages.hidden : undefined,
            quiet: draft.hidden,
            menu: manage
              ? [
                  {
                    label: WORDS.rename,
                    icon: "edit" as const,
                    onSelect: () => setRenaming(draft),
                  },
                ]
              : undefined,
            trailing: manage ? (
              <Switch
                label={WORDS.stages.show(draft.label)}
                checked={!draft.hidden}
                onCheckedChange={(shown) =>
                  replace(draft.rowKey, { hidden: !shown })
                }
              />
            ) : undefined,
          }))}
        >
          {manage ? (
            <AddLine
              label={WORDS.stages.newStage(label)}
              placeholder={WORDS.stages.newStage(label)}
              maxLength={RUSH_STAGE_LABEL_MAX}
              ruled={own.length > 0}
              onAdd={(typed) => {
                const name = typed.trim();
                if (!name) return false;
                stages.change([
                  ...stages.drafts,
                  {
                    rowKey: `new-${(added += 1)}`,
                    label: name,
                    category: key,
                    hidden: false,
                  },
                ]);
                return true;
              }}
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
        <Footnote>
          {stages.access.manage ? WORDS.stages.editHint : WORDS.stages.hint}
        </Footnote>
        {RUSH_STAGE_CATEGORIES.map(category)}
        {stages.problem ? (
          <Text accessibilityRole="alert" style={styles.problem}>
            {stages.problem}
          </Text>
        ) : null}
        {stages.access.manage ? null : <Footnote>{WORDS.cantChange}</Footnote>}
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
      <NameSheet
        open={renaming !== null}
        title={WORDS.renameStage}
        value={renaming?.label ?? ""}
        maxLength={RUSH_STAGE_LABEL_MAX}
        onClose={() => setRenaming(null)}
        onSave={(name) => {
          if (renaming) replace(renaming.rowKey, { label: name });
          setRenaming(null);
        }}
      />
    </Screen>
  );
}

export function TagsScreen() {
  const { isOffline } = useConnection();
  const tags = useRecruitmentTags({ tell });
  const [renaming, setRenaming] = useState<RushTag | null>(null);
  const [deleting, setDeleting] = useState<RushTag | null>(null);
  const manage = tags.access.manage;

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
        <Footnote>{WORDS.tags.hint}</Footnote>
        {tags.tags.length === 0 && !manage ? (
          <EmptyLine line={WORDS.tags.none} />
        ) : (
          <Group>
            {tags.tags.map((tag) => (
              <Row
                key={tag.id}
                size="base"
                title={tag.label}
                menu={
                  manage
                    ? [
                        {
                          label: WORDS.rename,
                          icon: "edit",
                          disabled: isOffline,
                          onSelect: () => setRenaming(tag),
                        },
                        {
                          label: WORDS.tags.deleteAction,
                          icon: "delete",
                          danger: true,
                          disabled: isOffline,
                          onSelect: () => setDeleting(tag),
                        },
                      ]
                    : undefined
                }
              />
            ))}
            {manage && !tags.full ? (
              <AddLine
                label={WORDS.tags.add}
                placeholder={WORDS.tags.add}
                maxLength={RUSH_TAG_LABEL_MAX}
                disabled={isOffline}
                ruled={tags.tags.length > 0}
                onAdd={(typed) => {
                  if (!typed.trim()) return false;
                  void tags.add(typed);
                  return true;
                }}
              />
            ) : null}
          </Group>
        )}
        {manage && tags.full ? <Footnote>{WORDS.tagsFull}</Footnote> : null}
        {manage ? null : <Footnote>{WORDS.cantChange}</Footnote>}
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
      <NameSheet
        open={renaming !== null}
        title={WORDS.renameTag}
        value={renaming?.label ?? ""}
        maxLength={RUSH_TAG_LABEL_MAX}
        onClose={() => setRenaming(null)}
        onSave={(name) => {
          if (renaming) void tags.rename(renaming, name);
          setRenaming(null);
        }}
      />
      <Dialog
        open={deleting !== null}
        title={deleting ? WORDS.tags.deleteTitle(deleting.label) : ""}
        line={WORDS.tags.deleteBody}
        onClose={() => setDeleting(null)}
        actions={
          <>
            <Button
              variant="quiet"
              size="base"
              label={CONTROL_WORDS.cancel}
              onPress={() => setDeleting(null)}
            />
            <Button
              variant="danger"
              size="base"
              label={WORDS.tags.deleteAction}
              pending={tags.pending}
              unmet={isOffline ? WORDS.offline : null}
              onPress={() => {
                if (!deleting) return;
                void tags.remove(deleting).then(() => setDeleting(null));
              }}
            />
          </>
        }
      />
    </Screen>
  );
}

/** A name typed in a sheet: a stage's or a tag's. */
function NameSheet({
  open,
  title,
  value,
  maxLength,
  onClose,
  onSave,
}: {
  open: boolean;
  title: string;
  value: string;
  maxLength: number;
  onClose: () => void;
  onSave: (name: string) => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      {open ? (
        <NameForm value={value} maxLength={maxLength} onSave={onSave} />
      ) : null}
    </Sheet>
  );
}

function NameForm({
  value,
  maxLength,
  onSave,
}: {
  value: string;
  maxLength: number;
  onSave: (name: string) => void;
}) {
  const [name, setName] = useState(value);
  const trimmed = name.trim();
  const save = () => {
    if (trimmed) onSave(trimmed);
  };
  return (
    <View style={styles.form}>
      <Field label={WORDS.name}>
        <TextField
          size="base"
          autoFocus
          value={name}
          maxLength={maxLength}
          onChangeText={setName}
          onSubmitEditing={save}
          returnKeyType="done"
        />
      </Field>
      <Button
        variant="main"
        label={WORDS.save}
        unmet={trimmed ? null : WORDS.nameMissing}
        onPress={save}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space[4] },
  form: { gap: space[3] },
  problem: {
    ...text("meta"),
    color: color.bad,
    paddingHorizontal: space[1],
  },
});
