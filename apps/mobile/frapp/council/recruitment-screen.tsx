import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { COUNCIL_FORM_WORDS } from "@repo/hooks/council-form";
import {
  COUNCIL_RECRUITMENT_VIEWS as VIEWS,
  COUNCIL_RECRUITMENT_WORDS as WORDS,
  councilDuplicatesLine,
  councilSeasonOpen,
  councilSeasonStanding,
  councilStats,
  type CouncilSeason,
} from "@repo/hooks/council-recruitment";
import { isCouncilRecruitmentOff } from "@repo/hooks/use-council-recruitment";
import { useCouncilRecruitmentList } from "@repo/hooks/use-council-recruitment-page";
import { WarnStrip } from "../recruitment/warn-strip";
import {
  councilCandidatePath,
  councilRecruitmentChapterPath,
  SHELL_PATHS,
} from "../shell/places";
import { ReadOnlyRow } from "../shell/read-only-row";
import { useShellAccess } from "../shell/use-shell-access";
import { useShellNav } from "../shell/use-shell-nav";
import { color, size, space, text } from "@repo/theme/phone";
import { ActionBar } from "../ui/action-bar";
import { ActiveFilterChips, FilterRowsBody } from "../ui/active-filter-chips";
import { Button, NewButton } from "../ui/button";
import { EmptyPlace, NothingFound } from "../ui/empty-place";
import { SearchField } from "../ui/field";
import { FilterButton } from "../ui/filter-button";
import { Header } from "../ui/header";
import type { MenuEntry } from "../ui/menu";
import { Screen } from "../ui/screen";

import { ViewSwitch } from "../ui/segments";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { CouncilNotice } from "./council-notice";
import { useDrawnRows } from "./drawn-rows";
import { CandidateRows, ChapterRows, Stats } from "./recruitment-rows";
import { CouncilCompareSheet, SeasonSheet } from "./recruitment-sheets";

/**
 * A council's Recruitment on the phone (#8788; boards rp-1 and rp-2), web's
 * `recruitment-page.tsx` on the same page state (`useCouncilRecruitmentList`),
 * pushed from the council's page: everyone who filled out a form with the
 * form they came in on, or the same people by chapter. A row pushes its own
 * screen.
 *
 * Several hundred rows are drawn a screenful or so at a time as the member
 * scrolls. The list as a spreadsheet stays on web, where one is opened. While
 * a season is open, Share form floats at the foot (`form-screen.tsx`).
 */
