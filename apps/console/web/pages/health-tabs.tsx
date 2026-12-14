import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router";

import { leave, postForm } from "../api.js";
import { Failed } from "../kit/failed.js";
import { Bars } from "../kit/bars.js";
import { Button, LinkButton } from "../kit/button.js";
import { Chart } from "../kit/chart.js";
import { readAnswer, usePress, useStillShown, type Outcome } from "../kit/press.js";
import { Row } from "../kit/row.js";
import { Section } from "../kit/section.js";
import { StatusMark } from "../kit/status-mark.js";
import { Link } from "../link.js";
import { queryOf } from "../query.js";
import { DEPLOYS_READ, errorsRead, speedRead, type ApiLoadView, type ApiRecordView, type DeploysData, type ErrorFiled, type ErrorsData, type SpeedBars, type SpeedData, type SwitchChoice } from "../routes.js";
import { Header, useTitle } from "./health.js";

/**
 * Health › Speed, Errors and Deploys (#7184), under the same tab row as
 * Overview, Uptime and Agents (health.tsx). Every word comes from the server.
 */

/** A switch kept in the address: each choice a link, the one shown marked. */
function Switch({ label, choices }: { label: string; choices: readonly SwitchChoice[] }) {
  return (
    <nav className="seg hsw" aria-label={label}>
      {choices.map((choice) => (
        <Link key={choice.href} to={choice.href} current={choice.on}>
          {choice.label}
        </Link>
      ))}
    </nav>
  );
}

const SERIES = "Median ms";

/** One chart of bars under its heading, with what it times said under the heading. */
function BarsSection({ chart, goal, goalLabel, empty }: { chart: SpeedBars; goal: number; goalLabel: string; empty?: string | null }) {
  if (!chart.bars.length && !empty) return null;
  return (
    <section className="st" aria-label={chart.title}>
      <h2 className="sec">{chart.title}</h2>
      {chart.note ? <p className="note">{chart.note}</p> : null}
      {empty ? <p className="note">{empty}</p> : null}
      <Bars title={chart.title} bars={chart.bars} goal={goal} goalLabel={goalLabel} legend={chart.legend} />
    </section>
  );
}

