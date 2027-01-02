import { newThingLabel } from "@repo/validation";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { COUNCIL_FORM_WORDS } from "@repo/hooks/council-form";
import {
  COUNCIL_RECRUITMENT_VIEWS as VIEWS,
  COUNCIL_RECRUITMENT_WORDS as WORDS,
  councilDayGroups,
  councilDuplicatesLine,
  councilSeasonOpen,
  councilStats,
  type CouncilRecruitmentView,
  type CouncilSeason,
} from "@repo/hooks/council-recruitment";
import { isCouncilRecruitmentOff } from "@repo/hooks/use-council-recruitment";
import { useCouncilRecruitmentList } from "@repo/hooks/use-council-recruitment-page";
import { useKeptView } from "@repo/hooks/kept-view";
import { useNowDate } from "@repo/hooks/use-now";
import { AtInset } from "@repo/ui/phone/edge";
import { WarnStrip } from "@repo/ui/phone/warn-strip";
import {
  councilCandidatePath,
  councilRecruitmentChapterPath,
  SHELL_PATHS,
} from "../shell/places";
import { ReadOnlyRow } from "../shell/read-only-row";
import { useShellAccess } from "../shell/use-shell-access";
import { useShellNav } from "../shell/use-shell-nav";
import { color, size, space, text } from "@repo/theme/phone";
import { ActiveFilterChips } from "@repo/ui/phone/active-filter-chips";
import { Button } from "@repo/ui/phone/button";
import { EmptyPlace, NothingFound } from "@repo/ui/phone/empty-place";
import { Header } from "../ui/header";
import type { MenuEntry } from "@repo/ui/phone/menu";
import { Screen } from "../ui/screen";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Group } from "@repo/ui/phone/group";
import { SeasonCard, SeasonCardComing } from "@repo/ui/phone/season-card";
import {
  Skeleton,
  SkeletonHeading,
  SkeletonRow,
} from "@repo/ui/phone/skeleton";
import { CouncilNotice } from "./council-notice";
import { useDrawnRows } from "./drawn-rows";
import { CandidateDays, ChapterRows } from "./recruitment-rows";
import { ViewWord } from "@repo/ui/phone/view-word";
import { CouncilCompareSheet, SeasonSheet } from "./recruitment-sheets";

/**
 * A council's Recruitment on the phone (#8788), web's `recruitment-page.tsx`
 * on the same page state (`useCouncilRecruitmentList`), pushed from the
 * council's page: the season on a card, then everyone who filled out a form
 * under the day they did, or the same people by chapter. A row pushes its own
 * screen.
 *
 * Several hundred rows are drawn a screenful or so at a time as the member
 * scrolls. The list as a spreadsheet stays on web, where one is opened. While
 * a season is open, Share form floats at the foot (`form-screen.tsx`).
 */
export function CouncilRecruitmentScreen({
  opensOn,
}: {
  /** The view a link names; with none, the one it was left on. */
  opensOn?: CouncilRecruitmentView;
} = {}) {
  const nav = useShellNav();
  const { access } = useShellAccess();
  const page = useCouncilRecruitmentList(access);
  const { data, season, ended, manage } = page;
  const [view, setView] = useKeptView<CouncilRecruitmentView>(
    "council-recruitment:view",
    "candidates",
    opensOn,
  );
  const [editing, setEditing] = useState<CouncilSeason | "new" | null>(null);
  const [comparing, setComparing] = useState(false);
  const rows = useDrawnRows("council-recruitment");
  const now = useNowDate();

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
      <ErrorCard
        title={WORDS.cantLoad}
        error={page.list.error}
        retrying={page.list.isFetching}
        onRetry={() => void page.list.refetch()}
      />
    ) : (
      <Skeleton label={WORDS.loading}>
        <View style={styles.body}>
          <AtInset>
            <SeasonCardComing />
          </AtInset>
          <View>
            {view === "candidates" ? <SkeletonHeading /> : null}
            <Group>
              {Array.from({ length: 5 }, (_, row) => (
                <SkeletonRow
                  key={row}
                  lead={view === "candidates" ? "person" : "thing"}
                />
              ))}
            </Group>
          </View>
        </View>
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
      <CandidateDays
        groups={councilDayGroups(page.shown, {
          sort: page.sort,
          drawn: rows.drawn,
          now,
        })}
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
      bar={{
        main:
          data && manage && season === null
            ? {
                label: newThingLabel(WORDS.season),
                track: "New season",
                symbol: "plus",
                onPress: () => setEditing("new"),
              }
            : data && open
              ? {
                  label: COUNCIL_FORM_WORDS.shareForm,
                  symbol: "qrCode",
                  onPress: openForm,
                }
              : null,
        search: searches
          ? {
              value: page.query,
              onChange: page.setQuery,
              placeholder: WORDS.search,
            }
          : null,
      }}
      header={
        <Header
          title={WORDS.title}
          picture="nameTag"
          view={
            page.allowed ? (
              <ViewWord
                label={WORDS.views}
                views={VIEWS}
                value={view}
                onChange={setView}
                filter={
                  people && view === "candidates"
                    ? { rows: page.filters }
                    : undefined
                }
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
        {data && season ? (
          <AtInset>
            <SeasonCard
              season={season}
              stats={councilStats(data, now)}
              now={now}
            />
          </AtInset>
        ) : null}
        {data && !season && !manage ? (
          // Whoever can start one is offered that instead.
          <Text style={[styles.standing, styles.inset]}>{WORDS.noSeason}</Text>
        ) : null}
        {view === "candidates" && people ? (
          <ActiveFilterChips filters={page.filters} />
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
