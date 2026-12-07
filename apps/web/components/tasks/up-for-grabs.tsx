"use client";

import { useRef, useState } from "react";
import { Users } from "lucide-react";
import { statusOf } from "@repo/api-sdk";
import {
  taskDueLine,
  useAssignOpenTask,
  useClaimOpenTask,
  useDeleteOpenTask,
  useOpenTasks,
  useReleaseTask,
  useUpdateOpenTask,
  type OpenTask,
  type UpdateOpenTaskBody,
} from "@repo/hooks";
import { personName, type WhoDirectory } from "@repo/hooks/task-who-picker";
import {
  TASK_AUDIENCE_COPY,
  TASK_PROOF_KINDS,
  TASK_PROOF_KIND_HINTS,
  TASK_PROOF_KIND_LABELS,
  openTaskScopeLabel,
  openTaskWhoEdit,
  taskWhoOf,
  type TaskProofKind,
  type TaskWho,
  type TaskWhoOpenTaskFields,
} from "@repo/validation";
import {
  Panel,
  PanelBody,
  PanelContent,
  PanelHeader,
} from "@/components/shared/panel";
import { SectionLabel } from "@/components/shared/section-label";
import { useConfirmDialog } from "@/components/shared/confirm-dialog";
import type { SubscriptionGate } from "@/components/shared/subscription-gate";
import { Button } from "@/components/ui/button";
import { SegmentedChoice } from "@/components/ui/segmented";
import { ToastAction } from "@/components/ui/toast";
import { ActionMenuButton } from "@/components/shared/row-menu";
import { FOCUS_RING } from "@/components/ui/focus";
import { toastFailure } from "@/lib/failure-toast";
import { useToast } from "@/lib/hooks/use-toast";
import { cn } from "@/lib/utils";
import { PointsTag, TASK_ROWS_CLASS } from "./task-row";
import {
  DueRow,
  FieldRow,
  FromMinutesRow,
  NotesRow,
  PointsRow,
  StaticValue,
  TitleField,
  valueButtonClass,
} from "./task-panel";
import { useWhoDirectory } from "@repo/hooks/use-who-directory";
import { WhoPicker } from "./who-picker";

/** What a gated control spreads (`SubscriptionGate.controlProps`). */
type GateControlProps = ReturnType<SubscriptionGate["controlProps"]>;

/** "Due Saturday", as the posting's row and its claim toast say it. */
function dueWords(
  posting: Pick<OpenTask, "due_date" | "due_at">,
): string | null {
  return taskDueLine(posting.due_at ?? posting.due_date, "TODO")?.text ?? null;
}

/**
 * Hand a posting to one member (`POST /v1/open-tasks/:id/assign`): the Up
 * for grabs row's Assign and the posting panel's Who row (#6302). Resolves
 * true once it is theirs; a claim that got there first says so plainly.
 */
function useHandOver(directory: WhoDirectory) {
  const { toast } = useToast();
  const assign = useAssignOpenTask();
  async function run(posting: OpenTask, assigneeId: string): Promise<boolean> {
    try {
      await assign.mutateAsync({ id: posting.id, assigneeId });
      toast({
        title: "Assigned",
        description: `${posting.title} is ${personName(assigneeId, directory)}'s now.`,
      });
      return true;
    } catch (error) {
      if (statusOf(error) === 409) {
        toast({
          title: TASK_AUDIENCE_COPY.alreadyClaimed,
          description: posting.title,
          variant: "destructive",
        });
        return false;
      }
      toastFailure({
        title: "Couldn't assign it",
        error,
        fallback: "Retry in a moment.",
      });
      return false;
    }
  }
  return { run, isPending: assign.isPending };
}

/**
 * Up for grabs (Paul, 2026-11-18): tasks one member out of a set takes, with
 * points as the reason to, the way an open shift waits in When I Work or a
 * slot in SignUpGenius. It sits at the top of the page whenever anything is
 * open, so a member sees what they could pick up before their own list. A
 * member sees only what is open to them and claims it; an officer also hands
 * one to someone (Assign), and opens a posting to change or take it down.
 */
