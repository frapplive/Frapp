"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useRef, useState, type ReactNode } from "react";
import { useClaimOpenTask, useMemberDisplayNames } from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import { useWhoChoices } from "@repo/hooks/event-who-choices";
import { claimedTaskId, claimLost } from "@repo/hooks/open-task-lines";
import { useOpenTaskOfficer } from "@repo/hooks/open-task-officer";
import {
  POSTING_PAGE_WORDS,
  postingWhoPicked,
  postingWhoToggle,
  usePostingPage,
  type PostingPage as PostingPageData,
} from "@repo/hooks/posting-page";
import type { TaskPageFact } from "@repo/hooks/use-task-page";
import { TASK_VIEW_WORDS } from "@repo/hooks/calendar-task-view";
import {
  memberLabel,
  openTaskWhoEdit,
  taskWhoOf,
  type TaskWho,
} from "@repo/validation";
import { WhoFinder } from "../calendar/who-finder";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { Button } from "../ui/button";
import { FactSymbol } from "../ui/fact-symbol";
import { type MenuEntry } from "../ui/menu";
import { PaneHeader } from "../ui/pane-header";
import { Pane, PaneBody } from "../ui/pane";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import {
  EmptyLine,
  ErrorCard,
  Skeleton,
  SkeletonLine,
  SkeletonRow,
} from "../ui/states";
import { S } from "../ui/symbol";
import { toast } from "../ui/toast";
import { ConfirmDialog } from "./task-dialogs";
import {
  postingPanelAddress,
  TASK_PANEL_MARK,
  useCloseTaskPanel,
} from "./task-panel";
import { taskPagePath } from "./task-paths";

type Ready = Extract<PostingPageData, { status: "ready" }>;

/** Each fact's symbol, as a task's head draws them. */
const FACT_ICONS: Record<TaskPageFact["kind"], ReactNode> = {
  repeats: <S.repeat />,
  photo: <S.camera />,
  link: <S.link />,
  points: <S.points />,
  fixedDeadline: <S.lock />,
};

/**
 * A task up for grabs opened from Calendar's Tasks (#7840), beside the list
 * (`/events?view=tasks&posting=<id>`) as a task opens there (#8003); in a
 * narrow window it takes the list's place. Its head is a task's head (the
 * eyebrow says Up for grabs). Whoever may claim it gets Claim; a manager
 * (`tasks:manage`) also gets today's panel's jobs: Who can claim, changed
 * in place and saved once the finder closes, Assign beside it, Edit (the one
 * task form, `posting` mode), and Take it down under the ⋯, asked first.
 * What it says is `usePostingPage` (`@repo/hooks/posting-page`), which the
 * phone's screen reads too.
 */
