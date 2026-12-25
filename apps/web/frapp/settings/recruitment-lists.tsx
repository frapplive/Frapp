"use client";

import { useState, type ReactNode } from "react";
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
import { useNetwork } from "@/lib/providers/network-provider";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { EmptyPlace } from "../ui/empty-place";
import { Field, TextField } from "../ui/field";
import { IconButton } from "../ui/icon-button";
import { MoreMenu } from "../ui/menu";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { AddLine, Sortable } from "../ui/sortable";
import { ErrorCard, SkeletonRow } from "../ui/states";
import { Switch } from "../ui/switch";
import { S } from "../ui/symbol";
import { tellAs } from "../ui/toast";
import { ReadOnlyLine } from "./chapter-profile-field";

/**
 * Settings › Chapter › Recruitment's Stages and Tags views on web (3F9,
 * #7451), today's editors moved over. Stages: grouped by the six fixed
 * categories, each renamed, shown or hidden on the board, and dragged into
 * order within its category; every change sends the whole list once it
 * passes the API's own check. Tags: by name, renamed, deleted after a
 * confirm, added at the foot. `rush:manage` changes them. The phone's are
 * `apps/mobile/frapp/settings/recruitment-lists.tsx`.
 */
const tell = tellAs("recruitment-lists: line");

/** A section's footnote, under its group. */
export function Footnote({ children }: { children: ReactNode }) {
  return (
    <p className="fr:m-0 fr:px-1 fr:text-meta fr:text-text-muted">{children}</p>
  );
}

function Loading() {
  return (
    <Group>
      <SkeletonRow lead="none" />
      <SkeletonRow lead="none" />
      <SkeletonRow lead="none" />
    </Group>
  );
}

export function StagesView() {
  const { isOffline } = useNetwork();
  const stages = useRecruitmentStages({ tell });
  const edits = stageListEdits(stages.drafts, stages.change);
  const { setRenaming, nameEditor } = useStageRename(edits.replace);
  if (stages.pipeline.isPending) return <Loading />;
  if (stages.pipeline.isError) {
    return (
      <ErrorCard
        title={WORDS.stages.loadFailed}
        error={stages.pipeline.error}
        onRetry={() => void stages.pipeline.refetch()}
        retrying={stages.pipeline.isFetching}
      />
    );
  }
  const manage = stages.access.manage && !isOffline;
  const category = (key: RushStageCategory) => {
    const own = edits.inCategory(key);
    const label = RUSH_STAGE_CATEGORY_LABELS[key];
    return (
      <section key={key} className="fr:flex fr:flex-col fr:gap-1">
        <SectionHeader title={label} />
        <Sortable
          label={WORDS.stagesLabel(label)}
          movable={manage && own.length > 1}
          onMove={(from, to) => edits.move(key, from, to)}
          rows={own.map((draft) => ({
            ...stageRow(draft),
            trailing: manage ? (
              <span className="fr:inline-flex fr:items-center fr:gap-2">
                <IconButton
                  track="recruitment-lists: rename stage label"
                  size="small"
                  label={renameStageLabel(draft.label)}
                  onClick={() => setRenaming(draft)}
                >
                  <S.edit aria-hidden="true" />
                </IconButton>
                <Switch
                  track="recruitment-lists: show"
                  label={WORDS.stages.show(draft.label)}
                  checked={!draft.hidden}
                  onCheckedChange={(shown) =>
                    edits.replace(draft.rowKey, { hidden: !shown })
                  }
                />
              </span>
            ) : undefined,
          }))}
        >
          {manage ? (
            <AddLine
              label={WORDS.stages.newStage(label)}
              placeholder={WORDS.stages.newStage(label)}
              maxLength={RUSH_STAGE_LABEL_MAX}
              gripSpace={own.length > 1}
              onAdd={(typed) => edits.add(key, typed)}
            />
          ) : null}
        </Sortable>
      </section>
    );
  };
  return (
    <div className="fr:flex fr:flex-col fr:gap-4">
      {stages.access.manage ? null : <ReadOnlyLine why={WORDS.cantChange} />}
      <Footnote>
        {stages.access.manage ? WORDS.stages.editHint : WORDS.stages.hint}
      </Footnote>
      {RUSH_STAGE_CATEGORIES.map(category)}
      {stages.problem ? (
        <p role="alert" className="fr:m-0 fr:px-1 fr:text-meta fr:text-bad">
          {stages.problem}
        </p>
      ) : null}
      <NameDialog {...nameEditor} />
    </div>
  );
}

