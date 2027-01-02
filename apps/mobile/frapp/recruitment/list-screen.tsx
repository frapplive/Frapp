import {
  newThingLabel,
  RUSH_BOUNTIES_VIEW,
  RUSH_BOUNTY_WORDS,
} from "@repo/validation";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { localIsoDate } from "@repo/formatting";
import {
  RUSH_BOARD_WORDS,
  RUSH_MOVE_WORDS,
  rushProspectCounts,
  useNowDate,
  useQueryOnline,
  useRushPipeline,
  useViewerUserId,
  type RushPipelineCandidate,
} from "@repo/hooks";
import { onFirstTry } from "@repo/hooks/first-try";
import { matchesWordStarts } from "@repo/hooks/fuzzy-match";
import { useKeptView } from "@repo/hooks/kept-view";
import { bidVoteBanner, bidVoteLink } from "@repo/hooks/rush-bid-vote";
import { bidReadyCandidates } from "@repo/hooks/rush-bid-vote-start";
import { useRushEntry } from "@repo/hooks/rush-entry";
import { useRushMarks } from "@repo/hooks/rush-marks";
import { rushCardMoves } from "@repo/hooks/rush-move";
import { rushPeopleByStage, rushToDo } from "@repo/hooks/rush-people";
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
import { bidVotePath, prospectPath, SHELL_PATHS, TABS } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { size, space } from "@repo/theme/phone";
import { StageDot } from "@repo/ui/phone/prospect";
import { ActiveFilterChips } from "@repo/ui/phone/active-filter-chips";
import { ReadOnlyRow } from "../shell/read-only-row";
import { EmptyPlace, NothingFound } from "@repo/ui/phone/empty-place";
import { Header } from "../ui/header";
import type { MenuEntry } from "@repo/ui/phone/menu";
import { Group } from "@repo/ui/phone/group";
import { Screen } from "../ui/screen";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { LinkButton } from "@repo/ui/phone/link-button";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import {
  Skeleton,
  SkeletonHeading,
  SkeletonRow,
} from "@repo/ui/phone/skeleton";
import { AddProspectSheet } from "./add-prospect-sheet";
import { RecruitmentBounties } from "./bounties";
import { BidVoteStartSheet } from "./bid-vote-start-sheet";
import { RUSH_SAYS } from "./failed";
import { MoveQuestion, useRecruitmentMover } from "./move-sheet";
import { PeopleCards, PeopleRows } from "./people";
import { ViewWord, ViewWordComing } from "@repo/ui/phone/view-word";
import { RECRUITMENT_LIST_WORDS as WORDS } from "./words";
import { PressedTask, TaskStack } from "@repo/ui/phone/task-card";

type ListView = "yours" | "everyone" | "bounties";

/** Which view this phone last showed. */
const VIEW_PREFERENCE = createStoredPreference<ListView>({
  key: "frapp.rush.view",
  parse: (raw) => (raw === "everyone" || raw === "bounties" ? raw : "yours"),
  fallback: "yours",
});

/** Who joined and who was closed start folded away. */
const NONE_OPENED: readonly string[] = [];

/** Test seam: back to a fresh process. */
export function resetRecruitmentViewForTests(): void {
  VIEW_PREFERENCE.resetForTests();
}

