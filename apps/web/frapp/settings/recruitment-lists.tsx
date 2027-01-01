"use client";

import type { ReactNode } from "react";
import {
  useNameForm,
  useNewStageForm,
  useStagesList,
  useTagsList,
  type NameEditorProps,
} from "@repo/hooks/recruitment-lists-model";
import { RECRUITMENT_WORDS as WORDS } from "@repo/hooks/recruitment-settings";
import {
  CONTROL_WORDS,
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
import { Skeleton } from "@repo/ui/web/skeleton";
import { Switch } from "@repo/ui/web/switch";
import { tellAs } from "@repo/ui/web/toast";
import { Footnote } from "./footnote";
import { ReadOnlyLine } from "./chapter-profile-field";
import { ConfirmDelete } from "./roles-parts";
import { SkeletonSection } from "./skeleton-section";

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

function Loading({ label }: { label: string }) {
  return (
    <Skeleton label={label}>
      <SkeletonSection headed={false} rows={3} row={{}} />
    </Skeleton>
  );
}

export function StagesView() {
  const { isOffline } = useNetwork();
  const stages = useStagesList({ tell, isOffline });
  const { shows, failed, newStage } = stages;
  if (shows === "loading") return <Loading label={WORDS.stages.loading} />;
  return (
    <div className="fr:flex fr:flex-col fr:gap-3">
      {failed ? <ErrorCard {...failed} /> : null}
      {shows ? (
        <>
          {stages.canManage ? (
            <div>
              <Button
                label={WORDS.stages.newStage}
                symbol="plus"
                onClick={() => newStage.setOpen(true)}
                unmet={newStage.unmet}
              />
            </div>
          ) : (
            <ReadOnlyLine why={WORDS.cantChange} />
          )}
          <Sortable
            label={WORDS.stages.title}
            movable={stages.movable}
            onMove={stages.move}
            rows={stages.rows.map(({ colour, row, rename, shown }) => ({
              ...row,
              lead: <KindBar color={colour} />,
              trailing: stages.editable ? (
                <span className="fr:inline-flex fr:items-center fr:gap-2">
                  <IconButton
                    symbol="edit"
                    track="recruitment-lists: rename stage label"
                    size="small"
                    label={rename.label}
                    onClick={rename.open}
                  />
                  <Switch
                    track="recruitment-lists: show"
                    label={shown.label}
                    checked={shown.checked}
                    onCheckedChange={shown.change}
                  />
                </span>
              ) : undefined,
            }))}
          />
        </>
      ) : null}
      {stages.problem ? (
        <p role="alert" className="fr:m-0 fr:px-1 fr:text-meta fr:text-bad">
          {stages.problem}
        </p>
      ) : null}
      <NameDialog {...stages.nameEditor} />
      <Dialog
        track="recruitment-lists: title"
        open={newStage.open}
        onOpenChange={newStage.setOpen}
        title={WORDS.stages.newStage}
      >
        {newStage.open ? (
          <NewStage
            places={newStage.places}
            onClose={() => newStage.setOpen(false)}
            onAdd={newStage.add}
          />
        ) : null}
      </Dialog>
    </div>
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
      value=""
      maxLength={RUSH_STAGE_LABEL_MAX}
      onClose={onClose}
      onSave={onSave}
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
  const list = useTagsList({ tell, isOffline });
  const { shows, failed, deletion } = list;
  if (shows === "loading") return <Loading label={WORDS.tags.loading} />;
  return (
    <div className="fr:flex fr:flex-col fr:gap-2">
      {failed ? <ErrorCard {...failed} /> : null}
      {shows ? (
        <>
          {list.canManage ? null : <ReadOnlyLine why={WORDS.cantChange} />}
          <Group>
            {list.empty ? <EmptyPlace place="tags" {...list.empty} /> : null}
            {list.tags.map((tag) => (
              <Row
                key={tag.id}
                title={tag.label}
                trailing={
                  list.canManage ? (
                    <MoreMenu
                      size="small"
                      label={WORDS.moreFor(tag.label)}
                      entries={list.menuOf(tag)}
                    />
                  ) : undefined
                }
              />
            ))}
            {list.addLine ? (
              <AddLine
                label={WORDS.tags.add}
                placeholder={WORDS.tags.add}
                maxLength={RUSH_TAG_LABEL_MAX}
                {...list.addLine}
              />
            ) : null}
          </Group>
          {list.full ? <Footnote>{WORDS.tagsFull}</Footnote> : null}
        </>
      ) : null}
      <NameDialog {...list.nameEditor} />
      <ConfirmDelete
        track="recruitment-lists: delete title"
        open={deletion.open}
        onOpenChange={(open) => (open ? undefined : deletion.cancel())}
        words={deletion.words}
        unmet={deletion.unmet}
        pending={deletion.pending}
        onConfirm={deletion.confirm}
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
  const { name, setName, unmet, save } = useNameForm({ value, onSave });
  return (
    <form
      className="fr:flex fr:flex-col fr:gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        save();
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
        <Button label={WORDS.save} type="submit" variant="main" unmet={unmet} />
      </div>
    </form>
  );
}
