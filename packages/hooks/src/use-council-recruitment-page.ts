"use client";

import { useMemo } from "react";
import { can, hasCouncilRecruitment, type ShellAccess } from "@repo/validation";
import {
  COUNCIL_DEFAULT_SORT,
  COUNCIL_NO_FILTERS,
  councilChapterRows,
  councilChaptersById,
  councilFilterCount,
  councilLivePicks,
  councilPairsHere,
  councilRecruitmentFilter,
  councilRecruitmentFilterRows,
  councilSeasonEnded,
  councilSorted,
  type CouncilRecruitmentPicks,
  type CouncilRecruitmentView,
  type CouncilSort,
} from "./council-recruitment";
import { useChatOnly } from "./chapter-gates";
import { onFirstTry } from "./first-try";
import { useKeptView } from "./kept-view";
import {
  useCouncilDuplicates,
  useCouncilKnownSeasons,
  useCouncilMasterList,
} from "./use-council-recruitment";

/**
 * Who may open a council's Recruitment, and who runs it. A council that isn't
 * paying reads it and changes nothing (#8877).
 */
export function useCouncilRecruitmentAccess(access: ShellAccess) {
  const allowed = hasCouncilRecruitment(access);
  const runs = allowed && can("council:recruitment_manage", access.permissions);
  const readOnly = useChatOnly();
  return {
    /** Whether the member's access is read yet, so a refusal isn't said early. */
    known: access.permissions !== undefined && access.kind !== undefined,
    allowed,
    /** Sees phone numbers. */
    canReveal: runs,
    /** Makes seasons, changes the form and settles duplicates. */
    manage: runs && !readOnly,
  };
}

/**
 * The season a council's Recruitment shows and who may read it: the list,
 * one candidate and one chapter all stand on it, on web and phone. `linked` is
 * the season an address names, `null` for none, which is the one the API says
 * matters now. Left out, as on the phone's list, it is the one picked here.
 */
export function useCouncilRecruitmentSeason(
  access: ShellAccess,
  linked?: string | null,
) {
  const who = useCouncilRecruitmentAccess(access);
  const [kept, setTerm] = useKeptView<string | null>(
    "council-recruitment:season",
    null,
  );
  const term = linked === undefined ? kept : linked;
  const known = useCouncilKnownSeasons();
  const list = useCouncilMasterList(term, { enabled: who.allowed });
  const data = list.data;
  const chapters = useMemo(
    () => councilChaptersById(data ?? { chapters: [] }),
    [data],
  );
  const season = data?.season ?? null;
  return {
    ...who,
    list,
    data,
    chapters,
    season,
    /** The season asked for by name, or `null` for the one that matters now. */
    term,
    /** Every season, also while the one asked for is loading or failed. */
    seasons: data?.seasons ?? known,
    ended: season !== null && councilSeasonEnded(season),
    setTerm,
  };
}

/** The list itself: its view, search, filters, sort, and what they leave. */
export function useCouncilRecruitmentList(
  access: ShellAccess,
  linked?: string | null,
) {
  const page = useCouncilRecruitmentSeason(access, linked);
  const { manage, ended } = page;
  const [view, setView] = useKeptView<CouncilRecruitmentView>(
    "council-recruitment:view",
    "candidates",
  );
  const [query, setQuery] = useKeptView("council-recruitment:search", "");
  const [picks, setPicks] = useKeptView<CouncilRecruitmentPicks>(
    "council-recruitment:filters",
    COUNCIL_NO_FILTERS,
  );
  const [sort, setSort] = useKeptView<CouncilSort>(
    "council-recruitment:sort",
    COUNCIL_DEFAULT_SORT,
  );
  const duplicates = useCouncilDuplicates({ enabled: manage });
  // The list lands with who may be on it twice, whose strip stands over it.
  const data = onFirstTry(duplicates) ? undefined : page.data;
  const pairs = useMemo(
    () =>
      data && duplicates.data ? councilPairsHere(duplicates.data, data) : [],
    [data, duplicates.data],
  );
  const live = data ? councilLivePicks(picks, data) : picks;
  return {
    ...page,
    data,
    view,
    setView,
    query,
    setQuery,
    sort,
    setSort,
    pairs,
    /** The check for people listed twice failed: say so, and try again. */
    pairsFailed: duplicates.isError && !duplicates.data,
    retryPairs: () => void duplicates.refetch(),
    pairsRetrying: duplicates.isFetching,
    filterCount: councilFilterCount(live),
    filters: data
      ? councilRecruitmentFilterRows({
          picks: live,
          onChange: (patch) =>
            setPicks((current) => ({ ...current, ...patch })),
          list: data,
        })
      : [],
    shown: data
      ? councilSorted(
          councilRecruitmentFilter(data.candidates, live, query),
          sort,
        )
      : [],
    shownChapters: data ? councilChapterRows(data.chapters, query, ended) : [],
  };
}