/**
 * Recruitment on the phone, opened from the Chapter tab: who to reach out to
 * today and who is going quiet, a card each (`rushToDo`), then everyone under
 * the stage they are in, the furthest along first (`rushPeopleByStage`). Who
 * joined and who was closed are folded at the foot. A search lists the people
 * it finds, whatever stage they are in.
 *
 * The word under the title is **Yours** or **Everyone**, each with how many
 * open prospects it holds, kept on this phone; Yours is only for a role that
 * can own prospects (`rush:add`). The filters are web's (`rushFilterRows`).
 *
 * While the chapter votes on bids (#7674) a card over the list opens the vote,
 * for whoever answers in it or runs votes. Whoever runs votes also has "Start
 * a vote" in the "..." menu and at Bid ready's heading.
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
  const [opened, setOpened] = useKeptView<readonly string[]>(
    "recruitment:opened",
    NONE_OPENED,
  );
  const [adding, setAdding] = useState(false);
  const [starting, setStarting] = useState(false);
  const mover = useRecruitmentMover();
  const today = localIsoDate(new Date());

  // `?view=bounties`, where a push about a bounty claim leads (#9507).
  const askedView = useLocalSearchParams<{ view?: string }>().view;
  useEffect(() => {
    if (askedView === RUSH_BOUNTIES_VIEW && access.bounties) {
      VIEW_PREFERENCE.set("bounties");
    }
  }, [askedView, access.bounties]);

  const leave = entry.settled && !entry.show;
  useEffect(() => {
    if (!leave) return;
    if (router.canGoBack()) router.back();
    else router.replace(asRoute(TABS.chapter.path));
  }, [leave, router]);

  // A stored view this viewer can't have falls back to one they can.
  const [posting, setPosting] = useState(false);
  const view: ListView =
    stored === "bounties"
      ? access.bounties
        ? "bounties"
        : "everyone"
      : access.add
        ? stored
        : "everyone";
  const [typed, setTyped] = useKeptView("recruitment:search", "");
  const query = typed.trim();

  const data = pipeline.data;
  const candidates: readonly RushPipelineCandidate[] = data?.candidates ?? [];
  const marks = useRushMarks({
    stages: data?.stages ?? [],
    access,
    says: RUSH_SAYS,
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
    // The bounty board (#9507), for whoever can earn on it or run it.
    ...(access.bounties
      ? [{ value: "bounties" as const, label: RUSH_BOUNTY_WORDS.view }]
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
  const startWhy = hold.hold ?? voteLink?.why ?? null;

  const openProspect = (candidate: RushPipelineCandidate) =>
    nav(prospectPath(candidate.id));
  const more: MenuEntry[] = access.view
    ? [
        ...(voteLink
          ? [
              {
                label: voteLink.label,
                track: "Bid vote: start from the menu",
                icon: "vote" as const,
                detail: startWhy ?? undefined,
                disabled: voteLink.disabled || startWhy !== null,
                onSelect: () => setStarting(true),
              },
            ]
          : []),
        {
          label: RUSH_BOARD_WORDS.signups,
          icon: "qrCode",
          onSelect: () => nav(SHELL_PATHS.recruitmentSignups),
        },
      ]
    : [];
  const canWrite = hold.hold === null;
  const stages = data?.stages ?? [];
  const presses = {
    stages,
    onOpen: openProspect,
    menuFor:
      access.move && canWrite
        ? (candidate: RushPipelineCandidate): MenuEntry[] =>
            rushCardMoves(candidate, stages).map((stage) => ({
              label: `${RUSH_MOVE_WORDS.moveTo} ${stage.label}`,
              track: "Recruitment: move to",
              icon: "goTo",
              onSelect: () => mover.request(candidate, [stage]),
            }))
        : undefined,
  };
  const rowsOf = (list: readonly RushPipelineCandidate[]) => (
    <PeopleRows
      {...presses}
      candidates={list}
      today={today}
      onMarkJoined={(candidate) =>
        canWrite && rushCanMarkJoined(candidate, stages, access, viewerId)
          ? () => marks.mark("joined", candidate)
          : null
      }
    />
  );

  let body;
  if (!entry.settled || leave) {
    body = <ListSkeleton />;
  } else if (!data) {
    body = pipeline.isError ? (
      <ErrorCard
        title={RUSH_BOARD_WORDS.cantLoad}
        error={pipeline.error}
        retrying={pipeline.isFetching}
        onRetry={() => void pipeline.refetch()}
      />
    ) : (
      <ListSkeleton />
    );
  } else if (view === "bounties") {
    body = (
      <RecruitmentBounties
        term={term}
        candidates={candidates}
        today={today}
        writable={canWrite}
        hold={hold.hold}
        posting={posting}
        onPostingChange={setPosting}
      />
    );
  } else if (candidates.length === 0) {
    body = (
      <EmptyPlace
        place="recruitment"
        onAdd={access.add && !hold.chatOnly ? () => setAdding(true) : undefined}
        unmet={hold.hold}
      />
    );
  } else if (query) {
    const found = filtered.filter((each) =>
      matchesWordStarts(each.display_name, query),
    );
    body = found.length ? (
      rowsOf(found)
    ) : (
      <NothingFound query={query} line={RUSH_BOARD_WORDS.noMatch} />
    );
  } else {
    const people = view === "yours" ? yours : filtered;
    body =
      people.length === 0 ? (
        // The filter can leave out every one that is theirs.
        filterCount > 0 ? (
          <NothingFound query="" line={RUSH_BOARD_WORDS.noMatch} />
        ) : (
          <EmptyLine line={WORDS.noneYours} />
        )
      ) : (
        <>
          {rushToDo(people, data.stale_days, today).map((group) => (
            <View key={group.key} style={styles.section}>
              <SectionHeader title={group.title} count={group.people.length} />
              <PeopleCards {...presses} people={group.people} />
            </View>
          ))}
          {rushPeopleByStage(stages, candidates, people).map((stage) => {
            const folded = stage.over && !opened.includes(stage.id);
            return (
              <View key={stage.id} style={styles.section}>
                <SectionHeader
                  track="Recruitment: fold a stage"
                  lead={<StageDot color={stage.color} />}
                  title={stage.title}
                  count={stage.candidates.length}
                  folded={folded}
                  onFoldedChange={
                    stage.over
                      ? (fold) =>
                          setOpened((held) =>
                            fold
                              ? held.filter((id) => id !== stage.id)
                              : [...held, stage.id],
                          )
                      : undefined
                  }
                  action={
                    voteLink && stage.bidReady ? (
                      <LinkButton
                        label={voteLink.label}
                        track="Bid vote: start from its stage"
                        disabled={voteLink.disabled && startWhy === null}
                        unmet={startWhy}
                        onPress={() => setStarting(true)}
                      />
                    ) : null
                  }
                />
                {folded ? null : rowsOf(stage.candidates)}
              </View>
            );
          })}
        </>
      );
  }

  const working =
    data !== undefined &&
    entry.show &&
    candidates.length > 0 &&
    view !== "bounties";
  return (
    <Screen
      refreshable
      keep={`recruitment:${view}`}
      bar={{
        main:
          view === "bounties"
            ? access.runBounties && entry.show && !hold.chatOnly
              ? {
                  label: newThingLabel(RUSH_BOUNTY_WORDS.bounty),
                  track: "New bounty",
                  symbol: "plus",
                  unmet: hold.hold,
                  onPress: () => setPosting(true),
                }
              : null
            : access.add && entry.show && !hold.chatOnly
              ? {
                  label: newThingLabel(RUSH_BOARD_WORDS.prospect),
                  track: "New prospect",
                  symbol: "invite",
                  unmet: hold.hold,
                  onPress: () => setAdding(true),
                }
              : null,
        search: working
          ? {
              value: typed,
              onChange: setTyped,
              placeholder: RUSH_BOARD_WORDS.search,
            }
          : null,
      }}
      header={
        <Header
          title={term}
          picture="nameTag"
          view={
            // It comes with its counts, so its words never move.
            !entry.settled || (entry.show && onFirstTry(pipeline)) ? (
              <ViewWordComing />
            ) : entry.show ? (
              <ViewWord
                label={RUSH_BOARD_WORDS.views}
                views={views}
                value={view}
                onChange={(next) => VIEW_PREFERENCE.set(next)}
                filter={working ? { rows: filters } : undefined}
              />
            ) : undefined
          }
          more={more}
        />
      }
    >
      <View style={styles.body}>
        <ReadOnlyRow />
        {banner || (filterCount > 0 && view !== "bounties") ? (
          <View style={styles.top}>
            {banner ? (
              <TaskStack>
                <PressedTask
                  track="Bid vote: open from its card"
                  symbol="vote"
                  title={banner.title}
                  line={banner.detail}
                  take={{
                    word: banner.take,
                    label: `${banner.take}, ${banner.title}`,
                    track: "Bid vote: open from its card",
                    unmet: null,
                    pending: false,
                    onPress: () => openVote(banner.voteId),
                  }}
                  onOpen={() => openVote(banner.voteId)}
                />
              </TaskStack>
            ) : null}
            {view === "bounties" ? null : (
              <ActiveFilterChips filters={filters} />
            )}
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

/** Who to reach out to, over the first stage. */
function ListSkeleton() {
  return (
    <Skeleton label={RUSH_BOARD_WORDS.loading}>
      <SkeletonHeading />
      <Group>
        <SkeletonRow lead="person" />
        <SkeletonRow lead="person" width="short" />
        <SkeletonRow lead="person" />
        <SkeletonRow lead="person" width="short" />
      </Group>
    </Skeleton>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[5] },
  top: { gap: space[4] },
  section: { gap: space[1.5] },
  inset: { paddingHorizontal: size.screenInset },
});
