import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router";

import { Chart } from "../kit/chart.js";
import { Funnel, type FunnelStep } from "../kit/funnel.js";
import { PageHeader } from "../kit/page-header.js";
import { Row } from "../kit/row.js";
import { Section } from "../kit/section.js";
import { Link } from "../link.js";
import { queryOf } from "../query.js";
import { metricsHref, metricsRead, periodOf, type MetricsData } from "../routes.js";

/** What the usage chart plots: its tab's words, and which numbers. */
const SHOWS = [
  { key: "hours", words: "Hours at work" },
  { key: "starts", words: "Starts" },
] as const;
type Show = (typeof SHOWS)[number]["key"];

/**
 * Metrics (#7185): one funnel of the period's plans, Plans to Merged, each
 * counted once whatever account did each part, and one usage chart of hours
 * at work or starts by day. The period and the account are filters in the
 * address, so Back and a reload keep them. Pointing at a bar says where the
 * plans that went no further went; pressing one of those reasons lists its
 * plans under the funnel, each opening its issue. Every word a bar, a reason
 * or a row says comes from the server.
 */
export function MetricsPage() {
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const { data, isError } = useQuery(queryOf<MetricsData>(metricsRead(search)));
  const show: Show = search.get("show") === "starts" ? "starts" : "hours";
  const dropAsked = search.get("drop");

  useEffect(() => {
    document.title = "Metrics · Frapp Console";
  }, []);

  // The filters are the address's, so a link drawn while the next answer is on its way already keeps them.
  const days = periodOf(search.get("days"));
  const account = search.get("account") || null;
  // The address with one part changed, and the rest kept.
  const here = (change: { days?: number; account?: string | null; drop?: string | null; show?: Show }) =>
    metricsHref({
      days: change.days ?? days,
      account: change.account === undefined ? account : change.account,
      drop: change.drop === undefined ? dropAsked : change.drop,
      show: (change.show ?? show) === "hours" ? null : "starts",
    });

  const drops = data?.steps.flatMap((step) => step.drops) ?? [];
  const opened = drops.find((drop) => drop.key === dropAsked) ?? null;
  const steps: FunnelStep[] = (data?.steps ?? []).map((step) => ({
    key: step.key,
    word: step.word,
    count: step.count,
    // Pressing the open reason again closes its list.
    drops: step.drops.map((drop) => ({ key: drop.key, word: drop.word, count: drop.plans.length, on: drop.key === opened?.key, to: here({ drop: drop.key === opened?.key ? null : drop.key }) })),
  }));
  const usage = data?.usage;

  return (
    <>
      <PageHeader title="Metrics">
        {data ? (
          <>
            <label className="fld pick">
              <span className="mu">Account</span>
              {/* A change of filter is an address, so Back undoes it; an open list belongs to the funnel it came from. */}
              <select value={account && data.accounts.includes(account) ? account : ""} onChange={(event) => void navigate(here({ account: event.target.value || null, drop: null }))}>
                <option value="">All</option>
                {data.accounts.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <nav className="seg" aria-label="Period">
              {data.periods.map((period) => (
                <Link key={period.days} to={here({ days: period.days, drop: null })} current={period.days === days}>
                  {period.words}
                </Link>
              ))}
            </nav>
          </>
        ) : null}
      </PageHeader>
      <div className="col">
        {isError ? (
          <p className="note" role="alert">
            The console did not answer. Open the page again.
          </p>
        ) : null}
        <Funnel title="Plans, followed to their end" steps={steps} />
        {opened ? (
          <Section title={opened.word}>
            {opened.plans.map((plan) => (
              <Row key={plan.plan} to={plan.href} title={`#${plan.issue}${plan.title ? ` ${plan.title}` : ""}`} detail={`Plan ${plan.plan} · ${plan.word}`} />
            ))}
          </Section>
        ) : null}
        {usage && usage.series.length ? (
          <section className="st" aria-label="Usage">
            <nav className="seg mseg" aria-label="Usage chart">
              {SHOWS.map((one) => (
                <Link key={one.key} to={here({ show: one.key })} current={one.key === show}>
                  {one.words}
                </Link>
              ))}
            </nav>
            <Chart
              title={SHOWS.find((one) => one.key === show)?.words ?? ""}
              kind="line"
              filter={false}
              series={usage.series}
              points={usage.points.map((point) => ({ label: point.label, values: show === "starts" ? point.starts : point.hours }))}
            />
          </section>
        ) : null}
      </div>
    </>
  );
}
