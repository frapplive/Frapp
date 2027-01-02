"use client";

import { EmptyPlace, NothingFound } from "@repo/ui/web/empty-place";
import { RecruitmentBars } from "./recruitment-bars";
import { useSearchParams } from "next/navigation";
import {
  closeAddress,
  pushAddress,
  replaceAddress,
} from "@/lib/address/address";
import { useEffect, useState } from "react";
import { localIsoDate } from "@repo/formatting";
import {
  RUSH_BOARD_WORDS,
  RUSH_MOVE_WORDS,
  rushProspectCounts,
  rushPipelineAccess,
  useCurrentChapter,
  useMyPermissions,
  useRushMoveRequest,
  useRushPipeline,
  useViewerUserId,
  type RushPipelineCandidate,
  type RushStage,
} from "@repo/hooks";
import {
  RUSH_CLOSED_STAGES,
  RUSH_JOINED,
  RUSH_NO_FILTERS,
  RUSH_NO_OWNER,
  rushFilter,
  rushFilterCount,
  rushFilterRows,
  rushLivePicks,
  type RushFilterPicks,
} from "@repo/hooks/rush-filter-rows";
import { useGoneAfterRecheck } from "@repo/hooks/gone-after-recheck";
import {
  RUSH_LIST_DEFAULT_SORT,
  type RushListSort,
} from "@repo/hooks/rush-list";
import { useListLayout } from "@repo/hooks/list-layout";
import { useRushMarks } from "@repo/hooks/rush-marks";
import { rushCanMarkJoined } from "@repo/hooks/rush-prospect-actions";
import { matchesWordStarts } from "@repo/hooks/fuzzy-match";
import { useKeptView } from "@repo/hooks/kept-view";
import { memberViewVocabulary, vocab } from "@repo/org-archetypes";
import type { RushSignupCode } from "@repo/hooks/rush-signups";
import { useRunningRushBidVote } from "@repo/hooks/use-rush-bid-vote";
import {
  RUSH_BOUNTIES_VIEW,
  RUSH_BOUNTY_WORDS,
  WEB_ADDRESS_PARAMS,
} from "@repo/validation";
import { useChapterModules, usePaidWriteHold } from "../chat/chapter-modules";
import { CHAT_PATH, PLACE_PATHS, shellPage } from "../shell/pages";
import {
  useCameBack,
  useRecordBack,
  useSettleHere,
} from "../shell/place-address";
import { useWindowForm } from "../shell/use-window-form";
import { ActiveFilterChips } from "@repo/ui/web/active-filter-chips";
import { FilterRowsBody } from "@repo/ui/web/filters";
import { ReadOnlyRow } from "../shell/read-only-row";
import { SearchField } from "@repo/ui/web/field";
import { FilterButton, NewButton, PaneHeader } from "../ui/pane-header";
import { LinkButton } from "@repo/ui/web/link-button";
import { Pane, PaneBody } from "../ui/pane";
import { ViewSwitch } from "@repo/ui/web/segments";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { BidVotePage } from "./bid-vote-page";
import { BidVoteBanner, BidVoteLink } from "./bid-vote-start";
import { RecruitmentBounties } from "./bounties";
import { Board } from "./board";
import { CodePane } from "./code-pane";
import { AddProspectDialog, ClosedReasonDialog } from "./dialogs";
import { failed, RUSH_SAYS } from "./failed";
import { ProspectList } from "./list";
import { PROSPECT_WIDTH_CLASS, ProspectPane } from "./prospect-pane";
import { RecruitmentSignups } from "./signups";
import { RecruitmentSummary } from "./summary";
import { SkeletonRecord } from "@repo/ui/web/skeleton";
import { useRouter } from "@repo/ui/web/page-move";

const PROSPECT_PARAM = WEB_ADDRESS_PARAMS.rush.prospect;
const VIEW_PARAM = WEB_ADDRESS_PARAMS.rush.view;
const VOTE_PARAM = WEB_ADDRESS_PARAMS.rush.vote;
/**
 * Today's Follow up view, `/rush?view=follow-up` (#7713): in the new look
 * the Follow-up filter, on when the page first reads the address. Today's
 * page spells it the same (`components/rush/rush-page.tsx`), and goes with
 * it at the sweep.
 */
const RUSH_FOLLOW_UP_VIEW = "follow-up";

type View = "board" | "list" | "summary" | "signups" | "bounties";

const VIEWS = [
  { value: "board", label: RUSH_BOARD_WORDS.board },
  { value: "list", label: RUSH_BOARD_WORDS.list },
  { value: "summary", label: RUSH_BOARD_WORDS.summary },
  { value: "signups", label: RUSH_BOARD_WORDS.signups },
  { value: "bounties", label: RUSH_BOUNTY_WORDS.view },
] as const satisfies readonly { value: View; label: string }[];

