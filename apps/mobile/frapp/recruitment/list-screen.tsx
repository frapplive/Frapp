import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { localIsoDate } from "@repo/formatting";
import {
  RUSH_BOARD_WORDS,
  rushProspectCounts,
  rushWorkSections,
  useNowDate,
  useQueryOnline,
  useRushPipeline,
  useViewerUserId,
  type RushPipelineCandidate,
} from "@repo/hooks";
import { onFirstTry } from "@repo/hooks/first-try";
import { useKeptView } from "@repo/hooks/kept-view";
import { bidVoteBanner, bidVoteLink } from "@repo/hooks/rush-bid-vote";
import { bidReadyCandidates } from "@repo/hooks/rush-bid-vote-start";
import { useRushEntry } from "@repo/hooks/rush-entry";
import { useRushMarks } from "@repo/hooks/rush-marks";
import { rushCanMarkJoined } from "@repo/hooks/rush-prospect-actions";
import {
  RUSH_NO_FILTERS,
  rushFilter,
  rushFilterCount,
  rushFilterRows,
  rushLivePicks,
  type RushFilterPicks,
} from "@repo/hooks/rush-filter-rows";
import { useRunningRushBidVote } from "@repo/hooks/use-rush-bid-vote";
import { asRoute } from "@/lib/href";
import { createStoredPreference } from "@/lib/stored-preference";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { bidVotePath, prospectPath, SHELL_PATHS } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { color, size, space } from "../theme";
import { ActiveFilterChips, FilterRowsBody } from "../ui/active-filter-chips";
import { ReadOnlyRow } from "../shell/read-only-row";
import { Button, NewButton } from "../ui/button";
import { FilterButton } from "../ui/filter-button";
import { Header } from "../ui/header";
import type { MenuEntry } from "../ui/menu";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "../ui/section-header";
import { ViewSwitch } from "../ui/segments";
import {
  EmptyLine,
  ErrorCard,
  Skeleton,
  SkeletonControl,
  SkeletonHeading,
  SkeletonRow,
} from "../ui/states";
import { Symbol } from "../ui/symbol";
import { AddProspectSheet } from "./add-prospect-sheet";
import { BidVoteStartSheet } from "./bid-vote-start-sheet";
import { MARK_SAYS } from "./failed";
import { MoveQuestion, useRecruitmentMover } from "./move-sheet";
import { ProspectRows } from "./prospect-rows";
import { StageBoard } from "./stage-board";
import { RECRUITMENT_LIST_WORDS as WORDS } from "./words";

type ListView = "yours" | "everyone" | "board";

/**
 * Which view this phone last showed, per device (as web keeps Board or List
 * per browser with `@repo/hooks/list-layout`, which reads the browser's
 * storage and holds List or Grid, so it can't serve the phone). The phone's
 * own per-device store is `createStoredPreference`, which keeps chat
 * density too.
 */
const VIEW_PREFERENCE = createStoredPreference<ListView>({
  key: "frapp.rush.view",
  parse: (raw) => (raw === "everyone" || raw === "board" ? raw : "yours"),
  fallback: "yours",
});

/** Test seam: back to a fresh process. */
export function resetRecruitmentViewForTests(): void {
  VIEW_PREFERENCE.resetForTests();
}

/**
 * Recruitment on the phone (#7500, step 3G7 of #6457; R14Phones phone 1 and
 * R15Recruit's chair's phone board), pushed from the chapter's page. Web's
 * `frapp/recruitment/recruitment-page.tsx` for the header's words and
 * order, and its `list.tsx` and `board.tsx` for what the list holds.
 *
 * The header is the chapter's own word for it (`useRushEntry().term`), then
 * Filter (the same rows as web's, `rushFilterRows`), New prospect for who
 * may add one (greyed while the chapter's plan holds writes), and "..."
 * with Sign-ups. Under the title, **Yours** and **Everyone** with how many
 * open prospects each holds; Yours only for a role that can own prospects
 * (`rush:add`), as the Summary's "Yours" is. The chair (`rush:manage`) gets
 * a third view, **Board** (`StageBoard`).
 *
 * While the chapter votes on bids (#7674) one row over every view opens the
 * vote, for whoever answers in it or runs votes. Whoever runs votes also has
 * "Start a vote" in the "..." menu and at Bid ready's heading on the Board.
 *
 * The list is three sections in the order to work them (`rushWorkSections`):
 * Due, Going quiet and On track, each saying it is empty in its own line.
 * The view picked is kept on this phone.
 *
 * Opened by a link by someone whose role or chapter can't use it, the
 * screen goes back once `useRushEntry` has settled.
 */
