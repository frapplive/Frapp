import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router";

import { Bars } from "../kit/bars.js";
import { Chart } from "../kit/chart.js";
import { MeterCell, resetWords, useMinute } from "../kit/meter.js";
import { PageHeader } from "../kit/page-header.js";
import { Row } from "../kit/row.js";
import { Section } from "../kit/section.js";
import { StatusMark } from "../kit/status-mark.js";
import { Tile } from "../kit/tile.js";
import { Link } from "../link.js";
import { queryOf } from "../query.js";
import { metricsHref, metricsRead, periodOf, type MetricsData, type MetricsTile } from "../routes.js";

/** What the main chart plots: its tab's words. */
const VIEWS = [
  { key: "count", words: "Merged" },
  { key: "share", words: "Share of merges" },
] as const;
type View = (typeof VIEWS)[number]["key"];

/** Room now's line: each account without room, and until when in the reader's own time, or its state. */
function roomLine(tile: MetricsTile, now: number): string {
  if (!tile.outs?.length) return tile.sub;
  return tile.outs.map((out) => (out.until ? `${out.name} full until ${resetWords(out.until, now)}` : `${out.name}: ${out.word}`)).join(" · ");
}

/** An account's weekly use over the kept readings, as a small line: pointing at it says what it shows. */
function WeekLine({ points, said }: { points: readonly number[]; said: string }) {
  if (points.length < 2) return <span className="mu spark-none">{said}</span>;
  const at = (index: number) => (index / (points.length - 1)) * 100;
  return (
    <svg className="spark" viewBox="0 0 100 24" preserveAspectRatio="none" role="img" aria-label={said}>
      <title>{said}</title>
      <polyline points={points.map((value, index) => `${at(index)},${23 - (Math.min(100, Math.max(0, value)) / 100) * 22}`).join(" ")} />
    </svg>
  );
}

/**
 * Shipping (#7601): four tiles (merged, plan to merged, plans that never
 * merged, room now), merged pull requests per day stacked by the account that
 * ran the last build with its out-of-usage spans shaded, where a merged plan's
 * time goes, and one row per account. The period, the account, the chart's
 * view and an open list are the address's, so Back and a reload keep them.
 * Every word comes from the server, but a reset time, said in the reader's own.
 */
