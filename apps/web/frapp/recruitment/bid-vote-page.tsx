"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  RUSH_BOARD_WORDS,
  rushPipelineAccess,
  useCurrentChapter,
  useMyPermissions,
} from "@repo/hooks";
import type {
  RushBidVoteGroup,
  RushBidVoteView,
} from "@repo/hooks/rush-bid-vote";
import { RUSH_BID_VOTE_WORDS as WORDS } from "@repo/hooks/rush-bid-vote-words";
import {
  useRushBidVotePage,
  type RushBidVotePage,
} from "@repo/hooks/use-rush-bid-vote";
import { RUSH_BID_COLOUR } from "@repo/hooks/rush-people";
import { memberViewVocabulary, vocab } from "@repo/org-archetypes";
import { size } from "@repo/theme/tokens";
import { CONTROL_WORDS, WEB_ADDRESS_PARAMS } from "@repo/validation";
import { ProspectCard } from "@repo/ui/web/prospect";
import { closeAddress } from "@/lib/address/address";
import { useChapterModules, usePaidWriteHold } from "../chat/chapter-modules";
import { CHAT_PATH, PLACE_PATHS, shellPage } from "../shell/pages";
import { useOpenedFrom } from "../shell/place-address";
import { attachBidVote } from "../shell/use-bid-vote-live";
import { useWholeWindowForm } from "../shell/use-window-form";
import { Button } from "@repo/ui/web/button";
import { cn } from "../ui/cn";
import { Dialog } from "../ui/dialog";
import { useElementWidth } from "../ui/element-width";
import { FOCUS_CLASS } from "@repo/ui/web/focus";
import { Pane, PaneBody } from "../ui/pane";
import { PANE_TIGHT_WIDTH, PaneHeader } from "../ui/pane-header";
import { pressAttributes } from "@repo/ui/web/press-name";
import { scrollWithin } from "../ui/scroll-within";
import { SectionHeader } from "@repo/ui/web/section-header";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonTicket } from "@repo/ui/web/skeleton";
import { Symbol } from "@repo/ui/web/symbol";
import { clearFailure, tellAs } from "../ui/toast";
import { BidVoteList } from "./bid-vote-list";
import { BidVoteActionButton, BidVoteStage } from "./bid-vote-stage";

const VOTE_PARAM = WEB_ADDRESS_PARAMS.rush.vote;
const FAILURE = "bid-vote-page: line";
const tell = tellAs(FAILURE);
const untell = () => clearFailure(FAILURE);

/**
 * The chapter's vote on bids (#7674, `spec/behavior/rush.md` § Voting on
 * bids), at `/rush?vote=<id>` in Recruitment's place: one person at a time
 * with the others beside them, then, for a vote that stays open or is over,
 * everybody in a list. Whoever may answer or runs votes can open it, from the
 * bell, Needs you or Recruitment; it needs no way into Recruitment itself.
 *
 * What it draws is `rushBidVoteView`'s, the same as the phone's page.
 */
export function BidVotePage({ voteId }: { voteId: string }) {
  const router = useRouter();
  const chapter = useCurrentChapter();
  const term = vocab("recruitment", memberViewVocabulary(chapter.data));
  const modules = useChapterModules();
  const moduleOff = modules.status === "ready" && !modules.isEnabled("rush");
  const page = useRushBidVotePage({
    voteId: moduleOff ? null : voteId,
    tell,
    untell,
    attach: attachBidVote,
    // A docked panel makes the page narrower, not the screen it is on.
    bigScreen: useWholeWindowForm() === "wide",
  });
  const path = useWayBack(term);
  const onClose = () => router.push(CHAT_PATH);

  if (page.view && !moduleOff) {
    return (
      <Vote
        key={voteId}
        view={page.view}
        page={page}
        path={path}
        onClose={onClose}
      />
    );
  }
  return (
    <Pane width="fill">
      <PaneHeader path={path} title={WORDS.title} onClose={onClose} />
      <PaneBody>
        {modules.status === "offline" || modules.status === "error" ? (
          <ErrorCard
            title={RUSH_BOARD_WORDS.cantOpen(term)}
            onRetry={modules.retry}
          />
        ) : moduleOff ? (
          <EmptyLine line={RUSH_BOARD_WORDS.off(term)} />
        ) : page.state === "failed" ? (
          <ErrorCard title={WORDS.failed.load} onRetry={page.tryAgain} />
        ) : page.state === "missing" ? (
          <EmptyLine line={WORDS.unavailable} />
        ) : (
          <Skeleton label={WORDS.title}>
            <div className="fr:mx-auto fr:max-w-ask-column">
              <SkeletonTicket next />
            </div>
          </Skeleton>
        )}
      </PaneBody>
    </Pane>
  );
}

/**
 * Where the page's back goes: to the page that opened it, else to
 * Recruitment, or to chat for a voter who can't open Recruitment.
 */
function useWayBack(term: string): { from: string; onBack: () => void } {
  const router = useRouter();
  const from = useOpenedFrom();
  const { data } = useMyPermissions();
  if (from) {
    const home = from.path === PLACE_PATHS.recruitment;
    return { from: home ? term : from.title, onBack: from.goBack };
  }
  return !data || rushPipelineAccess(data.permissions).view
    ? { from: term, onBack: () => closeAddress([VOTE_PARAM]) }
    : {
        from: shellPage(CHAT_PATH).title,
        onBack: () => router.push(CHAT_PATH),
      };
}

