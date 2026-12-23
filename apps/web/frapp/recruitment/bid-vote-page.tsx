"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  RUSH_BOARD_WORDS,
  rushPipelineAccess,
  useCurrentChapter,
  useMyPermissions,
} from "@repo/hooks";
import type {
  RushBidVoteNameView,
  RushBidVoteView,
} from "@repo/hooks/rush-bid-vote";
import { RUSH_BID_VOTE_WORDS as WORDS } from "@repo/hooks/rush-bid-vote-words";
import {
  useRushBidVotePage,
  type RushBidVotePage,
} from "@repo/hooks/use-rush-bid-vote";
import { memberViewVocabulary, vocab } from "@repo/org-archetypes";
import { container, size } from "@repo/theme/tokens";
import { CONTROL_WORDS, WEB_ADDRESS_PARAMS } from "@repo/validation";
import { closeAddress } from "@/lib/address/address";
import { useChapterModules, usePaidWriteHold } from "../chat/chapter-modules";
import { CHAT_PATH, PLACE_PATHS, shellPage } from "../shell/pages";
import { useOpenedFrom } from "../shell/place-address";
import { attachBidVote } from "../shell/use-bid-vote-live";
import { useWholeWindowForm } from "../shell/use-window-form";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { Dialog } from "../ui/dialog";
import { useElementWidth } from "../ui/element-width";
import { Face } from "../ui/face";
import { FOCUS_CLASS } from "../ui/focus";
import { HoverWord } from "../ui/hover-word";
import { Pane, PaneBody } from "../ui/pane";
import { PANE_TIGHT_WIDTH, PaneHeader } from "../ui/pane-header";
import { pressAttributes } from "../ui/press-name";
import { Group } from "../ui/row";
import { scrollWithin } from "../ui/scroll-within";
import { SectionHeader } from "../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { StatusGlyph } from "../ui/status-symbol";
import { S } from "../ui/symbol";
import { clearFailure, tellAs } from "../ui/toast";
import { BidVoteList } from "./bid-vote-list";
import {
  BidVoteActionButton,
  BidVoteChips,
  BidVoteStage,
} from "./bid-vote-stage";

const VOTE_PARAM = WEB_ADDRESS_PARAMS.rush.vote;
const FAILURE = "bid-vote-page: line";
const tell = tellAs(FAILURE);
const untell = () => clearFailure(FAILURE);

/** Below this the header has no room for the vote's rules between its title and its controls. */
const RULES_WIDTH = container.twoUp + size.sidebar;
/** Below this the names go under the stage, not beside it. */
const BESIDE_WIDTH = size.listPane + size.memberCard;

/**
 * The chapter's vote on bids (#7674, `spec/behavior/rush.md` § Voting on
 * bids), at `/rush?vote=<id>` in Recruitment's place: in the room, the names
 * listed beside the one being voted on; a vote that stays open, or is over,
 * as a list. Whoever may answer or runs votes can open it, from the bell,
 * Needs you or Recruitment; it needs no way into Recruitment itself.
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
          <EmptyLine>{RUSH_BOARD_WORDS.off(term)}</EmptyLine>
        ) : page.state === "failed" ? (
          <ErrorCard title={WORDS.failed.load} onRetry={page.tryAgain} />
        ) : page.state === "missing" ? (
          <EmptyLine>{WORDS.unavailable}</EmptyLine>
        ) : (
          <Skeleton label={WORDS.title}>
            <Group>
              <SkeletonRow />
              <SkeletonRow width="short" />
              <SkeletonRow />
            </Group>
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
  const { stage, headerAction } = view;
  const { ask, asked } = page;

  const stacked = width !== null && width < BESIDE_WIDTH;
  const beside = view.rail && !stacked;
  const rulesUp =
    view.layout === "stage" && (width === null || width >= RULES_WIDTH);
  const tight = width !== null && width < PANE_TIGHT_WIDTH;
  const stageWidth =
    width === null ? null : beside ? width - size.listPane : width;
  const look = (nameId: string) => {
    page.look(nameId);
    // Under the stage, the list may have scrolled it away.
    if (stacked) scrollWithin(stageRef.current, { block: "start" });
  };

  return (
    <Pane width="fill">
      <PaneHeader
        path={path}
        title={rulesUp ? WORDS.title : view.titleLine}
        views={
          rulesUp ? (
            <>
              <BidVoteChips chips={view.chips} />
              {view.place ? (
                <span className="fr:mx-2.5 fr:shrink-0 fr:text-label fr:text-text-muted fr:tabular-nums">
                  {view.place}
                </span>
              ) : null}
            </>
          ) : undefined
        }
        // With no room beside the title, the runner's action is behind "...".
        more={
          headerAction && tight
            ? [
                {
                  label: headerAction.label,
                  track: `Bid vote: ${headerAction.key}`,
                  icon: <S.vote aria-hidden="true" />,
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
      <div
        ref={ref}
        className={cn(
          "fr:flex fr:min-h-0 fr:flex-1",
          stacked && "fr:flex-col fr:overflow-y-auto",
        )}
      >
        {beside ? (
          <div className="fr:w-list-pane fr:shrink-0 fr:overflow-y-auto fr:border-r fr:border-line fr:px-3.5 fr:pb-5">
            <Names names={view.names} shown={stage} onLook={look} follows />
          </div>
        ) : null}
        {stage ? (
          <div
            ref={stageRef}
            className={cn(
              "fr:flex fr:min-w-0 fr:flex-col fr:px-pane-pad fr:pt-2.5",
              // Centred in the pane, not in what its header leaves. Over the
              // names it starts at the top, and they follow it.
              stacked
                ? cn("fr:shrink-0 fr:pb-6", !view.rail && "fr:grow")
                : "fr:flex-1 fr:overflow-y-auto fr:pb-pane-header",
            )}
          >
            <BidVoteStage
              key={stage.key}
              view={view}
              name={stage}
              large={stageWidth === null || stageWidth >= size.paneNarrow}
              chips={!rulesUp}
              steady={!(stacked && view.rail)}
              hold={hold}
              onAnswer={(answer) => page.answer(stage, answer)}
              onTake={ask}
            />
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
        {view.rail && stacked ? (
          <div className="fr:border-t fr:border-line fr:px-3.5 fr:pt-3 fr:pb-6">
            <Names names={view.names} shown={stage} onLook={look} />
          </div>
        ) : null}
      </div>
      <Dialog
        open={asked !== null}
        onOpenChange={(open) => !open && page.cancel()}
        title={asked?.confirm.title ?? ""}
        line={asked?.confirm.body}
        track="Bid vote: confirm"
        actions={
          <>
            <Button onClick={page.cancel}>{CONTROL_WORDS.cancel}</Button>
            <Button
              variant="danger"
              track={`Bid vote: ${asked?.key} confirmed`}
              unmet={hold ?? asked?.why ?? null}
              pending={asked?.disabled && asked.why === null}
              onClick={page.confirm}
            >
              {asked?.confirm.action}
            </Button>
          </>
        }
      />
    </Pane>
  );
}

/**
 * Everybody in a vote in the room, in its order: where each stands, the one
 * on the stage in the chapter's colour, and the way to one passed over.
 */
