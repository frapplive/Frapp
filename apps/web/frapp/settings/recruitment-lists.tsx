"use client";

import { Pencil, Trash2 } from "lucide-react";
import { useState, type ReactNode } from "react";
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
import { useNetwork } from "@/lib/providers/network-provider";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Field, TextField } from "../ui/field";
import { MoreMenu } from "../ui/menu";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { AddLine, Sortable } from "../ui/sortable";
import { EmptyLine, ErrorCard, SkeletonRow } from "../ui/states";
import { Switch } from "../ui/switch";
import { toast } from "../ui/toast";

/**
 * Settings › Chapter › Recruitment's Stages and Tags views on web (3F9,
 * #7451), today's editors moved over. Stages: grouped by the six fixed
 * categories, each renamed, shown or hidden on the board, and dragged into
 * order within its category; every change sends the whole list once it
 * passes the API's own check. Tags: by name, renamed, deleted after a
 * confirm, added at the foot. `rush:manage` changes them. The phone's are
 * `apps/mobile/frapp/settings/recruitment-lists.tsx`.
 */
function tell(line: string) {
  toast({ line });
}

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

let added = 0;

export function StagesView() {
  const { isOffline } = useNetwork();
  const stages = useRecruitmentStages({ tell });
  const [renaming, setRenaming] = useState<StageDraft | null>(null);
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
      <section key={key} className="fr:flex fr:flex-col fr:gap-1">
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
                    icon: <Pencil />,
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
              gripSpace={own.length > 1}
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
      </section>
    );
  };
  return (
    <div className="fr:flex fr:flex-col fr:gap-4">
      <Footnote>
        {stages.access.manage ? WORDS.stages.editHint : WORDS.stages.hint}
      </Footnote>
      {RUSH_STAGE_CATEGORIES.map(category)}
      {stages.problem ? (
        <p role="alert" className="fr:m-0 fr:px-1 fr:text-meta fr:text-bad">
          {stages.problem}
        </p>
      ) : null}
      {stages.access.manage ? null : <Footnote>{WORDS.cantChange}</Footnote>}
      <NameDialog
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
    </div>
  );
}

export function TagsView() {
  const { isOffline } = useNetwork();
  const tags = useRecruitmentTags({ tell });
  const [renaming, setRenaming] = useState<RushTag | null>(null);
  const [deleting, setDeleting] = useState<RushTag | null>(null);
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
  return (
    <div className="fr:flex fr:flex-col fr:gap-2">
      <Footnote>{WORDS.tags.hint}</Footnote>
      <Group>
        {tags.tags.length === 0 ? (
          <EmptyLine>{WORDS.tags.none}</EmptyLine>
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
                  entries={[
                    {
                      label: WORDS.rename,
                      icon: <Pencil />,
                      disabled: isOffline,
                      onSelect: () => setRenaming(tag),
                    },
                    {
                      label: WORDS.tags.deleteAction,
                      icon: <Trash2 />,
                      danger: true,
                      disabled: isOffline,
                      onSelect: () => setDeleting(tag),
                    },
                  ]}
                />
              ) : undefined
            }
          />
        ))}
        {manage && !tags.full ? (
          <AddLine
            label={WORDS.tags.add}
            placeholder={WORDS.tags.add}
            maxLength={RUSH_TAG_LABEL_MAX}
            disabled={isOffline}
            onAdd={(typed) => {
              if (!typed.trim()) return false;
              void tags.add(typed);
              return true;
            }}
          />
        ) : null}
      </Group>
      {manage && tags.full ? <Footnote>{WORDS.tagsFull}</Footnote> : null}
      {manage ? null : <Footnote>{WORDS.cantChange}</Footnote>}
      <NameDialog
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
              unmet={isOffline ? WORDS.offline : null}
              onClick={() => {
                if (!deleting) return;
                void tags.remove(deleting).then(() => setDeleting(null));
              }}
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
}: {
  open: boolean;
  title: string;
  value: string;
  maxLength: number;
  onClose: () => void;
  onSave: (name: string) => void;
}) {
  return (
    <Dialog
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
