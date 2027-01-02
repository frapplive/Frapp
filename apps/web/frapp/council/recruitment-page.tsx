"use client";

import { useState } from "react";
import { exportFileName, rowsToCsv } from "@repo/formatting";
import {
  COUNCIL_RECRUITMENT_VIEWS as VIEWS,
  COUNCIL_RECRUITMENT_WORDS as WORDS,
  councilDuplicatesLine,
  councilExportRows,
  councilSeasonOpen,
  councilSorted,
  councilStats,
  type CouncilMasterList,
  type CouncilRecruitmentView,
  type CouncilSeason,
} from "@repo/hooks/council-recruitment";
import { COUNCIL_FORM_WORDS } from "@repo/hooks/council-form";
import { useCouncilRecruitmentList } from "@repo/hooks/use-council-recruitment-page";
import { useFirstHold } from "@repo/hooks/first-try";
import { useNowDate } from "@repo/hooks/use-now";
import { WEB_ADDRESS_PARAMS } from "@repo/validation";
import { downloadBlob } from "../download";
import { WarnStrip } from "@repo/ui/web/warn-strip";
import { useListSteps } from "../shell/list-steps";
import { PAGE_PATHS, shellPage } from "../shell/pages";
import { ReadOnlyRow } from "../shell/read-only-row";
import { useShellAccess } from "../shell/use-shell-access";
import { useAddress, useOpenId } from "../shell/use-address";
import { ActiveFilterChips } from "@repo/ui/web/active-filter-chips";
import { FilterRowsBody } from "@repo/ui/web/filters";
import { Button } from "@repo/ui/web/button";
import { EmptyPlace, NothingFound } from "@repo/ui/web/empty-place";
import type { MenuEntry } from "@repo/ui/web/menu";
import { Pane, PaneBody } from "../ui/pane";
import { usePaneFrame } from "../ui/pane-frame";
import { FilterButton, NewButton, PaneHeader } from "../ui/pane-header";
import { ViewSwitch } from "@repo/ui/web/segments";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { Group } from "@repo/ui/web/group";
import { SeasonCard, SeasonCardComing } from "@repo/ui/web/season-card";
import { Skeleton, SkeletonRow, SkeletonWords } from "@repo/ui/web/skeleton";
import { COUNCIL_FORM_ADDRESS } from "./recruitment-address";
import { CouncilCompareDialog, SeasonDialog } from "./recruitment-dialogs";
import {
  CandidateTable,
  ChapterTable,
  JoinedByChapter,
} from "./recruitment-tables";
import { councilRecruitmentTrouble } from "./recruitment-trouble";
import { useCouncilView } from "./use-council-view";
import { useRouter, useSearchParams } from "@repo/ui/web/page-move";

const PARAMS = WEB_ADDRESS_PARAMS.councilRecruitment;
/** What its rows open, for Up and Down through them. */
const ROWS_OPEN = ["candidate", "recruiting-chapter"] as const;

/**
 * A council's Recruitment (#8788): the season on a card with its numbers,
 * then one master list of everyone who filled out a member chapter's form or
 * the council's own, with every chapter they picked. The form they came in on
 * is on their own page. Chapters is the same people counted by chapter, and
 * once the season has ended, who joined where.
 *
 * A candidate, a chapter and the form open over it
 * (`CouncilRecruitmentRecord`), and the season's card gives its room to the
 * first two.
 *
 * `council:recruitment_view` reads it. `council:recruitment_manage` also
 * makes seasons, sees phone numbers and settles two sign-ups of one person.
 * The season shown is the open one, else the next, else the last; the "..."
 * holds the others, and Download, which is the main button once the season
 * has ended. While a season is open the main button is Share form, the
 * council's own sign-up form.
 */
