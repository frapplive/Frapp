"use client";

import { useState, type ReactNode } from "react";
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
import { KindBar } from "@repo/ui/web/kind-mark";
import { useNetwork } from "@/lib/providers/network-provider";
import { Button } from "@repo/ui/web/button";
import { Dialog } from "@repo/ui/web/dialog";
import { EmptyPlace } from "@repo/ui/web/empty-place";
import { Field, TextField } from "@repo/ui/web/field";
import { IconButton } from "@repo/ui/web/icon-button";
import { MoreMenu } from "@repo/ui/web/menu";
import { Picker } from "@repo/ui/web/picker";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";
import { AddLine } from "@repo/ui/web/add-line";
import { Sortable } from "@repo/ui/web/sortable";
import { ErrorCard } from "@repo/ui/web/error-card";
import { SkeletonRow } from "@repo/ui/web/skeleton";
import { Switch } from "@repo/ui/web/switch";
import { tellAs } from "@repo/ui/web/toast";
import { ReadOnlyLine } from "./chapter-profile-field";

/**
 * Settings › Chapter › Recruitment's Stages and Tags views on web (3F9,
 * #7451). Stages: one list in the board's order, each in its color, renamed,
 * shown or hidden on the board, and dragged among the ones of its kind;
 * every change sends the whole list once it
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
  const edits = stageListEdits(stages.drafts, stages.change, tell);
  const { setRenaming, nameEditor } = useStageRename(edits.replace);
  const [adding, setAdding] = useState(false);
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
  const rows = stageRows(stages.drafts);
  return (
    <div className="fr:flex fr:flex-col fr:gap-3">
      {stages.access.manage ? (
        <div>
          <Button
            label={WORDS.stages.newStage}
            symbol="plus"
            onClick={() => setAdding(true)}
            unmet={isOffline ? OFFLINE_WORD : undefined}
          />
        </div>
      ) : (
        <ReadOnlyLine why={WORDS.cantChange} />
      )}
      <Sortable
        label={WORDS.stages.title}
        movable={manage && rows.some(({ row }) => !row.fixed)}
        onMove={edits.move}
        rows={rows.map(({ draft, colour, row }) => ({
          ...row,
          lead: <KindBar color={colour} />,
          trailing: manage ? (
            <span className="fr:inline-flex fr:items-center fr:gap-2">
              <IconButton
                symbol="edit"
                track="recruitment-lists: rename stage label"
                size="small"
                label={renameStageLabel(draft.label)}
                onClick={() => setRenaming(draft)}
              />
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
      />
      {stages.problem ? (
        <p role="alert" className="fr:m-0 fr:px-1 fr:text-meta fr:text-bad">
          {stages.problem}
        </p>
      ) : null}
      <NameDialog {...nameEditor} />
      <Dialog
        track="recruitment-lists: title"
        open={adding}
        onOpenChange={setAdding}
        title={WORDS.stages.newStage}
      >
        {adding ? (
          <NewStage
            places={stagePlaces(stages.drafts)}
            onClose={() => setAdding(false)}
            onAdd={edits.add}
          />
        ) : null}
      </Dialog>
    </div>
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
          title={WORDS.stages.goesAfter}
          trailing={
            <Picker<RushStageCategory>
              align="end"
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
                    icons: {
                      rename: "edit",
                      delete: "delete",
                    },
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
            onAdd={tags.add}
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
            <Button
              label={CONTROL_WORDS.cancel}
              variant="quiet"
              onClick={() => setDeleting(null)}
            />
            <Button
              label={WORDS.tags.deleteAction}
              variant="danger"
              pending={tags.pending}
              unmet={isOffline ? OFFLINE_WORD : null}
              onClick={confirmDelete}
            />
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
  children,
}: {
  value: string;
  maxLength: number;
  onClose: () => void;
  onSave: (name: string) => void;
  /** What else there is to say of it, under its name. */
  children?: ReactNode;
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
      {children}
      <div className="fr:flex fr:items-center fr:justify-end fr:gap-2">
        <Button
          label={CONTROL_WORDS.cancel}
          variant="quiet"
          onClick={onClose}
        />
        <Button
          label={WORDS.save}
          type="submit"
          variant="main"
          unmet={trimmed ? null : WORDS.nameMissing}
        />
      </div>
    </form>
  );
}