export function RecruitmentListScreen() {
  const router = useRouter();
  const nav = useShellNav();
  const entry = useRushEntry();
  const { access, term } = entry;
  const pipeline = useRushPipeline({ enabled: entry.show });
  const viewerId = useViewerUserId();
  const hold = usePaidWriteHold();
  const stored = VIEW_PREFERENCE.use();
  const [picks, setPicks] = useKeptView<RushFilterPicks>(
    "recruitment:filters",
    RUSH_NO_FILTERS,
  );
  const [adding, setAdding] = useState(false);
  const [starting, setStarting] = useState(false);
  const mover = useRecruitmentMover();
  const today = localIsoDate(new Date());

  const leave = entry.settled && !entry.show;
  useEffect(() => {
    if (!leave) return;
    if (router.canGoBack()) router.back();
    else router.replace(asRoute(SHELL_PATHS.chapter));
  }, [leave, router]);

  // A stored view this viewer can't have falls back to one they can.
  const view: ListView =
    stored === "board" && !access.manage
      ? access.add
        ? "yours"
        : "everyone"
      : stored === "yours" && !access.add
        ? "everyone"
        : stored;

  const data = pipeline.data;
  const candidates: readonly RushPipelineCandidate[] = data?.candidates ?? [];
  const marks = useRushMarks({
    stages: data?.stages ?? [],
    access,
    says: MARK_SAYS,
  });
  const live = data
    ? rushLivePicks(picks, { candidates, tags: data.tags, viewerId })
    : picks;
  const filtered = data
    ? rushFilter(candidates, live, {
        stages: data.stages,
        viewerId,
        staleDays: data.stale_days,
        today,
        byStage: false,
      })
    : [];
  const filters = data
    ? rushFilterRows({
        picks: live,
        onChange: (patch) => setPicks((current) => ({ ...current, ...patch })),
        candidates,
        stages: data.stages,
        tags: data.tags,
        viewerId,
        byStage: false,
      })
    : [];
  const filterCount = rushFilterCount(live, false);
  const yours = filtered.filter(
    (c) => viewerId !== null && c.owner_id === viewerId,
  );
  const openOf = (list: readonly RushPipelineCandidate[]) =>
    data ? rushProspectCounts(data.stages, list).open : 0;

  const views: { value: ListView; label: string; count?: number }[] = [
    ...(access.add
      ? [
          {
            value: "yours" as const,
            label: WORDS.yours,
            count: data ? openOf(yours) : undefined,
          },
        ]
      : []),
    {
      value: "everyone",
      label: WORDS.everyone,
      count: data ? openOf(filtered) : undefined,
    },
    ...(access.manage
      ? [{ value: "board" as const, label: RUSH_BOARD_WORDS.board }]
      : []),
  ];

  const now = useNowDate();
  const offline = !useQueryOnline();
  const { data: held, isFetched } = useRunningRushBidVote({
    enabled: entry.show,
  });
  const running = held?.vote;
  const banner = running ? bidVoteBanner(running, now) : null;
  const bidReady = data ? bidReadyCandidates(candidates, data.stages) : [];
  const voteLink = data
    ? bidVoteLink({
        runs: access.runVote,
        running,
        fetched: isFetched,
        ready: bidReady.length,
        offline,
      })
    : null;
  const openVote = (voteId: string) => nav(bidVotePath(voteId));
  const startWhy =
    voteLink?.opens === "start" ? (hold.hold ?? voteLink.why) : null;
  const vote = voteLink && {
    label: voteLink.label,
    disabled:
      voteLink.opens === "start" && (voteLink.disabled || startWhy !== null),
    why: startWhy,
    open: () =>
      voteLink.opens === "vote" ? openVote(voteLink.voteId) : setStarting(true),
  };

  const openProspect = (candidate: RushPipelineCandidate) =>
    nav(prospectPath(candidate.id));
  const more: MenuEntry[] = access.view
    ? [
        ...(vote
          ? [
              {
                label: vote.label,
                track: "Bid vote: open from the menu",
                icon: "vote" as const,
                detail: vote.why ?? undefined,
                disabled: vote.disabled,
                onSelect: vote.open,
              },
            ]
          : []),
        {
          label: RUSH_BOARD_WORDS.signups,
          icon: "checkIn",
          onSelect: () => nav(SHELL_PATHS.recruitmentSignups),
        },
      ]
    : [];
  const canMove = access.move && hold.hold === null;

  let body;
  if (!entry.settled || leave) {
    body = <ListSkeleton board={view === "board"} />;
  } else if (!data) {
    body = pipeline.isError ? (
      <View style={styles.inset}>
        <ErrorCard
          title={RUSH_BOARD_WORDS.cantLoad}
          error={pipeline.error}
          retrying={pipeline.isFetching}
          onRetry={() => void pipeline.refetch()}
        />
      </View>
    ) : (
      <ListSkeleton board={view === "board"} />
    );
  } else if (candidates.length === 0) {
    body = (
      <EmptyLine
        line={RUSH_BOARD_WORDS.none}
        action={
          access.add && !hold.chatOnly ? (
            <Button
              size="small"
              variant="quiet"
              label={RUSH_BOARD_WORDS.addOne}
              unmet={hold.hold}
              onPress={() => setAdding(true)}
            />
          ) : undefined
        }
      />
    );
  } else if (filterCount > 0 && filtered.length === 0) {
    body = <EmptyLine line={RUSH_BOARD_WORDS.noMatch} />;
  } else if (view === "board") {
    body = (
      <StageBoard
        stages={data.stages}
        all={candidates}
        shown={filtered}
        canMove={canMove}
        staleDays={data.stale_days}
        today={today}
        vote={vote}
        onOpen={openProspect}
        onMove={mover.request}
        onMarkJoined={(candidate) =>
          hold.hold === null &&
          rushCanMarkJoined(candidate, data.stages, access, viewerId)
            ? () => marks.mark("joined", candidate)
            : null
        }
      />
    );
  } else {
    const sections = rushWorkSections(
      view === "yours" ? yours : filtered,
      data.stale_days,
      today,
    );
    body = sections.map((section) => (
      <View key={section.key}>
        <SectionHeader
          title={section.title}
          count={section.candidates.length}
        />
        {section.candidates.length === 0 ? (
          <EmptyLine line={WORDS.sectionEmpty[section.key]} />
        ) : (
          <ProspectRows
            candidates={section.candidates}
            staleDays={data.stale_days}
            today={today}
            onOpen={openProspect}
          />
        )}
      </View>
    ));
  }

  const working = data !== undefined && entry.show && candidates.length > 0;
  return (
    <Screen
      refreshable
      keep={`recruitment:${view}`}
      header={
        <Header
          lead="back"
          title={term}
          titleBelow
          views={
            // The switch comes with its counts, so its words never move.
            !entry.settled || (entry.show && onFirstTry(pipeline)) ? (
              <SkeletonControl />
            ) : entry.show ? (
              <ViewSwitch
                label={RUSH_BOARD_WORDS.views}
                views={views}
                value={view}
                onChange={(next) => VIEW_PREFERENCE.set(next)}
              />
            ) : undefined
          }
          filter={
            working ? (
              <FilterButton count={filterCount}>
                <FilterRowsBody filters={filters} />
              </FilterButton>
            ) : undefined
          }
          action={
            access.add && entry.show && !hold.chatOnly ? (
              <NewButton
                thing={RUSH_BOARD_WORDS.prospect}
                unmet={hold.hold}
                onPress={() => setAdding(true)}
              />
            ) : undefined
          }
          more={more}
        />
      }
    >
      <View style={styles.body}>
        <ReadOnlyRow />
        {/* Its place stands while the list loads, so the rows land on their bars. */}
        {banner || working || data === undefined ? (
          <View style={styles.top}>
            {banner ? (
              <Group>
                <Row
                  track="Bid vote: open from the top row"
                  lead={<Symbol name="vote" tint={color.textMuted} />}
                  title={banner.title}
                  meta={banner.detail}
                  trailing={
                    <Symbol name="open" size="small" tint={color.textMuted} />
                  }
                  onOpen={() => openVote(banner.voteId)}
                />
              </Group>
            ) : null}
            {filterCount > 0 ? (
              <View style={styles.inset}>
                <ActiveFilterChips filters={filters} />
              </View>
            ) : null}
          </View>
        ) : null}
        {body}
      </View>
      {access.add ? (
        <AddProspectSheet open={adding} onClose={() => setAdding(false)} />
      ) : null}
      <MoveQuestion mover={mover} />
      {starting ? (
        <BidVoteStartSheet
          ready={bidReady}
          onClose={() => setStarting(false)}
          onStarted={(voteId) => {
            setStarting(false);
            openVote(voteId);
          }}
        />
      ) : null}
    </Screen>
  );
}

/** The list's first section, or the board's stages over the picked one. */
function ListSkeleton({ board }: { board: boolean }) {
  return (
    <Skeleton label={RUSH_BOARD_WORDS.loading}>
      {board ? (
        <View style={styles.stages}>
          <SkeletonControl size="chip" />
          <SkeletonControl size="chip" />
          <SkeletonControl size="chip" />
        </View>
      ) : null}
      <SkeletonHeading over="section" />
      <Group>
        <SkeletonRow />
        <SkeletonRow width="short" />
        <SkeletonRow />
        <SkeletonRow width="short" />
      </Group>
    </Skeleton>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[4] },
  top: { gap: space[4] },
  inset: { paddingHorizontal: size.screenInset },
  // As `StageBoard` spaces its chips.
  stages: {
    flexDirection: "row",
    gap: space[2],
    marginBottom: space[2],
    paddingHorizontal: size.screenInset,
  },
});