export function CouncilRecruitmentPage() {
  const router = useRouter();
  const params = useSearchParams();
  const { replace } = useAddress();
  const frame = usePaneFrame();
  const { title } = shellPage(PAGE_PATHS.councilRecruitment);
  const { access } = useShellAccess();
  const page = useCouncilRecruitmentList(access, params.get(PARAMS.season));
  const [view, setView] = useCouncilView<CouncilRecruitmentView>(
    PARAMS.view,
    VIEWS,
  );
  const {
    allowed,
    manage,
    list,
    data,
    chapters,
    season,
    ended,
    term,
    seasons,
    query,
    setQuery,
    sort,
    setSort,
    pairs,
    pairsFailed,
    pairsRetrying,
    retryPairs,
    filterCount,
    filters,
    shown,
    shownChapters,
  } = page;
  const [editing, setEditing] = useState<CouncilSeason | "new" | null>(null);
  const [comparing, setComparing] = useState(false);

  const trouble = councilRecruitmentTrouble(access, page);
  // The header's controls come in with the list they work on, all at once, so
  // none slides along to make room for the next.
  const coming = useFirstHold(!data && !list.isError);

  // The record open over the list ---------------------------------------------
  const openCandidate = useOpenId("candidate");
  const openChapter = useOpenId("recruiting-chapter");
  const recordOpen = openCandidate !== null || openChapter !== null;
  const steps = useListSteps(ROWS_OPEN);
  const openForm = () => router.push(COUNCIL_FORM_ADDRESS);
  // Another season is another list: whoever was open isn't carried into it.
  const showSeason = (name: string) => {
    replace({ [PARAMS.season]: name });
    if (recordOpen) frame?.onClearSide();
  };

  // What the list shows, or everyone from Chapters.
  const exported =
    view === "candidates" ? shown : councilSorted(data?.candidates ?? [], sort);
  const canDownload = exported.length > 0;
  const newSeason = () => setEditing("new");
  const download = () => {
    if (!data) return;
    downloadBlob(
      new Blob([rowsToCsv(councilExportRows(exported, chapters))], {
        type: "text/csv;charset=utf-8",
      }),
      exportFileName(
        [WORDS.exportFile, season?.term].filter(Boolean).join(" "),
        "csv",
      ),
    );
  };
  const open = season !== null && councilSeasonOpen(season);
  const more: MenuEntry[] = [];
  if (data && allowed) {
    if (!open) {
      more.push({
        label: COUNCIL_FORM_WORDS.title,
        icon: "qrCode",
        onSelect: openForm,
      });
    }
    if (canDownload && !ended) {
      more.push({
        label: WORDS.download,
        icon: "download",
        onSelect: download,
      });
    }
    if (manage && season) {
      more.push(
        {
          label: WORDS.editSeason,
          icon: "edit",
          onSelect: () => setEditing(season),
        },
        {
          label: WORDS.newSeason,
          icon: "plus",
          onSelect: newSeason,
        },
      );
    }
  }
  if (allowed && seasons.length > 1) {
    more.push({
      label: WORDS.seasons,
      icon: "calendar",
      onSelect: () => undefined,
      submenu: seasons.map((each) => ({
        label: each.term,
        track: "council-recruitment: season",
        icon: "calendar",
        checked: each.term === (season?.term ?? term),
        onSelect: () => showSeason(each.term),
      })),
    });
  }

  // Nobody on it yet: a new council's first season is made from here.
  const nobodyYet = (
    <EmptyPlace
      place="councilRecruitment"
      onAdd={manage && season === null ? newSeason : undefined}
    />
  );
  const nothingFound = (line: string) => (
    <NothingFound
      query={query}
      line={line}
      onClear={query.trim() ? () => setQuery("") : undefined}
    />
  );
  let body;
  if (trouble || !data) {
    body = trouble ?? <Coming list={view} season={!recordOpen} />;
  } else if (view === "candidates") {
    body =
      data.candidates.length === 0 ? (
        ended ? (
          <EmptyLine line={WORDS.noneSignedUp} />
        ) : (
          nobodyYet
        )
      ) : shown.length === 0 ? (
        nothingFound(WORDS.noMatch)
      ) : (
        <CandidateTable
          candidates={shown}
          chapters={chapters}
          sort={sort}
          onSortChange={setSort}
          openId={openCandidate}
          asked={term}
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
      ) : shownChapters.length === 0 ? (
        nothingFound(WORDS.noChapterMatch)
      ) : ended ? (
        <JoinedByChapter
          chapters={shownChapters}
          candidates={data.candidates}
          asked={term}
        />
      ) : (
        <ChapterTable
          ended={ended}
          chapters={shownChapters}
          openId={openChapter}
          asked={term}
        />
      );
  }

  const people = data !== undefined && data.candidates.length > 0;
  const dialogs = (
    <>
      {editing ? (
        <SeasonDialog
          season={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(saved) => {
            setEditing(null);
            showSeason(saved.term);
          }}
        />
      ) : null}
      {comparing && data ? (
        <CouncilCompareDialog
          pairs={pairs}
          list={data}
          onClose={() => setComparing(false)}
        />
      ) : null}
    </>
  );

  return (
    <>
      <Pane {...steps}>
        <PaneHeader
          title={title}
          // The season's card says its name, or the record open over the list.
          meta={
            !data ? (term ?? undefined) : season ? undefined : WORDS.noSeason
          }
          views={
            allowed && !coming ? (
              <ViewSwitch
                label={WORDS.views}
                views={VIEWS}
                value={view}
                onChange={setView}
              />
            ) : undefined
          }
          search={
            people ||
            (view === "chapters" && chapters.size > 0) ||
            (allowed && !coming && !data && !list.isError)
              ? {
                  value: query,
                  onChange: setQuery,
                  placeholder: WORDS.search,
                }
              : undefined
          }
          filter={
            people && view === "candidates" ? (
              <FilterButton count={filterCount}>
                <FilterRowsBody filters={filters} />
              </FilterButton>
            ) : undefined
          }
          action={
            !data ? undefined : manage && season === null ? (
              <NewButton thing={WORDS.season} onClick={newSeason} />
            ) : ended && canDownload ? (
              <Button
                label={WORDS.download}
                variant="main"
                foldsTo="download"
                onClick={download}
              />
            ) : open ? (
              <Button
                label={COUNCIL_FORM_WORDS.shareForm}
                variant="main"
                foldsTo="qrCode"
                onClick={openForm}
              />
            ) : undefined
          }
          more={more.length > 0 ? more : undefined}
        />
        <PaneBody keep={`council-recruitment:${view}`}>
          <ReadOnlyRow />
          {data && season && !recordOpen ? (
            <SeasonNow season={season} data={data} />
          ) : null}
          {view === "candidates" && data ? (
            <ActiveFilterChips filters={filters} />
          ) : null}
          {view === "candidates" && pairsFailed && people ? (
            <WarnStrip
              symbol="possibleDuplicate"
              lead={WORDS.cantCheck}
              action={
                <Button
                  label={WORDS.retry}
                  size="small"
                  pending={pairsRetrying}
                  onClick={retryPairs}
                />
              }
            />
          ) : null}
          {view === "candidates" && pairs.length > 0 && people && manage ? (
            <WarnStrip
              symbol="possibleDuplicate"
              lead={councilDuplicatesLine(pairs.length)}
              action={
                <Button
                  label={WORDS.compare}
                  size="small"
                  onClick={() => setComparing(true)}
                />
              }
            />
          ) : null}
          {body}
        </PaneBody>
      </Pane>
      {dialogs}
    </>
  );
}

/** The season's card, as of now. */
function SeasonNow({
  season,
  data,
}: {
  season: CouncilSeason;
  data: CouncilMasterList;
}) {
  const now = useNowDate();
  return (
    <SeasonCard season={season} stats={councilStats(data, now)} now={now} />
  );
}

/** The page while it loads, as tall as what lands. */
function Coming({
  list,
  season,
}: {
  list: CouncilRecruitmentView;
  /** The season's card is over the list: no record is open over it. */
  season: boolean;
}) {
  return (
    <Skeleton label={WORDS.loading} className="fr:flex fr:flex-col fr:gap-5">
      {season ? <SeasonCardComing /> : null}
      <div className="fr:flex fr:flex-col fr:gap-2">
        <SkeletonWords size="meta" width="short" />
        <Group>
          {Array.from({ length: 6 }, (_, row) => (
            <SkeletonRow
              key={row}
              lead={list === "candidates" ? "person" : "thing"}
              meta={false}
            />
          ))}
        </Group>
      </div>
    </Skeleton>
  );
}