function Vote({
  view,
  page,
  path,
  onClose,
}: {
  view: RushBidVoteView;
  page: RushBidVotePage;
  path: { from: string; onBack: () => void };
  onClose: () => void;
}) {
  const { hold } = usePaidWriteHold();
  const { ref, width } = useElementWidth<HTMLDivElement>();
  const stageRef = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const { stage, headerAction } = view;
  const { ask, asked } = page;

  const { groups } = view;
  const stageKey = stage?.key;
  // Whoever is up next is read from their name down.
  useEffect(() => {
    for (const { current: box } of [scrollerRef, stageRef]) {
      if (box) box.scrollTop = 0;
    }
  }, [stageKey]);
  const stacked = width !== null && width < size.askColumn;
  const tight = width !== null && width < PANE_TIGHT_WIDTH;
  const look = (nameId: string) => {
    page.look(nameId);
    // Under the stage, the list may have scrolled it away.
    if (stacked) scrollWithin(stageRef.current, { block: "start" });
  };

  return (
    <Pane width="fill">
      <PaneHeader
        path={path}
        title={view.titleLine}
        // With no room beside the title, the runner's action is behind "...".
        more={
          headerAction && tight
            ? [
                {
                  label: headerAction.label,
                  track: `Bid vote: ${headerAction.key}`,
                  icon: <Symbol name="vote" />,
                  disabled: hold !== null || headerAction.disabled,
                  onSelect: () => ask(headerAction),
                },
              ]
            : undefined
        }
        action={
          headerAction && !tight ? (
            <BidVoteActionButton
              action={headerAction}
              hold={hold}
              onTake={ask}
            />
          ) : undefined
        }
        onClose={onClose}
      />
      <div ref={ref} className="fr:flex fr:min-h-0 fr:flex-1 fr:flex-col">
        {stage ? (
          <div
            ref={scrollerRef}
            className={cn(
              "fr:mx-auto fr:flex fr:min-h-0 fr:w-full fr:flex-1",
              stacked
                ? "fr:max-w-ask-column fr:flex-col fr:overflow-y-auto"
                : groups.length > 0
                  ? "fr:max-w-dialog-split fr:gap-2"
                  : "fr:max-w-ask-column",
            )}
          >
            <div
              ref={stageRef}
              className={cn(
                COLUMN_CLASS,
                stacked
                  ? "fr:shrink-0"
                  : "fr:min-w-0 fr:flex-1 fr:overflow-y-auto",
              )}
            >
              <BidVoteStage
                view={view}
                name={stage}
                large={view.onWall && !stacked}
                hold={hold}
                onAnswer={(answer) => page.answer(stage, answer)}
                onTake={ask}
              />
            </div>
            {groups.length > 0 ? (
              <div
                className={cn(
                  COLUMN_CLASS,
                  "fr:flex fr:shrink-0 fr:flex-col fr:gap-4",
                  !stacked && "fr:w-2/5 fr:overflow-y-auto",
                )}
              >
                {groups.map((group) => (
                  <Names
                    key={group.title}
                    group={group}
                    shown={stage.nameId}
                    onLook={look}
                    follows={!stacked}
                  />
                ))}
              </div>
            ) : null}
          </div>
        ) : (
          <PaneBody tight={tight}>
            <BidVoteList
              view={view}
              stacked={width !== null && width < size.paneNarrow}
              hold={hold}
              onAnswer={page.answer}
              onTake={ask}
            />
          </PaneBody>
        )}
      </div>
      <Dialog
        open={asked !== null}
        onOpenChange={(open) => !open && page.cancel()}
        title={asked?.confirm.title ?? ""}
        line={asked?.confirm.body}
        track="Bid vote: confirm"
        actions={
          <>
            <Button label={CONTROL_WORDS.cancel} onClick={page.cancel} />
            <Button
              label={asked?.confirm.action ?? ""}
              variant="danger"
              track={`Bid vote: ${asked?.key} confirmed`}
              unmet={hold ?? asked?.why ?? null}
              pending={asked?.disabled && asked.why === null}
              onClick={page.confirm}
            />
          </>
        }
      />
    </Pane>
  );
}

/** Clear of its own scroller's edge, so no card's shadow is cut by it. */
const COLUMN_CLASS = "fr:px-4 fr:pt-1 fr:pb-6";

/**
 * Everybody else in the vote, or, in the room, all of them in its order: where
 * each stands, a ring round the one on the stage, and the way to another.
 */
function Names({
  group: { title, names },
  shown,
  onLook,
  follows,
}: {
  group: RushBidVoteGroup;
  /** The name on the stage. */
  shown: string;
  onLook: (nameId: string) => void;
  /** It scrolls by itself, so it keeps the one on the stage in view. */
  follows: boolean;
}) {
  const current = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (follows) scrollWithin(current.current);
  }, [follows, shown]);
  return (
    <section>
      <SectionHeader title={title} count={names.length} />
      <ol className="fr:m-0 fr:flex fr:list-none fr:flex-col fr:gap-2.5 fr:p-0">
        {names.map((name) => {
          const up = name.nameId === shown;
          return (
            <li key={name.nameId} ref={up ? current : undefined}>
              <button
                {...pressAttributes("Bid vote: name")}
                type="button"
                aria-label={name.standing.spoken}
                aria-current={up ? "true" : undefined}
                onClick={() => onLook(name.nameId)}
                className={cn(
                  "fr:block fr:w-full fr:cursor-pointer fr:rounded-group fr:border-0 fr:bg-transparent fr:p-0 fr:text-left fr:font-sans",
                  up &&
                    "fr:ring-2 fr:ring-text fr:ring-offset-2 fr:ring-offset-pane",
                  FOCUS_CLASS,
                )}
              >
                <ProspectCard
                  initials={name.initials}
                  color={RUSH_BID_COLOUR}
                  name={name.name}
                  line={
                    name.standing.word ??
                    (name.phase === "voting" ? name.line : null)
                  }
                />
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
