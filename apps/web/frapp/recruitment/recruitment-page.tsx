"use client";

import { useEffect, useState } from "react";
import { localIsoDate } from "@repo/formatting";
import {
  RUSH_BOARD_WORDS,
  rushProspectCounts,
  useViewerUserId,
  type RushPipelineCandidate,
} from "@repo/hooks";
import { matchesWordStarts } from "@repo/hooks/fuzzy-match";
import { useKeptView } from "@repo/hooks/kept-view";
import {
  RUSH_CLOSED_STAGES,
  rushFilter,
  rushFilterCount,
  rushFilterRows,
  rushLivePicks,
} from "@repo/hooks/rush-filter-rows";
import {
  RUSH_LIST_DEFAULT_SORT,
  type RushListSort,
} from "@repo/hooks/rush-list";
import { useRushMarks } from "@repo/hooks/rush-marks";
import { rushCanMarkJoined } from "@repo/hooks/rush-prospect-actions";
import { useRunningRushBidVote } from "@repo/hooks/use-rush-bid-vote";
import { RUSH_BOUNTY_WORDS } from "@repo/validation";
import { ActiveFilterChips } from "@repo/ui/web/active-filter-chips";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { EmptyPlace, NothingFound } from "@repo/ui/web/empty-place";
import { SearchField } from "@repo/ui/web/field";
import { FilterRowsBody } from "@repo/ui/web/filters";
import { LinkButton } from "@repo/ui/web/link-button";
import { ViewSwitch } from "@repo/ui/web/segments";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { useListSteps } from "../shell/list-steps";
import { ReadOnlyRow } from "../shell/read-only-row";
import { useOpenId } from "../shell/use-address";
import { useWindowForm } from "../shell/use-window-form";
import { Pane, PaneBody } from "../ui/pane";
import { FilterButton, NewButton, PaneHeader } from "../ui/pane-header";
import { BidVoteBanner, BidVoteLink } from "./bid-vote-start";
import { RecruitmentBounties } from "./bounties";
import { Board } from "./board";
import { AddProspectDialog } from "./dialogs";
import { RUSH_SAYS } from "./failed";
import { ProspectList } from "./list";
import { RecruitmentBars } from "./recruitment-bars";
import { RecruitmentSignups } from "./signups";
import { RecruitmentSummary } from "./summary";
import { useProspectMoves } from "./use-prospect-moves";
import { useRecruitmentReads } from "./use-recruitment-reads";
import {
  useRecruitmentView,
  type RecruitmentView,
} from "./use-recruitment-view";

const VIEWS = [
  { value: "board", label: RUSH_BOARD_WORDS.board },
  { value: "list", label: RUSH_BOARD_WORDS.list },
  { value: "summary", label: RUSH_BOARD_WORDS.summary },
  { value: "signups", label: RUSH_BOARD_WORDS.signups },
  { value: "bounties", label: RUSH_BOUNTY_WORDS.view },
] as const satisfies readonly { value: RecruitmentView; label: string }[];

/** What its rows open, for Up and Down through them. */
const ROWS_OPEN = ["prospect", "signup-code"] as const;

/**
 * Recruitment in the new look (#6457, step 3G1 #7360): under More on web,
 * named in the chapter's own word (Rush, Recruitment, Intake), with Board,
 * List, Summary, Sign-ups and Bounties in the header (R14Board). Board
 * (3G1), List (3G2, #7473), Summary and Sign-ups (3G6, #7499), Bounties
 * (#9507). What opens from it, a
 * prospect, a code, the form, a vote, opens over it (`RecruitmentRecord`).
 *
 * Filters (3G1b, #7472) are the header's one Filter button: Owner, Tag,
 * Follow-up, and Stage on the List (`@repo/hooks/rush-filter-rows`, which
 * the phone's 3G7 reads too), with the ones that are on as removable chips
 * under the header. R14Board draws them as a chip row and R14List the stages
 * as tabs; here there is nothing under the header at rest.
 *
 * Board is where a member lands the first time: Paul left "what a member sees
 * first" open on 11-30 and said he would not ask again until he raises it, so
 * today's default stands. How the rest is kept: `useRecruitmentView`.
 *
 * While the chapter votes on bids, a row over every view opens the vote for
 * whoever has a part in it; whoever runs votes starts one from Bid ready on
 * the board (#7674).
 */
