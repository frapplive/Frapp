import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useSearchParams } from "react-router";

import { leave, postForm } from "../api.js";
import { Failed } from "../kit/failed.js";
import { Bars } from "../kit/bars.js";
import { Button, LinkButton } from "../kit/button.js";
import { Chart } from "../kit/chart.js";
import { Row } from "../kit/row.js";
import { Section } from "../kit/section.js";
import { StatusMark } from "../kit/status-mark.js";
import { Link } from "../link.js";
import { queryOf } from "../query.js";
import { DEPLOYS_READ, errorsRead, speedRead, type DeploysData, type ErrorFiled, type ErrorsData, type SpeedBars, type SpeedData, type SwitchChoice } from "../routes.js";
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
            {data.stats.length ? (
              <dl className="hst">
                {data.stats.map((stat) => (
                  <div key={stat.label}>
                    <dt>{stat.label}</dt>
                    <dd>{stat.value}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
            {data.empty ? <p className="note">{data.empty}</p> : null}
            {data.emptyAction ? (
              <p>
                <LinkButton to={data.emptyAction.href}>{data.emptyAction.label}</LinkButton>
              </p>
            ) : null}
            {/* The members' own why, unless the source's above already said it (a Sentry key not stored says both). */}
            {data.members ? <BarsSection chart={data.members} goal={data.goalMs} goalLabel={data.goal} empty={data.members.empty === data.empty ? null : data.members.empty} /> : null}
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

function ErrorEnd({ row, onFile, busy }: { row: ErrorRow; onFile: (id: string) => void; busy: boolean }) {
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
    <Button quiet label={`${action.label}: ${row.title}`} onPress={() => onFile(row.id)} disabled={busy}>
      {action.label}
    </Button>
  );
}

/** Health › Errors: Sentry's new errors, each opening in Sentry, filed as an issue, or pressed to be. */
export function ErrorsPage() {
  useTitle("Errors");
  const [search] = useSearchParams();
  const { data, isError } = useQuery(queryOf<ErrorsData>(errorsRead(search)));
  const [pressing, setPressing] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  /** "File and plan it": the console files the issue and the page goes to it, where the frame says what came of it. */
  const file = async (id: string) => {
    setPressing(id);
    setProblem(null);
    try {
      const response = await postForm(`/errors/${id}/file`);
      const body = (await response.json().catch(() => null)) as (ErrorFiled & { again?: boolean }) | null;
      if (body && "href" in body) return leave.to(body.href);
      setProblem(body && "problem" in body ? body.problem : `The console answered ${response.status}.`);
    } catch {
      setProblem("The console did not answer.");
    }
    setPressing(null);
  };

  return (
    <>
      <Header />
      <div className="col hp">
        <Failed failed={isError} />
        {problem ? (
          <p className="note bad" role="alert">
            {problem}
          </p>
        ) : null}
        {data?.note ? <p className="note">{data.note}</p> : null}
        <Section title="New errors">
          {(data?.rows ?? []).map((row) => (
            <Row
              key={row.id}
              id={`error-${row.id}`}
              mark={<StatusMark symbol={row.symbol} word={row.word} />}
              title={<Link to={row.href}>{row.title}</Link>}
              detail={row.facts}
              end={<ErrorEnd row={row} onFile={(id) => void file(id)} busy={pressing !== null} />}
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