/**
 * Recruitment, or at `?vote=<id>` the chapter's vote on bids (#7674), which
 * a voter opens with or without the page it is under.
 */
export function RecruitmentPage() {
  const voteId = useSearchParams().get(VOTE_PARAM);
  return voteId ? <BidVotePage voteId={voteId} /> : <Pipeline />;
}

/**
 * Recruitment in the new look (#6457, step 3G1 #7360): under More on web,
 * named in the chapter's own word (Rush, Recruitment, Intake), with Board,
 * List, Summary and Sign-ups in the header (R14Board). Board (3G1), List
 * (3G2, #7473), Summary and Sign-ups (3G6, #7499). A code picked in
 * Sign-ups opens its QR code beside, where a prospect would.
 *
 * Filters (3G1b, #7472) are the header's one Filter button: Owner, Tag,
 * Follow-up, and Stage on the List (`@repo/hooks/rush-filter-rows`, which
 * the phone's 3G7 reads too), with the ones that are on as removable chips
 * under the header. R14Board draws
 * them as a chip row and R14List the stages as tabs; here there is
 * nothing under the header at rest. The header's "N joined" and "N closed"
 * open the List on those people (3G2, #7473). Today's Follow up view, `?view=follow-up`, opens
 * with the Follow-up filter on (#7713).
 *
 * A prospect opens beside the board or list at `?prospect=<id>` (3G3 and
 * 3G4, #7474 and #7475), as today's page addresses it, so a link opens it
 * and Back closes it: opening pushes the address and closing goes Back over
 * it (`@/lib/address/address`, as the new chat's thread does), so Back never
 * reopens what was closed. An address the read in hand doesn't hold is read
 * again once before it is called gone (#4084's rule, `useGoneAfterRecheck`).
 * Beside it the board or list shares the room with the prospect until that is
 * as wide as one column reads well (576), and takes the rest; in a narrow
 * window the prospect takes the page, with a back crumb to the list
 * (R15Shell's one column).
 *
 * Board and List are remembered on each device, as today
 * (`@repo/hooks/list-layout`), and Board is where a member lands the first
 * time: Paul left "what a member sees first" open on 11-30 and said he would
 * not ask again until he raises it, so today's default stands. Summary and
 * Sign-ups are looks at the whole pipeline, not layouts, so they aren't kept.
 *
 * The page's reads need the `rush` module on, plus `members:view` and
 * `rush:view`, the same rule that draws More's row (`shellPlaces`); without
 * them the page says why in one line.
 *
 * While the chapter votes on bids, a row over every view opens the vote for
 * whoever has a part in it; whoever runs votes starts one from Bid ready on
 * the board (#7674).
 */