export function RecruitmentPage() {
  const toolsInBody = useWindowForm() === "rail";
  const viewerId = useViewerUserId();
  const { term, access, opens, pipeline, data, trouble } =
    useRecruitmentReads();
  const voteRead = useRunningRushBidVote({ enabled: opens });
  const runningVote = voteRead.data?.vote;
  const hold = usePaidWriteHold();
  const writable = hold.hold === null;
  const { view, setView, picks, pick, query, setQuery, show } =
    useRecruitmentView({ bounties: access.bounties });
  // The bounty board (#9507) is there for whoever can earn on it or run it.
  const views = VIEWS.filter(
    (option) => option.value !== "bounties" || access.bounties,
  );
  const [posting, setPosting] = useState(false);
  const [listSort, setListSort] = useKeptView<RushListSort>(
    "recruitment:sort",
    RUSH_LIST_DEFAULT_SORT,
  );
  const [adding, setAdding] = useState(false);
  const { move, question } = useProspectMoves();
  const openId = useOpenId("prospect");
  const openCode = useOpenId("signup-code");
  const steps = useListSteps(ROWS_OPEN);
  const today = localIsoDate(new Date());

  const candidates: readonly RushPipelineCandidate[] = data?.candidates ?? [];
  const stages = data?.stages ?? [];
  const marks = useRushMarks({ stages, access, says: RUSH_SAYS });
  const typed = query.trim();
  const byStage = view === "list";
  // What the read can still honour: a deleted tag's pick drops out.
  const live = data
    ? rushLivePicks(picks, { candidates, tags: data.tags, viewerId })
    : picks;
  const filtered = data
    ? rushFilter(candidates, live, {
        stages,
        viewerId,
        staleDays: data.stale_days,
        today,
        byStage,
      })
    : [];
  const shown = typed
    ? filtered.filter((c) => matchesWordStarts(c.display_name, typed))
    : filtered;
  const counts = rushProspectCounts(stages, candidates);
  const filters = rushFilterRows({
    picks: live,
    onChange: pick,
    candidates,
    stages,
    tags: data?.tags ?? [],
    viewerId,
    byStage,
  });
  const filterCount = rushFilterCount(live, byStage);
  // The header's counts of who is no longer on the board, each a link to them.
  const elsewhere = [
    ...(counts.joined > 0
      ? [
          {
            label: RUSH_BOARD_WORDS.joinedCount(counts.joined),
            track: "recruitment-page: joined count",
            onSelect: () => show("joined"),
          },
        ]
      : []),
    ...(counts.closed > 0
      ? [
          {
            label: RUSH_BOARD_WORDS.closedCount(counts.closed),
            track: "recruitment-page: closed count",
            onSelect: () => show("closed"),
          },
        ]
      : []),
  ];
  // Before the first prospect, under the board's stages and on the list.
  const noneYet = (
    <EmptyPlace
      place="recruitment"
      onAdd={access.add && !hold.chatOnly ? () => setAdding(true) : undefined}
      unmet={hold.hold}
    />
  );

  // Search and the filters narrow the board and the list; Summary and
  // Sign-ups look at the whole pipeline.
  const narrows = view === "board" || view === "list";
  // Drawn with the views, while the prospects still load, so nothing in the
  // header moves as they arrive (#8867). Only a page known to be empty, or
  // that can't load, has nothing to look for.
  const looks =
    opens && narrows && (data ? candidates.length > 0 : !pipeline.isError);
  const search = looks
    ? {
        value: query,
        onChange: setQuery,
        placeholder: RUSH_BOARD_WORDS.search,
      }
    : undefined;
  // Words typed while it loaded go with the field, or a page with nobody on
  // it would say nobody matches them, with no field to clear.
  const nobody = data !== undefined && candidates.length === 0;
  useEffect(() => {
    if (nobody && query) setQuery("");
  }, [nobody, query, setQuery]);
  // A phone's window has no room for them in the header, so they lead the
  // page, as the Directory's do (#8088).
  const filter = looks ? (
    <FilterButton
      size={toolsInBody ? "base" : "small"}
      folded={toolsInBody}
      count={filterCount}
    >
      <FilterRowsBody filters={filters} />
    </FilterButton>
  ) : undefined;

  let body;
  if (!data) {
    body = trouble ?? <RecruitmentBars list={view !== "board"} />;
  } else if (view === "bounties") {
    body = (
      <RecruitmentBounties
        term={term}
        candidates={candidates}
        today={today}
        writable={writable}
        hold={hold.hold}
        posting={posting}
        onPostingChange={setPosting}
      />
    );
  } else if (view === "summary") {
    body = (
      <RecruitmentSummary
        stages={stages}
        candidates={candidates}
        viewerId={viewerId}
        staleDays={data.stale_days}
        today={today}
        viewResults={access.viewResults}
        openId={openId}
      />
    );
  } else if (view === "signups") {
    body = (
      <RecruitmentSignups
        stages={stages}
        candidates={candidates}
        today={today}
        openId={openId}
        openCode={openCode}
        onGive={() => show("unowned")}
        canManage={access.manage}
        writable={writable}
      />
    );
  } else if (
    // Joined and closed prospects aren't on the board, so a search or a
    // filter that finds only them finds nobody here.
    (typed || filterCount > 0) &&
    (view === "list"
      ? shown.length === 0
      : rushProspectCounts(stages, shown).open === 0)
  ) {
    body = (
      <NothingFound
        query={query}
        line={RUSH_BOARD_WORDS.noMatch}
        onClear={typed ? () => setQuery("") : undefined}
      />
    );
  } else if (view === "board") {
    body = (
      <Board
        stages={stages}
        all={candidates}
        shown={shown}
        canMove={access.move && writable}
        staleDays={data.stale_days}
        today={today}
        openId={openId}
        onMove={move}
        canMarkJoined={(candidate) =>
          writable && rushCanMarkJoined(candidate, stages, access, viewerId)
        }
        onMarkJoined={(candidate) => marks.mark("joined", candidate)}
        bidReadyAction={
          <BidVoteLink
            runs={access.runVote}
            running={runningVote}
            fetched={voteRead.isFetched}
            candidates={candidates}
            stages={stages}
            hold={hold.hold}
          />
        }
        empty={candidates.length === 0 ? noneYet : undefined}
      />
    );
  } else if (candidates.length === 0) {
    body = noneYet;
  } else if (shown.length === 0) {
    // Everyone joined or is closed: the list holds the open ones.
    body = (
      <EmptyLine
        line={RUSH_BOARD_WORDS.noneOpen}
        action={
          counts.closed > 0 ? (
            <LinkButton
              label={RUSH_BOARD_WORDS.seeClosed(counts.closed)}
              track="recruitment-page: see closed"
              onClick={() => show("closed")}
            />
          ) : undefined
        }
      />
    );
  } else {
    body = (
      <ProspectList
        stages={stages}
        candidates={shown}
        access={access}
        hold={hold.hold}
        closed={live.stage === RUSH_CLOSED_STAGES}
        sort={listSort}
        onSortChange={setListSort}
        openId={openId}
        staleDays={data.stale_days}
        today={today}
        onMove={move}
      />
    );
  }

  return (
    <>
      <Pane {...steps}>
        <PaneHeader
          title={term}
          meta={data ? RUSH_BOARD_WORDS.openCount(counts.open) : undefined}
          metaLinks={elsewhere}
          views={
            opens ? (
              <ViewSwitch
                label={RUSH_BOARD_WORDS.views}
                views={views}
                value={view}
                onChange={setView}
              />
            ) : undefined
          }
          search={toolsInBody ? undefined : search}
          filter={toolsInBody ? undefined : filter}
          action={
            view === "bounties" ? (
              access.runBounties && opens && !hold.chatOnly ? (
                <NewButton
                  thing={RUSH_BOUNTY_WORDS.bounty}
                  unmet={hold.hold}
                  onClick={() => setPosting(true)}
                />
              ) : undefined
            ) : access.add && opens && !hold.chatOnly ? (
              <NewButton
                thing={RUSH_BOARD_WORDS.prospect}
                unmet={hold.hold}
                onClick={() => setAdding(true)}
              />
            ) : undefined
          }
        />
        <PaneBody keep={`recruitment:${view}`}>
          <ReadOnlyRow />
          {toolsInBody && search ? (
            // The body scrolls, so the first row keeps room for a focus ring.
            <div className="fr:flex fr:items-center fr:gap-2.5 fr:pt-1">
              <div className="fr:min-w-0 fr:flex-1">
                <SearchField size="base" {...search} />
              </div>
              {filter}
            </div>
          ) : null}
          {data && runningVote ? <BidVoteBanner vote={runningVote} /> : null}
          {data && narrows ? <ActiveFilterChips filters={filters} /> : null}
          {body}
        </PaneBody>
      </Pane>
      {access.add ? (
        <AddProspectDialog open={adding} onOpenChange={setAdding} />
      ) : null}
      {question}
    </>
  );
}