export function PostingPage({
  postingId,
  narrow = false,
}: {
  postingId: string;
  narrow?: boolean;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const page = usePostingPage(postingId);
  const back = useCloseTaskPanel();
  const hold = usePaidWriteHold();
  const claim = useClaimOpenTask();
  const { nameFor } = useMemberDisplayNames();
  const [askingTakeDown, setAskingTakeDown] = useState(false);
  const docked = !narrow;
  const ready = page.status === "ready" ? page : null;
  const failed = (text: string) => toast({ line: text });
  const officer = useOpenTaskOfficer({
    onAssigned: (posting, userId, taskId) => {
      toast({
        line: POSTING_PAGE_WORDS.assigned(
          posting.title,
          memberLabel(nameFor(userId) ?? null, userId),
        ),
      });
      // It's that member's task now: open it where the posting was.
      if (taskId) router.push(taskPagePath(taskId));
      else back();
    },
    onScopeChanged: () => toast({ line: POSTING_PAGE_WORDS.whoChanged }),
    onDeleted: (posting) => {
      setAskingTakeDown(false);
      toast({ line: POSTING_PAGE_WORDS.takenDown(posting.title) });
      back();
    },
    onProblem: failed,
  });

  const more: MenuEntry[] = ready?.canManage
    ? [
        {
          label: POSTING_PAGE_WORDS.takeDown,
          icon: <S.delete />,
          danger: true,
          disabled: hold.hold !== null,
          onSelect: () => setAskingTakeDown(true),
        },
      ]
    : [];

  const claimIt = (posting: Ready["posting"]) =>
    claim.mutate(posting.id, {
      onSuccess: (data) => {
        toast({ line: TASK_VIEW_WORDS.claimed });
        const id = claimedTaskId(data);
        if (id) router.push(taskPagePath(id));
        else back();
      },
      onError: (error) =>
        toast({
          line: claimLost(error)
            ? TASK_VIEW_WORDS.claimLost
            : `${TASK_VIEW_WORDS.failed} ${errorCopy(error)}`,
        }),
    });

  return (
    <Pane
      width={docked ? "side" : "fill"}
      aria-label={ready?.posting.title ?? POSTING_PAGE_WORDS.eyebrow}
      {...{ [TASK_PANEL_MARK]: "" }}
    >
      <PaneHeader
        compact={docked}
        titleHidden={docked}
        title={ready ? ready.posting.title : POSTING_PAGE_WORDS.eyebrow}
        back={
          docked ? undefined : { to: POSTING_PAGE_WORDS.back, onBack: back }
        }
        action={
          ready && (ready.canClaim || ready.canManage) ? (
            <>
              {ready.canClaim ? (
                <Button
                  variant={ready.canManage ? undefined : "main"}
                  unmet={hold.hold}
                  pending={claim.isPending}
                  onClick={() => claimIt(ready.posting)}
                >
                  {POSTING_PAGE_WORDS.claim}
                </Button>
              ) : null}
              {ready.canManage ? (
                <Button
                  unmet={hold.hold}
                  onClick={() =>
                    router.push(
                      postingPanelAddress(params, ready.posting.id, {
                        edit: true,
                      }),
                    )
                  }
                >
                  {POSTING_PAGE_WORDS.edit}
                </Button>
              ) : null}
            </>
          ) : undefined
        }
        more={more}
        onClose={docked ? back : undefined}
      />
      <PaneBody>
        <PostingPageBody
          page={page}
          onBack={back}
          busy={officer.busy}
          hold={hold.hold}
          onWho={(posting, who) => {
            const edit = openTaskWhoEdit(posting, who);
            if (edit) officer.changeWho(posting, edit);
          }}
          onAssign={(posting, userId) => officer.assign(posting, userId)}
        />
      </PaneBody>
      {ready ? (
        <ConfirmDialog
          open={askingTakeDown}
          onOpenChange={(next) => (next ? null : setAskingTakeDown(false))}
          title={POSTING_PAGE_WORDS.takeDownTitle(ready.posting.title)}
          line={POSTING_PAGE_WORDS.takeDownBody}
          commit={POSTING_PAGE_WORDS.takeDown}
          pending={officer.removing}
          onConfirm={() => officer.remove(ready.posting)}
        />
      ) : null}
    </Pane>
  );
}

function PostingPageBody({
  page,
  onBack,
  busy,
  hold,
  onWho,
  onAssign,
}: {
  page: PostingPageData;
  onBack: () => void;
  busy: boolean;
  hold: string | null;
  onWho: (posting: Ready["posting"], who: TaskWho | null) => void;
  onAssign: (posting: Ready["posting"], userId: string) => void;
}) {
  switch (page.status) {
    case "loading":
      return (
        <Skeleton label={POSTING_PAGE_WORDS.loading}>
          <SkeletonLine />
          <SkeletonLine />
          <SkeletonRow />
        </Skeleton>
      );
    case "gone":
      return (
        <div className="fr:flex fr:flex-col fr:items-start fr:gap-2">
          <EmptyLine>{POSTING_PAGE_WORDS.gone}</EmptyLine>
          <LinkButton onClick={onBack}>
            {POSTING_PAGE_WORDS.backToTasks}
          </LinkButton>
        </div>
      );
    case "error":
      return (
        <ErrorCard
          title={POSTING_PAGE_WORDS.cantLoad}
          error={page.error}
          retrying={page.retrying}
          onRetry={page.retry}
        />
      );
    default:
      return (
        <>
          <PostingHead page={page} />
          {page.canManage ? (
            <WhoCanClaim
              page={page}
              disabled={busy || hold !== null}
              onWho={(who) => onWho(page.posting, who)}
              onAssign={(userId) => onAssign(page.posting, userId)}
            />
          ) : null}
          {page.posting.subtask_titles.length > 0 ? (
            <section className="fr:flex fr:flex-col fr:gap-2">
              <SectionHeader
                title={POSTING_PAGE_WORDS.steps}
                count={page.posting.subtask_titles.length}
              />
              <Group>
                {page.posting.subtask_titles.map((step, index) => (
                  <Row key={`${index}-${step}`} title={step} />
                ))}
              </Group>
            </section>
          ) : null}
        </>
      );
  }
}

/** The head, as a task's page draws it, with Up for grabs for its eyebrow. */
function PostingHead({ page }: { page: Ready }) {
  return (
    <div className="fr:flex fr:flex-col fr:gap-1">
      <div className="fr:flex fr:items-center fr:gap-2 fr:text-label fr:text-text-muted">
        {POSTING_PAGE_WORDS.eyebrow}
        {page.facts.length > 0 ? (
          <span className="fr:flex fr:items-center">
            {page.facts.map((fact) => (
              <FactSymbol
                key={fact.kind}
                icon={FACT_ICONS[fact.kind]}
                word={fact.word}
                label={fact.label}
              />
            ))}
          </span>
        ) : null}
      </div>
      <p aria-hidden="true" className="fr:m-0 fr:text-display fr:text-text">
        {page.posting.title}
      </p>
      <p
        className={
          page.dueUrgent
            ? "fr:m-0 fr:text-body fr:font-semibold fr:text-bad"
            : "fr:m-0 fr:text-body fr:font-semibold fr:text-text"
        }
      >
        {page.due}
      </p>
      <p className="fr:m-0 fr:text-label fr:text-text-muted">{page.meta}</p>
      {page.posting.description ? (
        <p className="fr:m-0 fr:mt-2 fr:text-body fr:whitespace-pre-wrap fr:text-text">
          {page.posting.description}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Who can claim it, for a manager (#6302 on today's panel): the finder on
 * the posting's answer, saved whole once it closes, not tick by tick (one
 * person left there hands it to them); and Assign beside it, the finder for
 * one person, whose pick hands it over at once, the way assigning an
 * unassigned task in Asana or Trello is one pick.
 */
function WhoCanClaim({
  page,
  disabled,
  onWho,
  onAssign,
}: {
  page: Ready;
  disabled: boolean;
  onWho: (who: TaskWho | null) => void;
  onAssign: (userId: string) => void;
}) {
  const choices = useWhoChoices();
  const people = useWhoChoices({ roles: false });
  // The pick while the finder is open; undefined when closed, so each open
  // starts from the posting as it reads now.
  const [draft, setDraft] = useState<TaskWho | null | undefined>(undefined);
  // Read when the finder closes, which can be in the same event as a pick.
  const draftRef = useRef<TaskWho | null | undefined>(undefined);
  const pick = (next: TaskWho | null | undefined) => {
    draftRef.current = next;
    setDraft(next);
  };
  const shown = draft === undefined ? taskWhoOf(page.posting) : draft;
  const closed = () => {
    const picked = draftRef.current;
    pick(undefined);
    if (picked !== undefined) onWho(picked);
  };
  const assignLabel = POSTING_PAGE_WORDS.assignLabel(page.posting.title);

  return (
    <section className="fr:flex fr:flex-col fr:gap-2">
      <SectionHeader title={POSTING_PAGE_WORDS.whoCanClaim} />
      <Group>
        <Row
          lead={
            <S.people
              aria-hidden="true"
              className="fr:size-icon fr:shrink-0 fr:text-text-muted"
            />
          }
          title={page.who}
          meta={POSTING_PAGE_WORDS.canClaim(page.posting.eligible_count)}
          trailing={
            <>
              <WhoFinder
                label={POSTING_PAGE_WORDS.whoCanClaim}
                choices={choices.choices}
                loading={choices.loading}
                picked={(choice) => postingWhoPicked(shown, choice)}
                onToggle={(choice, on) =>
                  pick(postingWhoToggle(shown, choice, on))
                }
                onDone={closed}
                onDismiss={closed}
                trigger={
                  <Button
                    size="small"
                    disabled={disabled}
                    aria-label={`${POSTING_PAGE_WORDS.whoCanClaim}: ${page.who}`}
                  >
                    {POSTING_PAGE_WORDS.edit}
                  </Button>
                }
              />
              <WhoFinder
                peopleOnly
                label={assignLabel}
                choices={people.choices}
                loading={people.loading}
                picked={() => false}
                onToggle={(choice, on) => {
                  if (on && choice.kind === "person") onAssign(choice.id);
                }}
                trigger={
                  <Button
                    size="small"
                    disabled={disabled}
                    aria-label={assignLabel}
                  >
                    {POSTING_PAGE_WORDS.assign}
                  </Button>
                }
              />
            </>
          }
        />
      </Group>
    </section>
  );
}
