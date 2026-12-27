"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useState } from "react";
import { exportFileName, rowsToCsv } from "@repo/formatting";
import {
  COUNCIL_RECRUITMENT_VIEWS as VIEWS,
  COUNCIL_RECRUITMENT_WORDS as WORDS,
  councilDuplicatesLine,
  councilExportRows,
  councilPicked,
  councilSeasonOpen,
  councilSeasonStanding,
  councilSorted,
  councilStats,
  type CouncilSeason,
} from "@repo/hooks/council-recruitment";
import { COUNCIL_FORM_WORDS } from "@repo/hooks/council-form";
import { isCouncilRecruitmentOff } from "@repo/hooks/use-council-recruitment";
import { useCouncilRecruitmentList } from "@repo/hooks/use-council-recruitment-page";
import { useGoneAfterRecheck } from "@repo/hooks/gone-after-recheck";
import { WEB_ADDRESS_PARAMS } from "@repo/validation";
import {
  closeAddress,
  pushAddress,
  replaceAddress,
} from "@/lib/address/address";
import { downloadBlob } from "../download";
import { WarnStrip } from "../recruitment/warn-strip";
import { CHAT_PATH, PAGE_PATHS, shellPage } from "../shell/pages";
import { useRecordBack, useSettleHere } from "../shell/place-address";
import { ReadOnlyRow } from "../shell/read-only-row";
import { useShellAccess } from "../shell/use-shell-access";
import { useWindowForm } from "../shell/use-window-form";
import { ActiveFilterChips, FilterRowsBody } from "../ui/active-filter-chips";
import { Button } from "@repo/ui/web/button";
import { EmptyPlace, NothingFound } from "@repo/ui/web/empty-place";
import type { MenuEntry } from "../ui/menu";
import { Pane, PaneBody } from "../ui/pane";
import { FilterButton, NewButton, PaneHeader } from "../ui/pane-header";
import { ViewSwitch } from "../ui/segments";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/web/skeleton";
import { Symbol } from "@repo/ui/web/symbol";
import { CouncilFormPage } from "./form-page";
import { CouncilCompareDialog, SeasonDialog } from "./recruitment-dialogs";
import { CandidatePane, ChapterPane } from "./recruitment-panes";
import {
  CandidateTable,
  ChapterTable,
  JoinedByChapter,
  StatLine,
} from "./recruitment-tables";

const PARAMS = WEB_ADDRESS_PARAMS.councilRecruitment;

/**
 * A council's Recruitment (#8788; boards rc-1 to rc-6): one master list of
 * everyone who filled out a member chapter's form or the council's own, with
 * the form they came in on and every chapter they picked (Paul, 2026-12-22:
 * "see a list of all candidates and what form they filled out to get into
 * the master list"). Chapters is the same people counted by chapter, and
 * once the season has ended, who joined where.
 *
 * A candidate or a chapter opens beside the list at its own address
 * (`?candidate=`, `?chapter=`), as a prospect does on a chapter's
 * Recruitment, so a link opens it and Back closes it; a candidate opened
 * from a chapter closes back to that chapter.
 *
 * `council:recruitment_view` reads it. `council:recruitment_manage` also
 * makes seasons, sees phone numbers and settles two sign-ups of one person.
 * The season shown is the open one, else the next, else the last; the "..."
 * holds the others, and Download, which is the main button once the season
 * has ended. While a season is open the main button is Share form, the
 * council's own sign-up form (`?form=1`, `form-page.tsx`).
 */