export function TagsView() {
  const { isOffline } = useNetwork();
  const tags = useRecruitmentTags({ tell });
  const { setRenaming, nameEditor, deleting, setDeleting, confirmDelete } =
    useTagEditing(tags);
  // The empty list's button puts the line to type the first tag in its place.
  const [adding, setAdding] = useState(false);
  if (tags.pipeline.isPending) return <Loading />;
  if (tags.pipeline.isError) {
    return (
      <ErrorCard
        title={WORDS.tags.loadFailed}
        error={tags.pipeline.error}
        onRetry={() => void tags.pipeline.refetch()}
        retrying={tags.pipeline.isFetching}
      />
    );
  }
  const manage = tags.access.manage;
  const none = tags.tags.length === 0 && !adding;
  return (
    <div className="fr:flex fr:flex-col fr:gap-2">
      {manage ? null : <ReadOnlyLine why={WORDS.cantChange} />}
      <Footnote>{WORDS.tags.hint}</Footnote>
      <Group>
        {none ? (
          <EmptyPlace
            place="tags"
            onAdd={manage ? () => setAdding(true) : undefined}
            unmet={isOffline ? OFFLINE_WORD : null}
          />
        ) : null}
        {tags.tags.map((tag) => (
          <Row
            key={tag.id}
            title={tag.label}
            trailing={
              manage ? (
                <MoreMenu
                  size="small"
                  label={WORDS.moreFor(tag.label)}
                  entries={tagMenuEntries(tag, {
                    offline: isOffline,
                    icons: { rename: <S.edit />, delete: <S.delete /> },
                    onRename: setRenaming,
                    onDelete: setDeleting,
                  })}
                />
              ) : undefined
            }
          />
        ))}
        {manage && !tags.full && !none ? (
          <AddLine
            autoFocus={adding}
            label={WORDS.tags.add}
            placeholder={WORDS.tags.add}
            maxLength={RUSH_TAG_LABEL_MAX}
            disabled={isOffline}
            onAdd={typedAdder(tags.add)}
          />
        ) : null}
      </Group>
      {manage && tags.full ? <Footnote>{WORDS.tagsFull}</Footnote> : null}
      <NameDialog {...nameEditor} />
      <Dialog
        track="recruitment-lists: delete title"
        open={deleting !== null}
        onOpenChange={(open) => (open ? undefined : setDeleting(null))}
        title={deleting ? WORDS.tags.deleteTitle(deleting.label) : ""}
        line={WORDS.tags.deleteBody}
        actions={
          <>
            <Button variant="quiet" onClick={() => setDeleting(null)}>
              {CONTROL_WORDS.cancel}
            </Button>
            <Button
              variant="danger"
              pending={tags.pending}
              unmet={isOffline ? OFFLINE_WORD : null}
              onClick={confirmDelete}
            >
              {WORDS.tags.deleteAction}
            </Button>
          </>
        }
      />
    </div>
  );
}

/** A name typed in a dialog: a stage's or a tag's. */
function NameDialog({
  open,
  title,
  value,
  maxLength,
  onClose,
  onSave,
}: NameEditorProps) {
  return (
    <Dialog
      track="recruitment-lists: title"
      open={open}
      onOpenChange={(next) => (next ? undefined : onClose())}
      title={title}
    >
      {open ? (
        <NameForm
          value={value}
          maxLength={maxLength}
          onClose={onClose}
          onSave={onSave}
        />
      ) : null}
    </Dialog>
  );
}

function NameForm({
  value,
  maxLength,
  onClose,
  onSave,
}: {
  value: string;
  maxLength: number;
  onClose: () => void;
  onSave: (name: string) => void;
}) {
  const [name, setName] = useState(value);
  const trimmed = name.trim();
  return (
    <form
      className="fr:flex fr:flex-col fr:gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (trimmed) onSave(trimmed);
      }}
    >
      <Field label={WORDS.name}>
        <TextField
          size="base"
          autoFocus
          value={name}
          maxLength={maxLength}
          onChange={(event) => setName(event.target.value)}
        />
      </Field>
      <div className="fr:flex fr:items-center fr:justify-end fr:gap-2">
        <Button variant="quiet" onClick={onClose}>
          {CONTROL_WORDS.cancel}
        </Button>
        <Button
          type="submit"
          variant="main"
          unmet={trimmed ? null : WORDS.nameMissing}
        >
          {WORDS.save}
        </Button>
      </div>
    </form>
  );
}