/** Small numbers in a row, label over value. */
function Stats({ stats }: { stats: readonly { label: string; value: string }[] }) {
  if (!stats.length) return null;
  return (
    <dl className="hst">
      {stats.map((stat) => (
        <div key={stat.label}>
          <dt>{stat.label}</dt>
          <dd>{stat.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * The API's own record (#7512), first on Speed › API: its span switch and totals, where the busiest routes' time went,
 * the routes by their share of the API's time (each linking to its sample requests in Sentry), and who called.
 */
function Recorded({ view }: { view: ApiRecordView }) {
  return (
    <section className="st rec" aria-label={view.title}>
      <h2 className="sec">{view.title}</h2>
      <p className="note">{view.note}</p>
      <div className="hsws">
        <Switch label="Span" choices={view.ranges} />
      </div>
      <Stats stats={view.stats} />
      {view.empty ? <p className="note">{view.empty}</p> : null}
      {view.split.bars.length ? (
        <section className="st" aria-label={view.split.title}>
          <h3 className="sec">{view.split.title}</h3>
          <p className="note">{view.split.note}</p>
          <Bars title={view.split.title} bars={view.split.bars} partsLegend={view.split.legend} />
        </section>
      ) : null}
      {view.routes.rows.length ? (
        <section className="st" aria-label={view.routes.title}>
          <h3 className="sec">{view.routes.title}</h3>
          <p className="note">{view.routes.note}</p>
          <div className="grp mtw">
            <table className="mtb">
              <thead>
                <tr>
                  {view.routes.columns.map((column) => (
                    <th key={column} scope="col">
                      {column}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {view.routes.rows.map((row) => (
                  <tr key={row.key} className={row.hot ? "hot" : undefined}>
                    <th scope="row" className="rte">
                      {row.href ? (
                        <a href={row.href} target="_blank" rel="noreferrer" title="Sample requests in Sentry">
                          {row.route}
                        </a>
                      ) : (
                        row.route
                      )}
                    </th>
                    {row.cells.map((cell, index) => (
                      <td key={index}>{cell}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
      {view.callers.rows.length ? (
        <section className="st" aria-label={view.callers.title}>
          <h3 className="sec">{view.callers.title}</h3>
          <p className="note">{view.callers.note}</p>
          <div className="grp mtw">
            <table className="mtb">
              <thead>
                <tr>
                  {view.callers.columns.map((column) => (
                    <th key={column} scope="col">
                      {column}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {view.callers.rows.map((row) => (
                  <tr key={row.key}>
                    {row.cells.map((cell, index) =>
                      index === 0 ? (
                        <th key={index} scope="row">
                          {cell}
                          {row.flag ? (
                            <>
                              {" "}
                              <span className="flg">{row.flag}</span>
                            </>
                          ) : null}
                        </th>
                      ) : (
                        <td key={index}>{cell}</td>
                      ),
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </section>
  );
}

/** A table of the server's cells under its heading, the first column a row's heading. */
function CellTable({ columns, rows }: { columns: readonly string[]; rows: readonly { key: string; head: string; cells: readonly string[] }[] }) {
  return (
    <div className="grp mtw">
      <table className="mtb">
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column} scope="col">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <th scope="row" className="rte stm">
                {row.head}
              </th>
              {row.cells.map((cell, index) => (
                <td key={index}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Load beside speed (#7513), under the API's own record and on its span: what is not read yet with the owner's step, the
 * verdict, the totals, the requests, CPU, slowest 5% and instances as small charts on one time axis, and the database's
 * costliest statements.
 */
function Load({ view }: { view: ApiLoadView }) {
  return (
    <section className="st rec" aria-label={view.title}>
      <h2 className="sec">{view.title}</h2>
      <p className="note">{view.note}</p>
      {view.needs.map((need) => (
        <p key={need.key} className="note">
          {need.words}{" "}
          {need.action ? (
            need.action.outside ? (
              <a href={need.action.href} target="_blank" rel="noreferrer">
                {need.action.label}
              </a>
            ) : (
              <Link to={need.action.href}>{need.action.label}</Link>
            )
          ) : null}
        </p>
      ))}
      <p className="note" role="status">
        <strong>{view.verdict}</strong>
      </p>
      <Stats stats={view.stats} />
      {view.empty ? <p className="note">{view.empty}</p> : null}
      {view.charts.map((chart) => (
        <section key={chart.key} className="st" aria-label={chart.title}>
          <h3 className="sec">{chart.title}</h3>
          <Chart
            title={chart.title}
            kind={chart.kind}
            series={[chart.series]}
            suffix={chart.suffix}
            points={chart.points.map((point) => ({ label: point.label, values: { [chart.series]: point.value }, said: point.said }))}
          />
        </section>
      ))}
      <section className="st" aria-label={view.database.title}>
        <h3 className="sec">{view.database.title}</h3>
        <p className="note">{view.database.note}</p>
        {view.database.realtime ? <p className="note">{view.database.realtime}</p> : null}
        {view.database.empty ? <p className="note">{view.database.empty}</p> : null}
        {view.database.rows.length ? <CellTable columns={view.database.columns} rows={view.database.rows.map((row) => ({ key: row.key, head: row.query, cells: row.cells }))} /> : null}
      </section>
    </section>
  );
}

/**
 * Health › Speed: a source switch; for the app's sources, first what members wait for, then one bar per route with
 * its slowest 5% behind it, against the goal; then the median over time.
 */
export function SpeedPage() {
  useTitle("Speed");
  const [search] = useSearchParams();
  const { data, isError } = useQuery(queryOf<SpeedData>(speedRead(search)));
  return (
    <>
      <Header />
      <div className="col hp">
        <Failed failed={isError} />
        {data ? (
          <>
            <div className="hsws">
              <Switch label="Source" choices={data.sources} />
              {data.envs ? <Switch label="Environment" choices={data.envs} /> : null}
            </div>
            <Stats stats={data.stats} />
            {data.empty ? <p className="note">{data.empty}</p> : null}
            {data.emptyAction ? (
              <p>
                <LinkButton to={data.emptyAction.href}>{data.emptyAction.label}</LinkButton>
              </p>
            ) : null}
            {/* The members' own why, unless the source's above already said it (a Sentry key not stored says both). */}
            {data.members ? <BarsSection chart={data.members} goal={data.goalMs} goalLabel={data.goal} empty={data.members.empty === data.empty ? null : data.members.empty} /> : null}
            {/* The API's own count (#7512) after what members wait for, and before Sentry's sampled routes. */}
            {data.recorded ? <Recorded view={data.recorded} /> : null}
            {/* Load beside speed (#7513), on the record's span. */}
            {data.load ? <Load view={data.load} /> : null}
            {data.opens ? <BarsSection chart={data.opens} goal={data.goalMs} goalLabel={data.goal} empty={data.opens.empty} /> : null}
            {data.members ? (
              <BarsSection chart={data.routes} goal={data.goalMs} goalLabel={data.goal} />
            ) : (
              <Bars title={data.routes.title} bars={data.routes.bars} goal={data.goalMs} goalLabel={data.goal} />
            )}
            {/* A line needs two points to be a line. */}
            {data.line.points.length < 2 && data.line.note ? <p className="note">{data.line.note}</p> : null}
            {data.line.points.length > 1 ? (
              <section className="st" aria-label={data.line.title}>
                <h2 className="sec">{data.line.title}</h2>
                {data.line.note ? <p className="note">{data.line.note}</p> : null}
                <Chart
                  title={data.line.title}
                  kind="line"
                  series={[SERIES]}
                  points={data.line.points.map((point) => ({ label: point.label, values: { [SERIES]: point.ms } }))}
                  goal={{ value: data.goalMs, label: data.goal }}
                />
              </section>
            ) : null}
          </>
        ) : null}
      </div>
    </>
  );
}

type ErrorRow = ErrorsData["rows"][number];

/** Where a row ends: its issue, words saying why it is not filed, or the press that files it, pending while its own press is on its way. */
function ErrorEnd({ row, onFile, pending }: { row: ErrorRow; onFile: (row: ErrorRow) => void; pending: boolean }) {
  const action = row.action;
  if (action.kind === "issue") {
    return (
      <LinkButton to={action.href} quiet>
        {action.label}
      </LinkButton>
    );
  }
  if (action.kind === "words") return <span className="mt" title={action.why}>{action.words}</span>;
  return (
    <Button quiet label={`${action.label}: ${row.title}`} onPress={() => onFile(row)} pending={pending}>
      {action.label}
    </Button>
  );
}

/** Health › Errors: Sentry's new errors, each opening in Sentry, filed as an issue, or pressed to be. */
export function ErrorsPage() {
  useTitle("Errors");
  const [search] = useSearchParams();
  const client = useQueryClient();
  const { data, isError } = useQuery(queryOf<ErrorsData>(errorsRead(search)));
  // Each error is filed as a press of its own (kit/press.tsx, #7647): only its own button waits, and its toast says how it ended.
  const press = usePress();
  const shown = useStillShown();
  const keyOf = (id: string) => `file-error-${id}`;
  /** "File and plan it": the console files the issue and the page goes to it, where the frame says what came of it. A refusal is said in its toast. */
  const file = (row: ErrorRow) =>
    void press.run(keyOf(row.id), `${row.action.kind === "file" ? row.action.label : "File"}: ${row.title}`, async (signal): Promise<Outcome> => {
      const response = await postForm(`/errors/${row.id}/file`, {}, signal);
      const { body, outcome } = await readAnswer<ErrorFiled & { again?: boolean }>(response);
      if (body && "href" in body) {
        // A press outlives its page: a reader who has gone elsewhere stays there, and the toast says it was filed.
        if (shown.current) leave.to(body.href);
        return { ok: true, words: shown.current ? null : `Filed: ${body.href}` };
      }
      void client.invalidateQueries({ queryKey: ["health", "errors"] });
      // An answer with nowhere to go did nothing the page can show.
      return outcome.ok ? { ok: false, words: `The console answered ${response.status}.` } : outcome;
    });

  return (
    <>
      <Header />
      <div className="col hp">
        <Failed failed={isError} />
        {data?.note ? <p className="note">{data.note}</p> : null}
        <Section title="New errors">
          {(data?.rows ?? []).map((row) => (
            <Row
              key={row.id}
              id={`error-${row.id}`}
              mark={<StatusMark symbol={row.symbol} word={row.word} />}
              title={<Link to={row.href}>{row.title}</Link>}
              detail={row.facts}
              end={<ErrorEnd row={row} onFile={file} pending={press.pending(keyOf(row.id))} />}
            />
          ))}
        </Section>
        {data?.more ? (
          <p className="note">
            <Link to={data.more.href}>{data.more.label}</Link>
          </p>
        ) : null}
        {data?.tail ? <p className="note">{data.tail}</p> : null}
      </div>
    </>
  );
}

/** Health › Deploys: Staging and Production, each deploy leading to where it ran, and what production does not have yet. */
export function DeploysPage() {
  useTitle("Deploys");
  const { data, isError } = useQuery(queryOf<DeploysData>(DEPLOYS_READ));
  return (
    <>
      <Header />
      <div className="col hp">
        <Failed failed={isError} />
        {data?.unread ? (
          <p className="note bad" role="status">
            {data.unread}
          </p>
        ) : null}
        {data?.waiting ? <p className="note">{data.waiting}</p> : null}
        {(data?.envs ?? []).map((env) => (
          <Section key={env.key} title={env.name}>
            {env.none ? <Row mark={<StatusMark symbol="idle" word={env.none} />} title={env.none} /> : null}
            {env.deploys.map((deploy) => (
              <Row
                key={deploy.id}
                to={deploy.href}
                mark={<StatusMark symbol={deploy.symbol} word={deploy.word} />}
                title={<span className="mono">{deploy.sha}</span>}
                detail={`${deploy.word} · ${deploy.when} · ${deploy.label}`}
              />
            ))}
          </Section>
        ))}
        {data ? <p className="note">{data.synced}</p> : null}
      </div>
    </>
  );
}