function Names({
  names,
  shown,
  onLook,
  follows = false,
}: {
  names: readonly RushBidVoteNameView[];
  shown: RushBidVoteNameView | null;
  onLook: (nameId: string) => void;
  /** It scrolls by itself, so it keeps the one on the stage in view. */
  follows?: boolean;
}) {
  const current = useRef<HTMLLIElement>(null);
  const shownId = shown?.nameId;
  useEffect(() => {
    if (follows && shownId) scrollWithin(current.current);
  }, [follows, shownId]);
  return (
    <>
      <SectionHeader
        title={WORDS.bidReady}
        count={names.length}
        className="fr:px-1"
      />
      <ol className="fr:m-0 fr:list-none fr:p-0">
        {names.map((name) => (
          <li
            key={name.nameId}
            ref={name.nameId === shownId ? current : undefined}
          >
            <NameRow
              name={name}
              current={name.nameId === shownId}
              onLook={() => onLook(name.nameId)}
            />
          </li>
        ))}
      </ol>
    </>
  );
}

function NameRow({
  name,
  current,
  onLook,
}: {
  name: RushBidVoteNameView;
  current: boolean;
  onLook: () => void;
}) {
  // The result's word: under the pointer on its mark, and as a key reaches the row.
  const [said, setSaid] = useState(false);
  const { mark, word, spoken } = name.rail;
  return (
    <button
      {...pressAttributes("Bid vote: name")}
      type="button"
      aria-label={spoken}
      aria-current={current ? "true" : undefined}
      onClick={onLook}
      onFocus={(event) =>
        setSaid(event.currentTarget.matches(":focus-visible"))
      }
      onBlur={() => setSaid(false)}
      className={cn(
        "fr:flex fr:w-full fr:cursor-pointer fr:items-center fr:gap-3 fr:rounded-control fr:border-0 fr:py-1.5 fr:pr-2.5 fr:pl-3 fr:text-left fr:font-sans fr:text-body fr:text-text fr:transition-colors",
        current
          ? "fr:bg-accent-subtle-bg"
          : "fr:bg-transparent fr:hover:bg-fill-hover",
        FOCUS_CLASS,
      )}
    >
      <span className="fr:min-w-4 fr:text-right fr:text-label fr:text-text-muted fr:tabular-nums">
        {name.number}
      </span>
      <Face size="medium" name={name.name} />
      <span className="fr:min-w-0 fr:flex-1 fr:truncate fr:font-semibold">
        {name.name}
      </span>
      {mark ? (
        <HoverWord word={name.outcome} open={said} onOpenChange={setSaid}>
          <span className="fr:flex">
            <StatusGlyph status={mark === "passed" ? "done" : "excused"} />
          </span>
        </HoverWord>
      ) : word ? (
        <span className="fr:text-meta fr:text-text-muted">{word}</span>
      ) : null}
    </button>
  );
}
