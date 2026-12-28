"use client";

import { useSearchParams } from "next/navigation";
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
import { OpenedTask, TaskStep } from "@repo/ui/web/task-card";
import type { TaskWho } from "@repo/validation";
import { WhoFinder } from "../calendar/who-finder";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { Button } from "@repo/ui/web/button";
import { type MenuEntry } from "@repo/ui/web/menu";
import { PaneHeader } from "../ui/pane-header";
import { Pane, PaneBody } from "../ui/pane";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import { LinkButton } from "@repo/ui/web/link-button";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Symbol } from "@repo/ui/web/symbol";
import { tellAs } from "@repo/ui/web/toast";
import { ConfirmDialog } from "./task-dialogs";
import { useCalendarMoves } from "../calendar/calendar-moves";
import {
  PANEL_MARK,
  panelAddress,
  postingPanelAddress,
  usePanelBack,
} from "../calendar/calendar-panel";
import { SkeletonRecord } from "@repo/ui/web/skeleton";

type Ready = Extract<PostingPageData, { status: "ready" }>;

/**
 * A task up for grabs opened from Calendar's Tasks (#7840), beside the list
 * (`/events?view=tasks&posting=<id>`) as a task opens there (#8003); in a
 * narrow window it takes the list's place. It is a task's card, opened.
 * Whoever may claim it gets Claim; a manager (`tasks:manage`) also gets today's panel's jobs: Who can claim, Assign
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
  const params = useSearchParams();
  const read = usePostingPage(postingId);
  const panelBack = usePanelBack();
  const go = useCalendarMoves();
  const back = panelBack.onBack;
  const hold = usePaidWriteHold();
  const docked = !narrow;
  // A posting that became a task opens that task in the posting's place,
  // beside the same list: Back skips the posting, which is gone.
  const moves = usePostingMoves({
    read,
    say: tellAs("posting-page: line"),
    openTask: (taskId) => {
      if (taskId) go.step(panelAddress(params, { kind: "task", id: taskId }));
      else back();
    },
    leave: back,
  });
  const { page } = moves;
  const ready = page.status === "ready" ? page : null;

  const more: MenuEntry[] = ready?.canManage
    ? [
        {
          label: POSTING_PAGE_WORDS.takeDown,
          icon: "delete",
          danger: true,
          disabled: hold.hold !== null,
          onSelect: moves.askTakeDown,
        },
      ]
    : [];

  return (
    <Pane
      width={docked ? "side" : "fill"}
      aria-label={ready?.posting.title ?? POSTING_PAGE_WORDS.title}
      {...{ [PANEL_MARK]: "" }}
    >
      <PaneHeader
        compact={docked}
        titleHidden={docked}
        title={ready ? ready.posting.title : POSTING_PAGE_WORDS.title}
        back={docked ? undefined : panelBack}
        action={
          ready?.canManage ? (
            <Button
              label={POSTING_PAGE_WORDS.edit}
              unmet={hold.hold}
              onClick={() =>
                go.open(
                  postingPanelAddress(params, ready.posting.id, {
                    edit: true,
                  }),
                )
              }
            />
          ) : undefined
        }
        more={more}
        onClose={docked ? back : undefined}
      />
      <PaneBody>
        <PostingPageBody
          page={page}
          onBack={() => go.close(panelAddress(params, null))}
          busy={moves.busy}
          hold={hold.hold}
          claiming={moves.claiming}
          onClaim={moves.claim}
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
  claiming,
  onClaim,
  onWho,
  onAssign,
}: {
  page: PostingPageData;
  onBack: () => void;
  busy: boolean;
  hold: string | null;
  claiming: boolean;
  onClaim: (posting: Ready["posting"]) => void;
  onWho: (posting: Ready["posting"], who: TaskWho | null) => void;
  onAssign: (posting: Ready["posting"], userId: string) => void;
}) {
  switch (page.status) {
    case "loading":
      return <SkeletonRecord label={POSTING_PAGE_WORDS.loading} />;
    case "gone":
      return (
        <div className="fr:flex fr:flex-col fr:items-start fr:gap-2">
          <EmptyLine line={POSTING_PAGE_WORDS.gone} />
          <LinkButton label={POSTING_PAGE_WORDS.backToTasks} onClick={onBack} />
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
          <OpenedPosting page={page} />
          {page.canClaim ? (
            <div className="fr:self-start">
              <Button
                label={POSTING_PAGE_WORDS.claim}
                variant="main"
                unmet={hold}
                pending={claiming}
                onClick={() => onClaim(page.posting)}
              />
            </div>
          ) : null}
          {page.canManage ? (
            <WhoCanClaim
              page={page}
              disabled={busy || hold !== null}
              onWho={(who) => onWho(page.posting, who)}
              onAssign={(userId) => onAssign(page.posting, userId)}
            />
          ) : null}
        </>
      );
  }
}

/**
 * The posting as a task's card, its box anyone's, its steps a list to read. The
 * name is the header's `h1` too, read aloud there, so here it is drawn only.
 */
function OpenedPosting({
  page: { posting, labels, due, dueUrgent, meta },
}: {
  page: Ready;
}) {
  return (
    <OpenedTask
      box="free"
      name={(atClass) => (
        <p aria-hidden="true" className={atClass}>
          {posting.title}
        </p>
      )}
      due={due}
      late={dueUrgent}
      by={meta}
      about={posting.description}
      labels={labels}
    >
      {posting.subtask_titles.length > 0
        ? posting.subtask_titles.map((step, index) => (
            <TaskStep key={`${index}-${step}`} step="bullet" words={step} />
          ))
        : null}
    </OpenedTask>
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
          wrap
          lead={
            <Symbol
              name="people"
              size="regular"
              className="fr:text-text-muted"
            />
          }
          title={page.who}
          meta={POSTING_PAGE_WORDS.canClaim(page.posting.eligible_count)}
          under={
            <div className="fr:flex fr:gap-2">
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
                    label={POSTING_PAGE_WORDS.edit}
                    size="small"
                    disabled={disabled}
                    says={`${POSTING_PAGE_WORDS.whoCanClaim}: ${page.who}`}
                  />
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
                    label={POSTING_PAGE_WORDS.assign}
                    size="small"
                    disabled={disabled}
                    says={assignLabel}
                  />
                }
              />
            </div>
          }
        />
      </Group>
    </section>
  );
}