function Pipeline() {
  const router = useRouter();
  const params = useSearchParams();
  const windowForm = useWindowForm();
  const single = windowForm !== "wide";
  const viewerId = useViewerUserId();
  const page = shellPage(PLACE_PATHS.recruitment);
  const chapter = useCurrentChapter();
  const term = vocab("recruitment", memberViewVocabulary(chapter.data));
  const permissionsRead = useMyPermissions();
  const access = rushPipelineAccess(permissionsRead.data?.permissions);
  const modules = useChapterModules();
  const moduleOn = modules.status === "ready" && modules.isEnabled("rush");
  const pipeline = useRushPipeline({ enabled: access.view && moduleOn });
  const voteRead = useRunningRushBidVote({ enabled: access.view && moduleOn });
  const runningVote = voteRead.data?.vote;
  const hold = usePaidWriteHold();
  const [layout, setLayout] = useListLayout("rush");
  // A link's ask wins over how the page was left.
  const cameBack = useCameBack();
  const followUp =
    !cameBack && params.get(VIEW_PARAM) === RUSH_FOLLOW_UP_VIEW
      ? { ...RUSH_NO_FILTERS, followUp: true }
      : undefined;
  // `?view=bounties`, where a push about a bounty claim leads (#9507).
  const askedBounties =
    !cameBack && params.get(VIEW_PARAM) === RUSH_BOUNTIES_VIEW;
  const [kept, setLook] = useKeptView<"summary" | "signups" | "bounties" | null>(
    "recruitment:look",
    null,
    askedBounties ? "bounties" : followUp && null,
  );
  // The bounty board (#9507) is there for whoever can earn on it or run it.
  const look = kept === "bounties" && !access.bounties ? null : kept;
  const views = VIEWS.filter(
    (option) => option.value !== "bounties" || access.bounties,
  );
  const [posting, setPosting] = useState(false);
  const view: View = look ?? (layout === "grid" ? "board" : "list");
  const [openCode, setOpenCode] = useState<RushSignupCode | null>(null);
  const [query, setQuery] = useKeptView(
    "recruitment:search",
    "",
    followUp && "",
  );
  // `?view=follow-up` (today's Follow up view) turns Follow-up on, once.
  const [picks, setPicks] = useKeptView<RushFilterPicks>(
    "recruitment:filters",
    RUSH_NO_FILTERS,
    followUp,
  );
  const [listSort, setListSort] = useKeptView<RushListSort>(
    "recruitment:sort",
    RUSH_LIST_DEFAULT_SORT,
  );
  const [adding, setAdding] = useState(false);
  const mover = useRushMoveRequest<RushStage>({
    onError: (candidate, error) =>
      failed(RUSH_MOVE_WORDS.failed(candidate.display_name))(error),
  });
  const today = localIsoDate(new Date());

  const onClose = () => router.push(CHAT_PATH);
  const openId = params.get(PROSPECT_PARAM);
  const openProspect = (candidate: RushPipelineCandidate) => {
    // Opening one over another replaces it, so Back closes the pane rather
    // than walking through every prospect looked at.
    setOpenCode(null);
    const changes = { [PROSPECT_PARAM]: candidate.id };
    if (openId) replaceAddress(changes);
    else pushAddress(changes);
  };
  const openVote = (voteId: string) =>
    pushAddress({ [VOTE_PARAM]: voteId, [PROSPECT_PARAM]: null });
  const prospectBack = useRecordBack({
    to: term,
    onBack: () => closeAddress([PROSPECT_PARAM]),
  });
  const closeProspect = prospectBack.onBack;
  const settle = useSettleHere();
  const setView = (next: View) => {
    if (next === "board" || next === "list") {
      setLook(null);
      setLayout(next === "board" ? "grid" : "list");
    } else {
      setLook(next);
    }
    if (next !== "signups") setOpenCode(null);
  };

  const ready =
    permissionsRead.data !== undefined && modules.status === "ready";
  const data = pipeline.data;
  let body;
  if (modules.status === "offline" || modules.status === "error") {
    body = (
      <ErrorCard
        title={RUSH_BOARD_WORDS.cantOpen(term)}
        onRetry={modules.retry}
      />
    );
  } else if (permissionsRead.isError && !permissionsRead.data) {
    body = (
      <ErrorCard
        title={RUSH_BOARD_WORDS.cantOpen(term)}
        error={permissionsRead.error}
        onRetry={() => void permissionsRead.refetch()}
      />
    );
  } else if (!ready) {
    body = <RecruitmentBars list={view === "list"} />;
  } else if (!moduleOn) {
    body = <EmptyLine line={RUSH_BOARD_WORDS.off(term)} />;
  } else if (!access.view) {
    body = <EmptyLine line={RUSH_BOARD_WORDS.cantSee(term)} />;
  } else if (!data) {
    body = pipeline.isError ? (
      <ErrorCard
        title={RUSH_BOARD_WORDS.cantLoad}
        error={pipeline.error}
        retrying={pipeline.isFetching}
        onRetry={() => void pipeline.refetch()}
      />
    ) : (
      <RecruitmentBars list={view === "list"} />
    );
  }

  const candidates: readonly RushPipelineCandidate[] = data?.candidates ?? [];
  const marks = useRushMarks({
    stages: data?.stages ?? [],
    access,
    says: RUSH_SAYS,
  });
  const typed = query.trim();
  const byStage = view === "list";
  // What the read can still honour: a deleted tag's pick drops out.
  const live = data
    ? rushLivePicks(picks, { candidates, tags: data.tags, viewerId })
    : picks;
  const filtered = data
    ? rushFilter(candidates, live, {
        stages: data.stages,
        viewerId,
        staleDays: data.stale_days,
        today,
        byStage,
      })
    : [];
  const shown = typed
    ? filtered.filter((c) => matchesWordStarts(c.display_name, typed))
    : filtered;
  const counts = rushProspectCounts(data?.stages ?? [], candidates);
  const working = data !== undefined && body === undefined;
  // Search and the filters narrow the board and the list; Summary and
  // Sign-ups look at the whole pipeline.
  const narrows = working && (view === "board" || view === "list");
  const filters = rushFilterRows({
    picks: live,
    onChange: (patch) => setPicks((current) => ({ ...current, ...patch })),
    candidates,
    stages: data?.stages ?? [],
    tags: data?.tags ?? [],
    viewerId,
    byStage,
  });
  const filterCount = rushFilterCount(live, byStage);
  const giveToRecruiters = () => {
    setView("list");
    setPicks({ ...RUSH_NO_FILTERS, owner: RUSH_NO_OWNER });
  };
  const showOnList = (stage: string) => {
    setView("list");
    setPicks((current) => ({ ...current, stage }));
  };
  // The header's counts of who is no longer on the board, each a link to them.
  const elsewhere = [
    ...(counts.joined > 0
      ? [
          {
            label: RUSH_BOARD_WORDS.joinedCount(counts.joined),
            track: "recruitment-page: joined count",
            onSelect: () => showOnList(RUSH_JOINED),
          },
        ]
      : []),
    ...(counts.closed > 0
      ? [
          {
            label: RUSH_BOARD_WORDS.closedCount(counts.closed),
            track: "recruitment-page: closed count",
            onSelect: () => showOnList(RUSH_CLOSED_STAGES),
          },
        ]
      : []),
  ];
  const opened = openId
    ? (candidates.find((c) => c.id === openId) ?? null)
    : null;
  const gone = useGoneAfterRecheck(openId, pipeline, (read, id) =>
    read.candidates.some((c) => c.id === id),
  );
  const writable = hold.hold === null;
  // Before the first prospect, under the board's stages and on the list.
  const noneYet = (
    <EmptyPlace
      place="recruitment"
      onAdd={access.add && !hold.chatOnly ? () => setAdding(true) : undefined}
      unmet={hold.hold}
    />
  );

  // The prospect, once the read can say whether the list holds them.
  const prospect =
    openId && data && access.view && moduleOn ? (
      opened ? (
        <ProspectPane
          key={opened.id}
          candidate={opened}
          stages={data.stages}
          tags={data.tags}
          access={access}
          staleDays={data.stale_days}
          today={today}
          onMove={mover.request}
          onClose={closeProspect}
          back={single ? prospectBack : undefined}
        />
      ) : (
        // Fills like the prospect it stands in for, so nothing jumps when
        // the prospect arrives.
        <Pane
          width="fill"
          className={single ? undefined : PROSPECT_WIDTH_CLASS}
        >
          <PaneHeader
            title={term}
            compact
            back={single ? prospectBack : undefined}
            onClose={single ? undefined : closeProspect}
          />
          <PaneBody>
            {gone ? (
              <EmptyLine line={RUSH_BOARD_WORDS.gone} />
            ) : (
              <SkeletonRecord label={RUSH_BOARD_WORDS.loading} />
            )}
          </PaneBody>
        </Pane>
      )
    ) : null;

  const codePane =
    !prospect && openCode && view === "signups" && working ? (
      <CodePane
        key={openCode.id ?? ""}
        code={openCode}
        onClose={() => setOpenCode(null)}
        back={
          single
            ? { to: RUSH_BOARD_WORDS.signups, onBack: () => setOpenCode(null) }
            : undefined
        }
      />
    ) : null;

  const dialogs = (
    <>
      {access.add ? (
        <AddProspectDialog open={adding} onOpenChange={setAdding} />
      ) : null}
      <ClosedReasonDialog
        // A new question opens on no answer.
        key={
          mover.asking
            ? `${mover.asking.candidate.id}:${mover.asking.stages[0]?.key}`
            : "none"
        }
        asking={mover.asking}
        onCancel={mover.cancel}
        onConfirm={mover.confirm}
      />
    </>
  );

  // Drawn with the views, while the prospects still load, so nothing in the
  // header moves as they arrive (#8867). Only a page known to be empty, or
  // that can't load, has nothing to look for.
  const drawsViews = access.view && moduleOn;
  const looks =
    drawsViews &&
    (view === "board" || view === "list") &&
    (data ? candidates.length > 0 : !pipeline.isError);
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
  // A phone's window has no room for them beside Close, so they lead the
  // page, as the Directory's do (#8088).
  const toolsInBody = windowForm === "rail";
  const filter = looks ? (
    <FilterButton
      size={toolsInBody ? "base" : "small"}
      folded={toolsInBody}
      count={filterCount}
    >
      <FilterRowsBody filters={filters} />
    </FilterButton>
  ) : undefined;

  // A narrow window has room for one column: the prospect takes it.
  if (single && (prospect || codePane)) {
    return (
      <>
        {prospect ?? codePane}
        {dialogs}
      </>
    );
  }

  return (
    <>
      <Pane
        onClickCapture={settle}
        // The list fills, so the row reaches the window's right edge beside
        // the code card, a fixed side pane (#7636). Beside the prospect, the
        // two share the room until the prospect is as wide as it reads well,
        // and the board or list takes the rest.
        width="fill"
      >
        <PaneHeader
          title={term}
          meta={data ? RUSH_BOARD_WORDS.openCount(counts.open) : undefined}
          metaLinks={elsewhere}
          views={
            drawsViews ? (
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
              access.runBounties && moduleOn && !hold.chatOnly ? (
                <NewButton
                  thing={RUSH_BOUNTY_WORDS.bounty}
                  unmet={hold.hold}
                  onClick={() => setPosting(true)}
                />
              ) : undefined
            ) : access.add && moduleOn && !hold.chatOnly ? (
              <NewButton
                thing={RUSH_BOARD_WORDS.prospect}
                unmet={hold.hold}
                onClick={() => setAdding(true)}
              />
            ) : undefined
          }
          onClose={page.closes ? onClose : undefined}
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
          {working && runningVote ? (
            <BidVoteBanner vote={runningVote} onOpen={openVote} />
          ) : null}
          {narrows ? <ActiveFilterChips filters={filters} /> : null}
          {body ??
            (data && view === "bounties" ? (
              <RecruitmentBounties
                term={term}
                candidates={candidates}
                today={today}
                writable={writable}
                hold={hold.hold}
                posting={posting}
                onPostingChange={setPosting}
              />
            ) : data && view === "summary" ? (
              <RecruitmentSummary
                stages={data.stages}
                candidates={candidates}
                viewerId={viewerId}
                staleDays={data.stale_days}
                today={today}
                viewResults={access.viewResults}
                onOpen={openProspect}
              />
            ) : data && view === "signups" ? (
              <RecruitmentSignups
                stages={data.stages}
                candidates={candidates}
                today={today}
                openCode={openCode ? (openCode.id ?? "") : null}
                onOpenCode={setOpenCode}
                onOpen={openProspect}
                onGive={giveToRecruiters}
                canManage={access.manage}
                writable={writable}
              />
            ) : data ? (
              <>
                {/* Joined and closed prospects aren't on the board, so a
                  search or a filter that finds only them finds nobody here. */}
                {(typed || filterCount > 0) &&
                (view === "list"
                  ? shown.length === 0
                  : rushProspectCounts(data.stages, shown).open === 0) ? (
                  <NothingFound
                    query={query}
                    line={RUSH_BOARD_WORDS.noMatch}
                    onClear={typed ? () => setQuery("") : undefined}
                  />
                ) : view === "list" ? (
                  candidates.length === 0 ? (
                    noneYet
                  ) : shown.length === 0 ? (
                    // Everyone joined or is closed: the list holds the open ones.
                    <EmptyLine
                      line={RUSH_BOARD_WORDS.noneOpen}
                      action={
                        counts.closed > 0 ? (
                          <LinkButton
                            label={RUSH_BOARD_WORDS.seeClosed(counts.closed)}
                            track="recruitment-page: see closed"
                            onClick={() => showOnList(RUSH_CLOSED_STAGES)}
                          />
                        ) : undefined
                      }
                    />
                  ) : (
                    <ProspectList
                      stages={data.stages}
                      tags={data.tags}
                      candidates={shown}
                      access={access}
                      hold={hold.hold}
                      closed={live.stage === RUSH_CLOSED_STAGES}
                      sort={listSort}
                      onSortChange={setListSort}
                      openId={openId}
                      staleDays={data.stale_days}
                      today={today}
                      onOpen={openProspect}
                      onMove={mover.request}
                    />
                  )
                ) : (
                  <Board
                    stages={data.stages}
                    all={candidates}
                    shown={shown}
                    canMove={access.move && writable}
                    staleDays={data.stale_days}
                    today={today}
                    openId={openId}
                    onOpen={openProspect}
                    onMove={mover.request}
                    canMarkJoined={(candidate) =>
                      writable &&
                      rushCanMarkJoined(
                        candidate,
                        data.stages,
                        access,
                        viewerId,
                      )
                    }
                    onMarkJoined={(candidate) =>
                      marks.mark("joined", candidate)
                    }
                    bidReadyAction={
                      <BidVoteLink
                        runs={access.runVote}
                        running={runningVote}
                        fetched={voteRead.isFetched}
                        candidates={candidates}
                        stages={data.stages}
                        hold={hold.hold}
                        onOpen={openVote}
                      />
                    }
                    empty={candidates.length === 0 ? noneYet : undefined}
                  />
                )}
              </>
            ) : null)}
        </PaneBody>
      </Pane>
      {prospect ?? codePane}
      {dialogs}
    </>
  );
}
