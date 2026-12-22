"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useRef, useState } from "react";
import { useWhoChoices } from "@repo/hooks/event-who-choices";
import { usePostingMoves } from "@repo/hooks/posting-moves";
import { TASK_WHO_FINDER_WORDS } from "@repo/hooks/task-who-finder";
import {
  POSTING_PAGE_WORDS,
  usePostingPage,
  usePostingWhoChoices,
  usePostingWhoDraft,
  type PostingPage as PostingPageData,
} from "@repo/hooks/posting-page";
import type { TaskWho } from "@repo/validation";
import { WhoFinder } from "../calendar/who-finder";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { Button } from "../ui/button";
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
  PANEL_MARK,
  panelAddress,
  postingPanelAddress,
  usePanelBack,
  usePanelDayBack,
} from "../calendar/calendar-panel";
import { TaskHeadView } from "./task-page";

type Ready = Extract<PostingPageData, { status: "ready" }>;

/**
 * A task up for grabs opened from Calendar's Tasks (#7840), beside the list
 * (`/events?view=tasks&posting=<id>`) as a task opens there (#8003); in a
 * narrow window it takes the list's place. Its head is a task's head (the
 * eyebrow says Up for grabs). Whoever may claim it gets Claim; a manager
 * (`tasks:manage`) also gets today's panel's jobs: Who can claim, Assign
 * beside it, Edit (the one task form, `posting` mode), and Take it down
 * under the ⋯, asked first. What it says is `usePostingPage` and what it
 * does `usePostingMoves` (`@repo/hooks`), which the phone's screen reads too.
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
  const panelBack = usePanelBack();
  const back = panelBack.onBack;
  const dayBack = usePanelDayBack();
  const hold = usePaidWriteHold();
  const docked = !narrow;
  const ready = page.status === "ready" ? page : null;
  // A posting that became a task opens that task in the posting's place,
  // beside the same list: Back skips the posting, which is gone.
  const moves = usePostingMoves({
    say: (line) => toast({ line, track: "posting-page: line" }),
    openTask: (taskId) => {
      if (taskId)
        router.replace(panelAddress(params, { kind: "task", id: taskId }));
      else back();
    },
    leave: back,
  });

  const more: MenuEntry[] = ready?.canManage
    ? [
        {
          label: POSTING_PAGE_WORDS.takeDown,
          icon: <S.delete />,
          danger: true,
          disabled: hold.hold !== null,
          onSelect: moves.askTakeDown,
        },
      ]
    : [];

  return (
    <Pane
      width={docked ? "side" : "fill"}
      aria-label={ready?.posting.title ?? POSTING_PAGE_WORDS.eyebrow}
      {...{ [PANEL_MARK]: "" }}
    >
      <PaneHeader
        compact={docked}
        titleHidden={docked}
        title={ready ? ready.posting.title : POSTING_PAGE_WORDS.eyebrow}
        back={
          docked
            ? dayBack
            : dayBack ?? panelBack
        }
        action={
          ready && (ready.canClaim || ready.canManage) ? (
            <>
              {ready.canClaim ? (
                <Button
                  variant={ready.canManage ? undefined : "main"}
                  unmet={hold.hold}
                  pending={moves.claiming}
                  onClick={() => moves.claim(ready.posting)}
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
          onBack={() => router.push(panelAddress(params, null))}
          busy={moves.busy}
          hold={hold.hold}
          onWho={moves.changeWho}
          onAssign={moves.assign}
        />
      </PaneBody>
      {ready ? (
        <ConfirmDialog
          open={moves.askingTakeDown}
          onOpenChange={(next) => (next ? null : moves.cancelTakeDown())}
          title={POSTING_PAGE_WORDS.takeDownTitle(ready.posting.title)}
          line={POSTING_PAGE_WORDS.takeDownBody}
          commit={POSTING_PAGE_WORDS.takeDown}
          pending={moves.takingDown}
          onConfirm={() => moves.takeDown(ready.posting)}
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
    <TaskHeadView
      eyebrow={POSTING_PAGE_WORDS.eyebrow}
      facts={page.facts}
      title={page.posting.title}
      due={page.due}
      dueUrgent={page.dueUrgent}
      meta={page.meta}
      description={page.posting.description}
    />
  );
}

/**
 * Who can claim it, for a manager (#6302 on today's panel): the finder on
 * the posting's answer (tiers, roles, groups, people), sent whole on Done,
 * not tick by tick (one person left there hands it to them), and dropped on
 * Escape or a click outside; and Assign beside it, the finder for one
 * person, whose first pick hands it over (later ticks wait for that answer),
 * the way assigning an unassigned task in Asana or Trello is one pick.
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
  const choices = usePostingWhoChoices(page.posting);
  const people = useWhoChoices({ roles: false });
  const who = usePostingWhoDraft(page.posting, onWho);
  // The person Assign handed it to, while that answer is on its way.
  const [handing, setHanding] = useState<string | null>(null);
  const handingRef = useRef<string | null>(null);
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
                words={TASK_WHO_FINDER_WORDS}
                choices={choices.choices}
                loading={choices.loading}
                picked={who.picked}
                onToggle={who.toggle}
                onDone={who.done}
                onDismiss={who.dismiss}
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
                picked={(choice) => choice.id === handing}
                onToggle={(choice, on) => {
                  if (!on || choice.kind !== "person") return;
                  if (handingRef.current || disabled) return;
                  handingRef.current = choice.id;
                  setHanding(choice.id);
                  onAssign(choice.id);
                }}
                onDismiss={() => {
                  handingRef.current = null;
                  setHanding(null);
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
