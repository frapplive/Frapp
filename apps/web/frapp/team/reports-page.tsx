"use client";

import type { ReactNode } from "react";
import { codeOf } from "@repo/api-sdk";
import { useNowDate, useTeamReports } from "@repo/hooks";
import { chatReportCopy } from "@repo/hooks/chat-report-copy";
import {
  FRAPP_TEAM_ONLY_CODE,
  TEAM_REPORT_VIEWS,
  TEAM_REPORT_WORDS as WORDS,
  type TeamReportViewName,
} from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { ErrorCard } from "@repo/ui/web/error-card";
import { ViewSwitch } from "@repo/ui/web/segments";
import { FrappNotFound } from "../shell/system-pages";
import { useAddress } from "../shell/use-address";
import { Window } from "../ui/window";
import { ReportCard, ReportCardsLoading } from "./report-card";
import { useSearchParams } from "@repo/ui/web/page-move";

const VIEW_PARAM = "view";

/**
 * Where Frapp's team handles what's reported between chapters
 * (`spec/behavior/chat/between-chapters.md` § Blocking and reporting), at
 * `/team/reports`, from the email about a new one. The view is in the address,
 * and anyone else gets the page an address with nothing at it draws.
 */
export function TeamReportsPage() {
  const view: TeamReportViewName =
    useSearchParams().get(VIEW_PARAM) === "closed" ? "closed" : "open";
  const reports = useTeamReports(view);
  const { replace } = useAddress();

  if (codeOf(reports.error) === FRAPP_TEAM_ONLY_CODE) {
    return (
      <Window>
        <FrappNotFound />
      </Window>
    );
  }
  return (
    <Window>
      <main
        aria-label={WORDS.title}
        className="fr:relative fr:flex fr:min-h-0 fr:flex-1 fr:flex-col fr:items-center fr:overflow-y-auto fr:py-12"
      >
        <div className="fr:flex fr:w-pane-narrow fr:max-w-full fr:shrink-0 fr:flex-col fr:gap-5">
          <div className="fr:flex fr:items-center fr:justify-between fr:gap-3">
            <h1 className="fr:m-0 fr:text-display fr:font-bold fr:text-text">
              {WORDS.title}
            </h1>
            <ViewSwitch
              label={WORDS.title}
              track="Team report views"
              value={view}
              onChange={(next) =>
                replace({ [VIEW_PARAM]: next === "open" ? null : next })
              }
              views={TEAM_REPORT_VIEWS.map((each) => ({
                value: each,
                label: WORDS.views[each],
              }))}
            />
          </div>
          <ReportList view={view} reports={reports} />
        </div>
      </main>
    </Window>
  );
}

function ReportList({
  view,
  reports,
}: {
  view: TeamReportViewName;
  reports: ReturnType<typeof useTeamReports>;
}) {
  const now = useNowDate();
  const failed = (retry: () => unknown, retrying: boolean) => (
    <ErrorCard
      title={chatReportCopy.errorTitle}
      error={reports.error}
      retrying={retrying}
      onRetry={() => void retry()}
    />
  );

  if (!reports.data) {
    if (reports.isError) return failed(reports.refetch, reports.isFetching);
    if (reports.isPaused)
      return <Line>{chatReportCopy.offlineDescription}</Line>;
    return <ReportCardsLoading />;
  }
  const cards = reports.data.pages.flatMap((page) => page.reports);
  return (
    <>
      {reports.isRefetchError
        ? failed(reports.refetch, reports.isFetching)
        : null}
      {cards.length === 0 ? (
        <Line>{WORDS.empty[view]}</Line>
      ) : (
        <ul
          aria-label={WORDS.title}
          className="fr:m-0 fr:flex fr:list-none fr:flex-col fr:gap-3 fr:p-0"
        >
          {cards.map((report) => (
            <ReportCard key={report.id} report={report} now={now} />
          ))}
        </ul>
      )}
      {reports.isFetchNextPageError ? (
        failed(reports.fetchNextPage, reports.isFetchingNextPage)
      ) : reports.hasNextPage ? (
        <div className="fr:self-center">
          <Button
            label={WORDS.showMore}
            pending={reports.isFetchingNextPage}
            onClick={() => void reports.fetchNextPage()}
          />
        </div>
      ) : null}
    </>
  );
}

function Line({ children }: { children: ReactNode }) {
  return <p className="fr:m-0 fr:text-body fr:text-text-muted">{children}</p>;
}