export function CouncilRecruitmentScreen() {
  const nav = useShellNav();
  const { access } = useShellAccess();
  const page = useCouncilRecruitmentList(access);
  const { data, season, ended, manage, view } = page;
  const [editing, setEditing] = useState<CouncilSeason | "new" | null>(null);
  const [comparing, setComparing] = useState(false);
  const rows = useDrawnRows("council-recruitment");

  const people = data !== undefined && data.candidates.length > 0;
  const open = season !== null && councilSeasonOpen(season);
  const openForm = () => nav(SHELL_PATHS.councilForm);
  const more: MenuEntry[] = [];
  if (data && page.allowed && !open) {
    more.push({
      label: COUNCIL_FORM_WORDS.title,
      icon: "qrCode",
      onSelect: openForm,
    });
  }
  if (data && manage && season) {
    more.push(
      {
        label: WORDS.editSeason,
        icon: "edit",
        onSelect: () => setEditing(season),
      },
      {
        label: WORDS.newSeason,
        icon: "plus",
        onSelect: () => setEditing("new"),
      },
    );
  }
  if (page.allowed && page.seasons.length > 1) {
    // The phone's menu has no menu inside it: each season is its own row.
    if (more.length > 0) more.push("separator");
    more.push(
      ...page.seasons.map((each) => ({
        label: each.term,
        track: "council-recruitment: season",
        icon: "calendar" as const,
        checked: each.term === (season?.term ?? page.term),
        onSelect: () => page.setTerm(each.term),
      })),
    );
  }

  // Nobody on it yet: a new council's first season is made from here.
  const nobodyYet = (
    <EmptyPlace
      place="councilRecruitment"
      onAdd={manage && season === null ? () => setEditing("new") : undefined}
    />
  );
  const nothingFound = (line: string) => (
    <NothingFound
      query={page.query}
      line={line}
      onClear={page.query.trim() ? () => page.setQuery("") : undefined}
    />
  );
  let body;
  if (page.known && !page.allowed) {
    body = (
      <EmptyLine
        line={access.recruitmentModel === "none" ? WORDS.off : WORDS.noAccess}
      />
    );
  } else if (!data) {
    body = isCouncilRecruitmentOff(page.list.error) ? (
      <EmptyLine line={WORDS.off} />
    ) : page.list.isError ? (
      <View style={styles.inset}>
        <ErrorCard
          title={WORDS.cantLoad}
          error={page.list.error}
          retrying={page.list.isFetching}
          onRetry={() => void page.list.refetch()}
        />
      </View>
    ) : (
      <Skeleton label={WORDS.loading}>
        <SkeletonRow lead="person" />
        <SkeletonRow lead="person" />
        <SkeletonRow lead="person" />
        <SkeletonRow lead="person" />
      </Skeleton>
    );
  } else if (view === "candidates") {
    body = !people ? (
      ended ? (
        <EmptyLine line={WORDS.noneSignedUp} />
      ) : (
        nobodyYet
      )
    ) : page.shown.length === 0 ? (
      nothingFound(WORDS.noMatch)
    ) : (
      <CandidateRows
        candidates={page.shown.slice(0, rows.drawn)}
        chapters={page.chapters}
        onOpen={(id) => nav(councilCandidatePath(id))}
      />
    );
  } else {
    body =
      data.chapters.length === 0 ? (
        season ? (
          <EmptyPlace place="chapters" />
        ) : (
          nobodyYet
        )
      ) : page.shownChapters.length === 0 ? (
        nothingFound(WORDS.noChapterMatch)
      ) : (
        <ChapterRows
          chapters={page.shownChapters}
          ended={ended}
          onOpen={(id) => nav(councilRecruitmentChapterPath(id))}
        />
      );
  }

  const searches =
    people || (view === "chapters" && (data?.chapters.length ?? 0) > 0);
  return (
    <Screen
      refreshable
      keep={`council-recruitment:${view}`}
      onScroll={(at) =>
        rows.grow(at, view === "candidates" ? page.shown.length : 0)
      }
      bar={
        data && open ? (
          <ActionBar
            main={{
              label: COUNCIL_FORM_WORDS.shareForm,
              symbol: "qrCode",
              onPress: openForm,
            }}
          />
        ) : undefined
      }
      header={
        <Header
          lead="back"
          title={WORDS.title}
          titleBelow
          views={
            page.allowed ? (
              <ViewSwitch
                label={WORDS.views}
                views={VIEWS}
                value={view}
                onChange={page.setView}
              />
            ) : undefined
          }
          filter={
            people && view === "candidates" ? (
              <FilterButton count={page.filterCount}>
                <FilterRowsBody filters={page.filters} />
              </FilterButton>
            ) : undefined
          }
          action={
            data && manage && season === null ? (
              <NewButton
                thing={WORDS.season}
                onPress={() => setEditing("new")}
              />
            ) : undefined
          }
          more={more}
        />
      }
    >
      <CouncilNotice />
      <View style={styles.body}>
        <ReadOnlyRow />
        {data ? (
          <Text style={[styles.standing, styles.inset]}>
            {season
              ? `${season.term} · ${councilSeasonStanding(season)}`
              : WORDS.noSeason}
          </Text>
        ) : null}
        {data && people ? <Stats stats={councilStats(data)} /> : null}
        {searches ? (
          <View style={styles.inset}>
            <SearchField
              value={page.query}
              onChange={page.setQuery}
              placeholder={WORDS.search}
            />
          </View>
        ) : null}
        {view === "candidates" && people && page.filterCount > 0 ? (
          <View style={styles.inset}>
            <ActiveFilterChips filters={page.filters} />
          </View>
        ) : null}
        {view === "candidates" && people && page.pairsFailed ? (
          <View style={styles.inset}>
            <WarnStrip
              symbol="possibleDuplicate"
              lead={WORDS.cantCheck}
              action={
                <Button
                  size="small"
                  label={WORDS.retry}
                  pending={page.pairsRetrying}
                  onPress={page.retryPairs}
                />
              }
            />
          </View>
        ) : null}
        {view === "candidates" && people && page.pairs.length > 0 ? (
          <View style={styles.inset}>
            <WarnStrip
              symbol="possibleDuplicate"
              lead={councilDuplicatesLine(page.pairs.length)}
              action={
                <Button
                  size="small"
                  label={WORDS.compare}
                  onPress={() => setComparing(true)}
                />
              }
            />
          </View>
        ) : null}
        {body}
      </View>
      {editing ? (
        <SeasonSheet
          season={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(saved) => {
            setEditing(null);
            page.setTerm(saved.term);
          }}
        />
      ) : null}
      {comparing && data ? (
        <CouncilCompareSheet
          pairs={page.pairs}
          list={data}
          onClose={() => setComparing(false)}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[4] },
  inset: { paddingHorizontal: size.screenInset },
  standing: { ...text("meta"), color: color.textMuted },
});
