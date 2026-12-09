"use client";

import { Star } from "lucide-react";
import {
  RUSH_DASHBOARD_TITLES,
  rushDashboard,
  rushSummaryStats,
  type RushPipelineCandidate,
  type RushStage,
} from "@repo/hooks";
import { formatRushRatingAverage } from "@repo/validation";
import { Face } from "../ui/face";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";

/** A stage's bar, as a share of the fullest stage's, in percent. */
function share(count: number, most: number): number {
  return Math.round((count / most) * 100);
}

/**
 * Recruitment's Summary (R14Summary, #6457 step 3G6): the pipeline in
 * numbers, worked out from the same read the board draws (`rushDashboard`),
 * so every number is a count of cards the board shows.
 *
 * - Five tiles: Open, Need a follow-up, Follow-ups due, Bids out, Accepted.
 * - By stage: the board's columns in the chapter's order, each with a bar
 *   against the fullest.
 * - Top rated, only with `rush:view_results`, the only read that carries
 *   ratings (#4084). A row opens the prospect.
 *
 * Not built: R14Summary's "Contacts logged this week" per recruiter, which
 * no read counts yet (filed under B0, #6449).
 */
export function RecruitmentSummary({
  stages,
  candidates,
  viewerId,
  staleDays,
  today,
  viewResults,
  onOpen,
}: {
  stages: readonly RushStage[];
  candidates: readonly RushPipelineCandidate[];
  viewerId: string | null;
  staleDays: number;
  /** `YYYY-MM-DD` on this device. */
  today: string;
  viewResults: boolean;
  onOpen: (candidate: RushPipelineCandidate) => void;
}) {
  const dashboard = rushDashboard(stages, candidates, {
    viewerId,
    staleDays,
    today,
    viewResults,
  });
  const stats = rushSummaryStats(dashboard);
  const funnel = dashboard.funnel.filter((row) => row.category !== "closed");
  const most = Math.max(1, ...funnel.map((row) => row.count));
  const topRated = dashboard.results?.topRated ?? [];
  const byId = new Map(candidates.map((c) => [c.id, c]));

  return (
    <div className="fr:flex fr:flex-col fr:gap-6 fr:pb-6">
      <dl className="fr:m-0 fr:grid fr:grid-cols-5 fr:gap-2">
        {stats.map((stat) => (
          <div
            key={stat.key}
            data-stat={stat.key}
            className="fr:flex fr:flex-col-reverse fr:gap-0.5 fr:rounded-group fr:border fr:border-line fr:bg-raised fr:px-4 fr:py-3"
          >
            <dt className="fr:text-meta fr:text-text-muted">{stat.label}</dt>
            <dd className="fr:m-0 fr:text-heading fr:text-text">
              {stat.value}
            </dd>
          </div>
        ))}
      </dl>

      <section className="fr:flex fr:flex-col fr:gap-1">
        <SectionHeader title={RUSH_DASHBOARD_TITLES.funnel} />
        <Group>
          {funnel.map((row) => (
            <div
              key={row.id}
              role="listitem"
              aria-label={`${row.label}: ${row.count}`}
              className="fr:flex fr:min-h-row-compact fr:items-center fr:gap-4 fr:border-b fr:border-line fr:px-4 fr:py-2 fr:last:border-b-0"
            >
              <span className="fr:w-board-column fr:shrink-0 fr:truncate fr:text-label fr:text-text">
                {row.label}
              </span>
              <span
                aria-hidden="true"
                className="fr:h-1 fr:min-w-0 fr:flex-1 fr:overflow-hidden fr:rounded-full fr:bg-line"
              >
                <span
                  className="fr:block fr:h-full fr:rounded-full fr:bg-text"
                  style={{ width: `${share(row.count, most)}%` }}
                />
              </span>
              <span className="fr:w-8 fr:shrink-0 fr:text-right fr:text-label fr:text-text-muted fr:tabular-nums">
                {row.count}
              </span>
            </div>
          ))}
        </Group>
      </section>

      {topRated.length > 0 ? (
        <section className="fr:flex fr:flex-col fr:gap-1">
          <SectionHeader title={RUSH_DASHBOARD_TITLES.topRated} />
          <Group>
            {topRated.map((row) => {
              const candidate = byId.get(row.id);
              return (
                <Row
                  key={row.id}
                  lead={<Face size="small" name={row.display_name} />}
                  title={row.display_name}
                  onOpen={candidate ? () => onOpen(candidate) : undefined}
                  trailing={
                    <span
                      aria-label={`Rated ${formatRushRatingAverage(row.value)} from ${row.count}`}
                      className="fr:flex fr:items-center fr:gap-1 fr:text-meta fr:text-text-muted fr:tabular-nums"
                    >
                      <Star
                        aria-hidden="true"
                        className="fr:size-icon-small fr:fill-current"
                      />
                      {formatRushRatingAverage(row.value)}
                    </span>
                  }
                />
              );
            })}
          </Group>
        </section>
      ) : null}
    </div>
  );
}