export function MetricsPage() {
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const { data, isError } = useQuery(queryOf<MetricsData>(metricsRead(search)));
  const now = useMinute();

  useEffect(() => {
    document.title = "Shipping · Frapp Console";
  }, []);

  // The filters are the address's, so a link drawn while the next answer is on its way already keeps them.
  const days = periodOf(search.get("days"));
  const account = search.get("account") || null;
  const view: View = search.get("chart") === "share" ? "share" : "count";
  const neverAsked = search.get("never");
  const stageAsked = search.get("stage");
  // The address with one part changed, and the rest kept.
  const here = (change: { days?: number; account?: string | null; view?: View; never?: string | null; stage?: string | null }) =>
    metricsHref({
      days: change.days ?? days,
      account: change.account === undefined ? account : change.account,
      chart: (change.view ?? view) === "share" ? "share" : null,
      never: change.never === undefined ? neverAsked : change.never,
      stage: change.stage === undefined ? stageAsked : change.stage,
    });

  const never = data && neverAsked ? data.never.filter((reason) => neverAsked === "all" || reason.key === neverAsked) : [];
  const stage = data?.stages.find((one) => one.key === stageAsked) ?? null;
  const chart = data?.chart;

  return (
    <>
      <PageHeader title="Shipping">
        {data ? (
          <>
            <label className="fld pick">
              <span className="mu">Account</span>
              {/* A change of filter is an address, so Back undoes it; an open list belongs to the numbers it came from. */}
              <select
                value={account && data.accounts.includes(account) ? account : ""}
                onChange={(event) => void navigate(here({ account: event.target.value || null, never: null, stage: null }))}
              >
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
                <Link key={period.days} to={here({ days: period.days, never: null, stage: null })} current={period.days === days}>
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
        {data ? (
          <div className="tiles">
            {data.tiles.map((tile) => (
              <Tile
                key={tile.key}
                word={tile.word}
                figure={tile.figure}
                change={tile.change}
                sub={tile.key === "room" ? roomLine(tile, now) : tile.sub}
                to={tile.href && tile.key === "never" ? here({ never: neverAsked ? null : "all", stage: null }) : tile.href}
              />
            ))}
          </div>
        ) : null}
        {never.map((reason) => (
          <Section key={reason.key} title={`${reason.word} · ${reason.plans.length}`}>
            {reason.plans.map((plan) => (
              <Row key={plan.plan} to={plan.href} title={`#${plan.issue}${plan.title ? ` ${plan.title}` : ""}`} detail={`Plan ${plan.plan} · ${plan.word}`} />
            ))}
          </Section>
        ))}
        {chart ? (
          <section className="st" aria-label="Merged by day">
            <div className="mhd">
              <h2 className="sec">{chart.heading}</h2>
              {chart.series.length ? (
                <nav className="seg mseg" aria-label="Chart view">
                  {VIEWS.map((one) => (
                    <Link key={one.key} to={here({ view: one.key })} current={one.key === view}>
                      {one.words}
                    </Link>
                  ))}
                </nav>
              ) : null}
            </div>
            <Chart
              title={view === "share" ? "Share of merges by day" : "Merged by day"}
              kind="bar"
              stacked
              filter={false}
              series={chart.series}
              points={chart.points.map((point) => ({ label: point.label, values: view === "share" ? point.share : point.count }))}
              bands={chart.bands}
              {...(view === "share" ? { suffix: "%" } : {})}
            />
            {chart.note && chart.series.length ? <p className="note">{chart.note}</p> : null}
          </section>
        ) : null}
        {data && data.stages.some((one) => one.plans.length) ? (
          <section className="st" aria-label="Where a merged plan's time goes">
            <h2 className="sec">Where a merged plan&apos;s time goes</h2>
            <Bars
              title="Where a merged plan's time goes"
              legend={["Median", "Slowest tenth"]}
              bars={data.stages.map((one) => ({
                key: one.key,
                label: one.word,
                ms: one.medianMs,
                slowMs: one.slowMs,
                said: one.median,
                bad: false,
                tip: one.tip,
                onPress: () => void navigate(here({ stage: one.key === stageAsked ? null : one.key, never: null })),
              }))}
            />
          </section>
        ) : null}
        {stage ? (
          <Section title={`${stage.word}: the slowest plans`}>
            {stage.plans.map((plan) => (
              <Row key={plan.plan} to={plan.href} title={`#${plan.issue}${plan.title ? ` ${plan.title}` : ""}`} detail={`Plan ${plan.plan} · ${plan.word}`} />
            ))}
          </Section>
        ) : null}
        {data && data.rows.length ? (
          <section className="st" aria-label="Accounts">
            <h2 className="sec">Accounts</h2>
            <div className="grp mtw">
              <table className="mtb">
                <thead>
                  <tr>
                    <th scope="col">Account</th>
                    <th scope="col">Builds</th>
                    <th scope="col">Merged</th>
                    <th scope="col">Landed</th>
                    <th scope="col">Never ran</th>
                    <th scope="col">5-hour</th>
                    <th scope="col">Week</th>
                    <th scope="col">{data.history}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((row) => (
                    <tr key={row.key}>
                      <th scope="row">
                        <span className="man">
                          <StatusMark symbol={row.symbol} word={row.until ? `${row.word} until ${resetWords(row.until, now)}` : row.word} />
                          <Link to={here({ account: row.name, never: null, stage: null })}>{row.name}</Link>
                        </span>
                        <span className="mt">{row.until ? `${row.word} until ${resetWords(row.until, now)}` : row.word}</span>
                      </th>
                      <td>{row.builds}</td>
                      <td>{row.merged}</td>
                      <td>{row.landed}</td>
                      <td>{row.neverRan}</td>
                      {row.meter.windows.map((window) => (
                        <td key={window.name}>
                          <MeterCell window={window} readAt={row.meter.readAt} now={now} />
                        </td>
                      ))}
                      <td>
                        <WeekLine points={row.week.points} said={row.week.said} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ) : null}
      </div>
    </>
  );
}