export function CouncilRecruitmentPage() {
  const router = useRouter();
  const params = useSearchParams();
  const single = useWindowForm() !== "wide";
  const page = shellPage(PAGE_PATHS.councilRecruitment);
  const { access } = useShellAccess();
  const {
    known,
    allowed,
    manage,
    canReveal,
    list,
    data,
    chapters,
    season,
    ended,
    term,
    seasons,
    setTerm,
    view,
    setView,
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
  } = useCouncilRecruitmentList(access, params.get(PARAMS.season));
  const [editing, setEditing] = useState<CouncilSeason | "new" | null>(null);
  const [comparing, setComparing] = useState(false);

  // The record beside the list -------------------------------------------------
  const candidateId = params.get(PARAMS.candidate);
  const chapterId = candidateId ? null : params.get(PARAMS.chapter);
  const openCandidate = useCallback(
    (id: string) => {
      const changes = {
        [PARAMS.candidate]: id,
        [PARAMS.chapter]: null,
        [PARAMS.season]: term,
      };
      if (candidateId) replaceAddress(changes);
      else pushAddress(changes);
    },
    [candidateId, term],
  );
  const openChapter = (id: string) => {
    const changes = {
      [PARAMS.chapter]: id,
      [PARAMS.candidate]: null,
      [PARAMS.season]: term,
    };
    if (chapterId || candidateId) replaceAddress(changes);
    else pushAddress(changes);
  };
  // From inside a chapter: it stays under the candidate, to go back to.
  const openFromChapter = (id: string) =>
    pushAddress({ [PARAMS.candidate]: id });
  // Another season is another list: whoever was open isn't carried into it.
  const showSeason = (name: string) => {
    setTerm(name);
    replaceAddress({
      [PARAMS.season]: name,
      [PARAMS.candidate]: null,
      [PARAMS.chapter]: null,
    });
  };
  const under = candidateId ? params.get(PARAMS.chapter) : null;
  const recordBack = useRecordBack({
    to: (under && chapters.get(under)?.name) || page.title,
    onBack: () =>
      closeAddress([candidateId ? PARAMS.candidate : PARAMS.chapter]),
  });
  const settle = useSettleHere();
  const candidateGone = useGoneAfterRecheck(candidateId, list, (read, id) =>
    read.candidates.some((c) => c.id === id),
  );
  const chapterGone = useGoneAfterRecheck(chapterId, list, (read, id) =>
    read.chapters.some((c) => c.chapter_id === id),
  );
  const back = single ? recordBack : undefined;
  const formOpen = params.get(PARAMS.form) !== null;
  const formBack = useRecordBack({
    to: page.title,
    onBack: () => closeAddress([PARAMS.form]),
  });
  const openForm = () =>
    pushAddress({
      [PARAMS.form]: "1",
      [PARAMS.candidate]: null,
      [PARAMS.chapter]: null,
    });

  let record = null;
  if (data && (candidateId || chapterId)) {
    const candidate = data.candidates.find((c) => c.id === candidateId);
    const chapter = chapterId ? chapters.get(chapterId) : undefined;
    if (candidate) {
      record = (
        <CandidatePane
          key={candidate.id}
          candidate={candidate}
          chapters={chapters}
          canReveal={canReveal}
          onClose={recordBack.onBack}
          back={back}
        />
      );
    } else if (chapter) {
      record = (
        <ChapterPane
          key={chapter.chapter_id}
          chapter={chapter}
          chapters={chapters}
          candidates={councilPicked(data.candidates, chapter.chapter_id, ended)}
          ended={ended}
          onOpen={openFromChapter}
          onClose={recordBack.onBack}
          back={back}
        />
      );
    } else {
      record = (
        <Pane width="fill">
          <PaneHeader
            title={page.title}
            compact
            back={back}
            onClose={single ? undefined : recordBack.onBack}
          />
          <PaneBody>
            {candidateGone || chapterGone ? (
              <EmptyLine line={candidateId ? WORDS.gone : WORDS.chapterGone} />
            ) : (
              <Skeleton label={WORDS.loading}>
                <SkeletonRow lead="person" />
              </Skeleton>
            )}
          </PaneBody>
        </Pane>
      );
    }
  }

  // What the list shows, or everyone from Chapters.
  const exported =
    view === "candidates"
      ? shown
      : councilSorted(data?.candidates ?? [], sort, chapters);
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
        icon: <Symbol name="qrCode" />,
        onSelect: openForm,
      });
    }
    if (canDownload && !ended) {
      more.push({
        label: WORDS.download,
        icon: <Symbol name="download" />,
        onSelect: download,
      });
    }
    if (manage && season) {
      more.push(
        {
          label: WORDS.editSeason,
          icon: <Symbol name="edit" />,
          onSelect: () => setEditing(season),
        },
        {
          label: WORDS.newSeason,
          icon: <Symbol name="plus" />,
          onSelect: newSeason,
        },
      );
    }
  }
  if (allowed && seasons.length > 1) {
    more.push({
      label: WORDS.seasons,
      icon: <Symbol name="calendar" />,
      onSelect: () => undefined,
      submenu: seasons.map((each) => ({
        label: each.term,
        track: "council-recruitment: season",
        icon: <Symbol name="calendar" />,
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
  if (known && !allowed) {
    body = (
      <EmptyLine
        line={access.recruitmentModel === "none" ? WORDS.off : WORDS.noAccess}
      />
    );
  } else if (!data) {
    body = isCouncilRecruitmentOff(list.error) ? (
      <EmptyLine line={WORDS.off} />
    ) : list.isError ? (
      <ErrorCard
        title={WORDS.cantLoad}
        error={list.error}
        retrying={list.isFetching}
        onRetry={() => void list.refetch()}
      />
    ) : (
      <Skeleton label={WORDS.loading}>
        <SkeletonRow lead="person" />
        <SkeletonRow lead="person" />
        <SkeletonRow lead="person" />
      </Skeleton>
    );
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
          openId={candidateId}
          onOpen={openCandidate}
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
          onOpenCandidate={openCandidate}
          onOpenChapter={openChapter}
        />
      ) : (
        <ChapterTable
          chapters={shownChapters}
          openId={chapterId}
          onOpen={openChapter}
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

  // The council's own form takes the list's place, as a page inside this one.
  if (formOpen && allowed) {
    return (
      <CouncilFormPage
        manage={manage}
        back={formBack}
        onClose={page.closes ? () => router.push(CHAT_PATH) : undefined}
      />
    );
  }

  // A narrow window has room for one column: the record takes it.
  if (single && record) {
    return (
      <>
        {record}
        {dialogs}
      </>
    );
  }

  return (
    <>
      <Pane
        onClickCapture={settle}
        width="fill"
        className={record ? "fr:max-w-pane-narrow" : undefined}
      >
        <PaneHeader
          title={page.title}
          meta={data ? (season?.term ?? WORDS.noSeason) : (term ?? undefined)}
          views={
            allowed ? (
              <ViewSwitch
                label={WORDS.views}
                views={VIEWS}
                value={view}
                onChange={setView}
              />
            ) : undefined
          }
          search={
            people || (view === "chapters" && chapters.size > 0)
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
          onClose={page.closes ? () => router.push(CHAT_PATH) : undefined}
        />
        <PaneBody keep={`council-recruitment:${view}`}>
          <ReadOnlyRow />
          {data && season && !record ? (
            <StatLine
              stats={people ? councilStats(data) : []}
              aside={councilSeasonStanding(season)}
            />
          ) : null}
          {view === "candidates" && data ? (
            <ActiveFilterChips filters={filters} />
          ) : null}
          {view === "candidates" && pairsFailed && people ? (
            <WarnStrip
              symbol={<Symbol name="possibleDuplicate" />}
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
              symbol={<Symbol name="possibleDuplicate" />}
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
      {record}
      {dialogs}
    </>
  );
}