export function UpForGrabs({
  canManage,
  gate,
  selectedId,
  onOpen,
}: {
  canManage: boolean;
  gate: SubscriptionGate;
  selectedId: string | null;
  onOpen: (posting: OpenTask) => void;
}) {
  const { toast } = useToast();
  const query = useOpenTasks();
  const claim = useClaimOpenTask();
  const release = useReleaseTask();
  const { directory } = useWhoDirectory({ enabled: canManage });
  const handOver = useHandOver(directory);
  const postings = query.data ?? [];

  async function giveBack(taskId: string, title: string) {
    try {
      await release.mutateAsync(taskId);
      toast({
        title: "Given back",
        description: `${title} is up for grabs again.`,
      });
    } catch (error) {
      toastFailure({
        title: "Couldn't give it back",
        error,
        fallback: "Retry in a moment.",
      });
    }
  }

  async function claimIt(posting: OpenTask) {
    try {
      const task = (await claim.mutateAsync(posting.id)) as
        { id?: string } | undefined;
      const due = dueWords(posting);
      toast({
        title: due ? `It's yours. ${due}.` : "It's yours.",
        description: posting.title,
        action: task?.id ? (
          <ToastAction
            altText={`${TASK_AUDIENCE_COPY.release}: ${posting.title}`}
            onClick={() => void giveBack(task.id!, posting.title)}
          >
            {TASK_AUDIENCE_COPY.release}
          </ToastAction>
        ) : undefined,
      });
    } catch (error) {
      if (statusOf(error) === 409) {
        toast({
          title: TASK_AUDIENCE_COPY.alreadyClaimed,
          description: posting.title,
          variant: "destructive",
        });
        return;
      }
      toastFailure({
        title: "Couldn't claim it",
        error,
        fallback: "Retry in a moment.",
      });
    }
  }

  if (query.isError && query.data === undefined) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        Couldn&apos;t load what&apos;s up for grabs.
        <Button
          type="button"
          size="toolbar"
          variant="ghost"
          onClick={() => void query.refetch()}
        >
          Try again
        </Button>
      </p>
    );
  }
  if (postings.length === 0) return null;

  return (
    <section aria-labelledby="tasks-up-for-grabs" className="min-w-0 space-y-1">
      <SectionLabel id="tasks-up-for-grabs" count={postings.length}>
        {TASK_AUDIENCE_COPY.upForGrabs}
      </SectionLabel>
      <ul className={TASK_ROWS_CLASS}>
        {postings.map((posting) => {
          const due = dueWords(posting);
          const names =
            posting.scope === "people"
              ? (posting.scope_user_ids ?? []).map((id) =>
                  personName(id, directory),
                )
              : undefined;
          const scope = openTaskScopeLabel(posting, names);
          // The title over who may claim it and when it's due, so the row
          // reads whole in the narrow column beside chat as on a wide page.
          const titleBlock = (
            <span className="grid min-w-0">
              <span className="truncate text-sm font-medium text-foreground">
                {posting.title}
              </span>
              <span className="truncate text-caption text-muted-foreground">
                {due ? `${scope} · ${due}` : scope}
              </span>
            </span>
          );
          return (
            <li
              key={posting.id}
              className={cn(
                "flex min-h-12 items-center gap-2 py-1 pl-2 pr-1 @xl:gap-3",
                selectedId === posting.id && "bg-accent-subtle",
              )}
            >
              {canManage ? (
                <button
                  type="button"
                  onClick={() => onOpen(posting)}
                  aria-label={posting.title}
                  className={cn(
                    "flex min-h-8 min-w-0 flex-1 items-center rounded-md text-left",
                    FOCUS_RING,
                  )}
                >
                  {titleBlock}
                </button>
              ) : (
                <span className="flex min-w-0 flex-1 items-center">
                  {titleBlock}
                </span>
              )}
              <PointsTag points={posting.point_reward} />
              {posting.viewer_can_claim ? (
                <Button
                  type="button"
                  size="toolbar"
                  variant="secondary"
                  className="h-control-row"
                  aria-label={`${TASK_AUDIENCE_COPY.claim}: ${posting.title}`}
                  {...gate.controlProps(claim.isPending)}
                  onClick={() => void claimIt(posting)}
                >
                  {TASK_AUDIENCE_COPY.claim}
                </Button>
              ) : null}
              {canManage ? (
                <AssignPostingButton
                  posting={posting}
                  control={gate.controlProps(handOver.isPending)}
                  onAssign={(userId) => void handOver.run(posting, userId)}
                />
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/**
 * A posting opened by an officer: its fields, changed in place while it is
 * open, and Take it down under the ⋯. Claimed, it is a task like any other.
 */
export function OpenTaskPanel({
  posting,
  gate,
  onClose,
}: {
  posting: OpenTask | null;
  gate: SubscriptionGate;
  onClose: () => void;
}) {
  return (
    <Panel
      open={posting !== null}
      onOpenChange={(open) => !open && onClose()}
      docked
      backLabel="Back to Activity"
    >
      {posting ? (
        <PanelContent aria-describedby={undefined}>
          <OpenTaskPanelInner
            key={posting.id}
            posting={posting}
            gate={gate}
            onClose={onClose}
          />
        </PanelContent>
      ) : null}
    </Panel>
  );
}

function OpenTaskPanelInner({
  posting,
  gate,
  onClose,
}: {
  posting: OpenTask;
  gate: SubscriptionGate;
  onClose: () => void;
}) {
  const { toast } = useToast();
  const update = useUpdateOpenTask();
  const remove = useDeleteOpenTask();
  const { confirm, confirmDialog } = useConfirmDialog();
  const { directory } = useWhoDirectory();
  const handOver = useHandOver(directory);
  const [saving, setSaving] = useState(false);
  const editable = !gate.controlProps().disabled;
  const names =
    posting.scope === "people"
      ? (posting.scope_user_ids ?? []).map((id) => personName(id, directory))
      : undefined;

  async function save(body: UpdateOpenTaskBody): Promise<boolean> {
    setSaving(true);
    try {
      await update.mutateAsync({ id: posting.id, body });
      return true;
    } catch (error) {
      if (statusOf(error) === 409) {
        toast({
          title: TASK_AUDIENCE_COPY.alreadyClaimed,
          description: "It's a task now. Find it in the list.",
          variant: "destructive",
        });
        onClose();
        return false;
      }
      toastFailure({
        title: "Couldn't save it",
        error,
        fallback: "Retry in a moment.",
      });
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function takeDown() {
    const ok = await confirm({
      title: `Take down "${posting.title}"?`,
      description: "It leaves Up for grabs, and nobody can claim it.",
      confirmLabel: "Take it down",
      tone: "destructive",
    });
    if (!ok) return;
    try {
      await remove.mutateAsync(posting.id);
      toast({ title: "Taken down", description: posting.title });
      onClose();
    } catch (error) {
      toastFailure({
        title: "Couldn't take it down",
        error,
        fallback: "Retry in a moment.",
      });
    }
  }

  return (
    <>
      {confirmDialog}
      <PanelHeader
        actions={
          <ActionMenuButton
            label={`More for ${posting.title}`}
            entries={[
              {
                type: "item",
                key: "take-down",
                label: "Take it down",
                destructive: true,
                disabled: !editable,
                onSelect: () => void takeDown(),
              },
            ]}
          />
        }
      >
        {posting.title}
      </PanelHeader>
      <PanelBody>
        <div className="grid gap-5">
          <TitleField
            task={posting}
            editable={editable}
            onSave={(title) => save({ title })}
          />
          <p className="text-sm text-muted-foreground">
            {TASK_AUDIENCE_COPY.upForGrabs} ·{" "}
            {posting.eligible_count === 1
              ? "1 member can claim it"
              : `${posting.eligible_count} members can claim it`}
          </p>
          <dl className="grid gap-1">
            <FieldRow label={TASK_AUDIENCE_COPY.whoCanClaim}>
              {editable ? (
                <PostingWho
                  posting={posting}
                  label={openTaskScopeLabel(posting, names)}
                  control={gate.controlProps(handOver.isPending || saving)}
                  onAssign={async (userId) => {
                    if (await handOver.run(posting, userId)) onClose();
                  }}
                  onScope={(claim_scope) => save({ claim_scope })}
                />
              ) : (
                <StaticValue>{openTaskScopeLabel(posting, names)}</StaticValue>
              )}
            </FieldRow>
            <DueRow
              task={posting}
              editable={editable}
              // A task up for grabs keeps a due date: whoever claims it gets it by then.
              canClear={false}
              onSave={({ due_date, due_at }) =>
                due_date === null
                  ? Promise.resolve(false)
                  : save({ due_date, due_at })
              }
            />
            <PointsRow
              task={posting}
              editable={editable}
              suffix=""
              onSave={(point_reward) => save({ point_reward })}
            />
            <FieldRow label="Proof">
              {editable ? (
                <div className="grid gap-1 px-2 py-1">
                  <SegmentedChoice
                    label="Proof to mark it done"
                    options={TASK_PROOF_KINDS.map((kind) => ({
                      value: kind,
                      label: TASK_PROOF_KIND_LABELS[kind],
                    }))}
                    value={posting.proof_kind}
                    onChange={(proof_kind: TaskProofKind) =>
                      void save({ proof_kind })
                    }
                    dense
                  />
                  <span className="text-caption text-muted-foreground">
                    {TASK_PROOF_KIND_HINTS[posting.proof_kind]}
                  </span>
                </div>
              ) : (
                <StaticValue>
                  {TASK_PROOF_KIND_LABELS[posting.proof_kind]}
                </StaticValue>
              )}
            </FieldRow>
            <NotesRow
              task={posting}
              editable={editable}
              onSave={(description) => save({ description })}
            />
            {posting.meeting_id ? (
              <FromMinutesRow meetingId={posting.meeting_id} />
            ) : null}
            {posting.subtask_titles.length > 0 ? (
              <FieldRow label="Steps" alignTop>
                <ul className="grid gap-1 px-2 py-1.5 text-sm text-foreground">
                  {posting.subtask_titles.map((step, index) => (
                    <li key={`${index}-${step}`}>{step}</li>
                  ))}
                </ul>
              </FieldRow>
            ) : null}
          </dl>
          <p
            className="h-5 text-caption text-muted-foreground"
            aria-live="polite"
          >
            {saving ? "Saving…" : "Changes save as you make them."}
          </p>
        </div>
      </PanelBody>
    </>
  );
}

/**
 * A posting's Who (#6302). Assign beside it hands the posting to one member,
 * the way assigning an unassigned task in Asana or Trello is one pick, as
 * the Up for grabs row's Assign does. The value itself is the Who picker on
 * the posting's current answer: a role, group, tier, the chapter or several
 * people under "Someone takes it" changes who may claim it in place, so it
 * needn't be taken down and posted again (one person left there hands it to
 * them too). The pick is saved whole once the picker closes, not tick by
 * tick.
 */
function PostingWho({
  posting,
  label,
  control,
  onAssign,
  onScope,
}: {
  posting: OpenTask;
  label: string;
  control: GateControlProps;
  onAssign: (userId: string) => Promise<void>;
  onScope: (claimScope: TaskWhoOpenTaskFields) => Promise<boolean>;
}) {
  const { toast } = useToast();
  // The pick while the picker is open; undefined when closed, so each open
  // starts from the posting as it reads now, after a save or another
  // officer's edit, never from the answer before it.
  const [draft, setDraft] = useState<TaskWho | null | undefined>(undefined);
  // Read when the picker closes, which can be in the same event as a pick.
  const draftRef = useRef<TaskWho | null | undefined>(undefined);
  const pick = (next: TaskWho | null | undefined) => {
    draftRef.current = next;
    setDraft(next);
  };

  function closed() {
    const picked = draftRef.current;
    pick(undefined);
    if (picked === undefined) return;
    const edit = openTaskWhoEdit(posting, picked);
    if (!edit) return;
    if (edit.kind === "each") {
      toast({
        title: TASK_AUDIENCE_COPY.postingTakesOne,
        variant: "destructive",
      });
      return;
    }
    if (edit.kind === "assign") void onAssign(edit.userId);
    else void onScope(edit.claimScope);
  }

  return (
    <span className="flex min-w-0 items-center justify-between gap-2">
      <WhoPicker
        label={TASK_AUDIENCE_COPY.whoCanClaim}
        value={draft === undefined ? taskWhoOf(posting) : draft}
        onChange={pick}
        onClosed={closed}
        disabled={control.disabled}
        trigger={
          <button
            type="button"
            {...control}
            className={valueButtonClass}
            aria-label={`${TASK_AUDIENCE_COPY.whoCanClaim}: ${label}`}
          >
            <Users
              className="h-4 w-4 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <span className="truncate">{label}</span>
          </button>
        }
      />
      <AssignPostingButton
        posting={posting}
        control={control}
        onAssign={(userId) => void onAssign(userId)}
      />
    </span>
  );
}

/**
 * Assign for a posting: the Who picker limited to one person, whose pick
 * hands it to them. The Up for grabs row's and the posting panel's.
 */
function AssignPostingButton({
  posting,
  control,
  onAssign,
}: {
  posting: OpenTask;
  control: GateControlProps;
  onAssign: (userId: string) => void;
}) {
  const label = `Assign ${posting.title}`;
  return (
    <WhoPicker
      allow="person"
      label={label}
      value={null}
      onChange={(next) => {
        if (next?.kind === "person") onAssign(next.userId);
      }}
      align="end"
      trigger={
        <Button
          type="button"
          size="toolbar"
          variant="ghost"
          className="h-control-row shrink-0"
          aria-label={label}
          {...control}
        >
          Assign
        </Button>
      }
    />
  );
}
