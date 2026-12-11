import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";

import { useFilterPanel } from "../kit/filter-panel.js";
import { IssuesButtons, IssuesTab } from "./issues-tab.js";
import { postForm } from "../api.js";
import { Button, LinkButton } from "../kit/button.js";
import { PageHeader } from "../kit/page-header.js";
import { Row } from "../kit/row.js";
import { StatusMark } from "../kit/status-mark.js";
import { Link } from "../link.js";
import { queryOf } from "../query.js";
import {
  epicsRead,
  WORK_READ,
  roadmapHref,
  roadmapTab,
  SHELL_READ,
  type RoadmapAnswer,
  type RoadmapData,
  type RoadmapEpic,
  type RoadmapNext,
  type RoadmapTab,
  type StuckRowData,
} from "../routes.js";

/** What one press does: post a form, and say what came of it. Every press on the page goes through one of these. */
type Press = (key: string, path: string, fields: Record<string, string>, refused: string) => void;

/** An epic's progress as one bar split by where its issues stand: every length an attribute, as a share of the bar's own width. */
function SegmentBar({ bar, thin = false }: { bar: RoadmapEpic["bar"]; thin?: boolean }) {
  const height = thin ? 4 : 8;
  const shares = bar.segments.map((segment) => (bar.total > 0 ? (segment.count / bar.total) * 100 : 0));
  // Each segment starts where the ones before it end.
  const starts = shares.map((_, index) => shares.slice(0, index).reduce((sum, share) => sum + share, 0));
  return (
    <svg className={`sgb${thin ? " thin" : ""}`} width="100%" height={height} role="img" aria-label={bar.words}>
      <rect className="sg-rest" x="0" y="0" width="100%" height={height} />
      {bar.segments.map((segment, index) =>
        (shares[index] ?? 0) > 0 ? (
          <rect key={segment.key} className={`sg-${segment.key}`} x={`${(starts[index] ?? 0).toFixed(2)}%`} y="0" width={`${(shares[index] ?? 0).toFixed(2)}%`} height={height} />
        ) : null,
      )}
    </svg>
  );
}

/**
 * A day's count as a small bar each, oldest first: every length an attribute, the bars' places as shares of the
 * drawing's own width and their heights in pixels, so it is drawn at its real size whatever the card's width. Pointing
 * at a day, or reaching it by keyboard, says its number.
 */
function DayBars({ title, word, days }: { title: string; word: string; days: readonly { label: string; value: number }[] }) {
  if (days.length === 0) return null;
  const height = 36;
  const most = Math.max(1, ...days.map((day) => day.value));
  const slot = 100 / days.length;
  return (
    <svg className="dbars" width="100%" height={height} role="group" aria-label={title}>
      {days.map((day, index) => {
        const tall = day.value > 0 ? Math.max(3, (day.value / most) * (height - 2)) : 1;
        return (
          <rect key={day.label} className={day.value > 0 ? "db" : "db z"} x={`${(index * slot + slot * 0.15).toFixed(2)}%`} y={height - tall} width={`${(slot * 0.7).toFixed(2)}%`} height={tall} tabIndex={0} role="img" aria-label={`${day.label}: ${word} ${day.value}`}>
            <title>{`${day.label}: ${word} ${day.value}`}</title>
          </rect>
        );
      })}
    </svg>
  );
}

/** The Next row's words and its one button. A start is a press; the rest go where the thing is done. */
function NextAction({ next, press, busy }: { next: RoadmapNext; press: Press; busy: string | null }) {
  switch (next.kind) {
    case "start":
      return (
        <>
          <span className="rnxw el">
            <Link to={next.href} className="mono">
              #{next.issue}
            </Link>{" "}
            <span className="el">{next.title}</span> <span className="fa">({next.why})</span>
          </span>
          {busy === `start-${next.issue}` ? (
            <span className="chip" role="status">
              Starting…
            </span>
          ) : (
            <Button quiet label={`Start a plan on #${next.issue}`} disabled={busy !== null} onPress={() => press(`start-${next.issue}`, `/issues/${next.issue}/start`, { kind: "plan", account: "" }, "Not started.")}>
              Start plan
            </Button>
          )}
        </>
      );
    case "ready":
      return (
        <>
          <span className="rnxw el">{next.words}</span>
          <LinkButton to={next.href} quiet>
            {next.button}
          </LinkButton>
        </>
      );
    case "review":
      return (
        <>
          <span className="rnxw el">
            A plan waits on{" "}
            <Link to={next.href} className="mono">
              #{next.issue}
            </Link>
          </span>
          <LinkButton to={next.cardHref} quiet>
            Review plan
          </LinkButton>
        </>
      );
    case "fix":
      return (
        <>
          <span className="rnxw el">{next.why}</span>
          <LinkButton to={next.href} quiet>
            Fix
          </LinkButton>
        </>
      );
    case "blocked":
      return (
        <>
          <span className="rnxw el">
            <Link to={next.href} className="mono">
              #{next.issue}
            </Link>{" "}
            <span className="el">{next.title}</span>
          </span>
          <span className="chip" title={next.chip.all}>
            {next.chip.lead}{" "}
            <Link to={next.chip.first.href} className="mono">
              #{next.chip.first.number}
            </Link>
            {next.chip.rest}
          </span>
        </>
      );
    case "none":
      return <span className="rnxw fa">{next.words}</span>;
  }
}

/** How much under an epic is stuck: opens the Stuck list on this page, cut to that epic. Its number is that list's row count. */
const StuckChip = ({ epic, tab }: { epic: RoadmapEpic; tab: RoadmapTab }) =>
  epic.stuck ? (
    <Link to={roadmapHref({ tab, stuck: true, epic: epic.number })} className="chip bad">
      {epic.stuck.words}
    </Link>
  ) : null;

/** An epic's go (#7017): who gave it and when, and Revoke for its giver or the owner. Its steps' plans build on it with no card. */
const GoChip = ({ epic, press, busy }: { epic: RoadmapEpic; press: Press; busy: string | null }) =>
  epic.go ? (
    <>
      <span className="chip" title={`${epic.go.words}: its steps' plans that raise no new decision build with no card`}>
        {epic.go.words}
      </span>
      {epic.go.revoke ? (
        <Button quiet label={`Revoke the go on #${epic.number}`} disabled={busy !== null} onPress={() => press(`revoke-${epic.number}`, `/roadmap/${epic.number}/revoke-go`, {}, "Not revoked.")}>
          Revoke
        </Button>
      ) : null}
    </>
  ) : null;

/** One active epic: its bar, its finished issues a day, who is on it, and its Next row. */
function EpicCard({ epic, press, busy }: { epic: RoadmapEpic; press: Press; busy: string | null }) {
  return (
    <article className="ecd" aria-labelledby={`epic-${epic.number}`}>
      <div className="ech">
        <Link to={epic.href} className="tt el" id={`epic-${epic.number}`}>
          {epic.title}
        </Link>
        <span className="mono fa">#{epic.number}</span>
        <span className="fx" />
        <span className="nw mu">{epic.done}</span>
      </div>
      <SegmentBar bar={epic.bar} />
      <DayBars title={`Issues finished under #${epic.number}, by day`} word="Issues finished" days={epic.finished} />
      <div className="ecm">
        <span className="mu nw">{epic.week}</span>
        <span className="fx" />
        {epic.agents ? (
          <span className="chip" title={epic.agents.words}>
            {epic.agents.label}
          </span>
        ) : null}
        {epic.pulls ? <span className="chip">{epic.pulls}</span> : null}
        <StuckChip epic={epic} tab="active" />
        <GoChip epic={epic} press={press} busy={busy} />
      </div>
      <div className="rnx">
        <span className="lb">Next</span>
        <NextAction next={epic.next} press={press} busy={busy} />
      </div>
    </article>
  );
}

/** One idle epic: its name, a thin bar, how long nothing has moved, its Next button and, for the owner, Park. */
function QuietRow({ epic, word, owner, press, busy }: { epic: RoadmapEpic; word: string; owner: boolean; press: Press; busy: string | null }) {
  return (
    <div className="r qr">
      <StatusMark symbol="idle" word={word} />
      <div className="bx">
        <span className="tt el">
          <Link to={epic.href}>{epic.title}</Link> <span className="mono fa">#{epic.number}</span>
        </span>
        <span className="qm">
          <SegmentBar bar={epic.bar} thin />
          <span className="fa nw">{epic.idle}</span>
          <StuckChip epic={epic} tab="quiet" />
          <GoChip epic={epic} press={press} busy={busy} />
        </span>
        <span className="rnx qn">
          <NextAction next={epic.next} press={press} busy={busy} />
        </span>
      </div>
      {owner ? (
        <Button quiet label={`Park #${epic.number}`} disabled={busy !== null} onPress={() => press(`park-${epic.number}`, `/roadmap/${epic.number}/park`, {}, "Not parked.")}>
          Park
        </Button>
      ) : null}
    </div>
  );
}

/** One stuck row: what it is, why it is stuck, and its one fix as a button. */
function StuckRow({ row, press, busy }: { row: StuckRowData; press: Press; busy: string | null }) {
  const pressing = busy === row.key;
  return (
    <div className="r t" id={row.key}>
      <StatusMark symbol={row.symbol} word={row.word} />
      <div className="bx">
        <span className="tt el">
          <Link to={row.href}>{row.title}</Link>
        </span>
        <span className="mt">
          {row.detail}
          {row.left ? (
            <>
              {" · "}
              {row.left.href ? <Link to={row.left.href}>{row.left.words}</Link> : <span className="mono">{row.left.words}</span>}
            </>
          ) : null}
        </span>
        {row.lines.map((line) => (
          <span className="mt" key={line}>
            {line}
          </span>
        ))}
      </div>
      {pressing ? (
        <span className="chip" role="status">
          Sending…
        </span>
      ) : (
        <span className="sra">
          {[row.press, ...(row.giveBack ? [row.giveBack] : [])].map((one) => (
            <Button key={one.fix} quiet label={`${one.words}: #${row.number}`} disabled={busy !== null} onPress={() => press(row.key, one.path, {}, `Not done on #${row.number}.`)}>
              {one.words}
            </Button>
          ))}
        </span>
      )}
    </div>
  );
}

/** The Stuck list (#7181): every stuck row, the same rows as the Stuck tile counts, then the claims waiting on usage, which carry no press. */
function StuckList({ data, tab, close, press, busy }: { data: RoadmapData; tab: RoadmapTab; close: string; press: Press; busy: string | null }) {
  const { stuck } = data;
  return (
    <section className="st" id="stuck" aria-label={stuck.title}>
      <h2 className="sec">
        <span className="el">
          {stuck.title}
          {stuck.epic ? (
            <>
              {" under "}
              <Link to={stuck.epic.href}>
                {stuck.epic.title ? `${stuck.epic.title} ` : ""}
                <span className="mono">#{stuck.epic.number}</span>
              </Link>
            </>
          ) : null}
        </span>
        <span className="n">{stuck.rows.length}</span>
        <span className="fx" />
        {stuck.epic ? <Link to={roadmapHref({ tab, stuck: true })}>All stuck</Link> : null}
        <Link to={close} className="cls">
          Close
        </Link>
      </h2>
      <div className="grp">
        {stuck.rows.length ? stuck.rows.map((row) => <StuckRow key={row.key} row={row} press={press} busy={busy} />) : <Row title={stuck.empty} />}
      </div>
      {stuck.usage.length ? (
        <>
          <h3 className="sec">
            {stuck.usageWord} <span className="n">{stuck.usage.length}</span>
          </h3>
          <div className="grp">
            {stuck.usage.map((one) => (
              <Row key={one.number} mark={<StatusMark symbol="idle" word={stuck.usageWord} />} title={one.title} detail={one.detail} to={one.href} />
            ))}
          </div>
        </>
      ) : null}
    </section>
  );
}

/** The four tiles across the active epics. Ready to merge leads to Pull requests; Stuck opens the Stuck list here. */
function Tiles({ data, stuckHref }: { data: RoadmapData; stuckHref: string }) {
  const { moving, agents, ready, stuck } = data.tiles;
  return (
    <div className="rtg">
      <div className="rtl">
        <span className="v">{moving.value}</span>
        <span className="w">{moving.word}</span>
        <DayBars title="Things moved under active epics, by day" word="Moved" days={moving.trend} />
      </div>
      <div className="rtl">
        <span className="v">{agents.value}</span>
        <span className="w">{agents.word}</span>
        {agents.names.length ? <span className="mt el">{agents.names.join(", ")}</span> : null}
      </div>
      <div className="rtl">
        <span className="v">{ready.value}</span>
        <span className="w">{ready.word}</span>
        {ready.value ? (
          <LinkButton to={ready.href} quiet>
            {ready.button}
          </LinkButton>
        ) : null}
      </div>
      <div className="rtl">
        <span className="v">{stuck.value}</span>
        <span className="w">{stuck.word}</span>
        {stuck.value ? (
          <LinkButton to={stuckHref} quiet>
            {stuck.button}
          </LinkButton>
        ) : null}
      </div>
    </div>
  );
}

/**
 * Roadmap (#7181): Active, Idle and Finished epics as tabs, and All issues, the list that was Issues' page (issues-tab.tsx). Active has four tiles across the active epics, then a card
 * for each with its progress as one bar, its finished issues a day, who is on it, and the one thing to do next on it.
 * Idle epics are rows with the same Next and, for the owner, Park. The Stuck tile and each epic's "N stuck" chip open
 * the Stuck list on this page, one row per stuck thing with its one fix. Every press says what came of it here, a
 * start too ("#7420 added · 3rd up next"), and never moves the reader to another page (#7420). Every word comes from the server.
 */
export function RoadmapPage() {
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const client = useQueryClient();
  const tab = roadmapTab(search.get("tab"));
  const onIssues = tab === "issues";
  // All issues reads its own list (issues-tab.tsx); the epics' read still gives every tab's heading its count.
  const { data, isError } = useQuery(queryOf<RoadmapData>(epicsRead(onIssues ? new URLSearchParams() : search)));
  const filter = useFilterPanel();
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    document.title = "Roadmap · Frapp Console";
  }, []);

  const all = search.get("all") === "1";
  const showStuck = search.get("show") === "stuck";
  const here = roadmapHref({ tab, all });

  const reread = () => Promise.all([client.invalidateQueries({ queryKey: ["roadmap"] }), client.invalidateQueries({ queryKey: SHELL_READ.key })]);

  const press: Press = (key, path, fields, refused) => {
    if (busy) return;
    setBusy(key);
    setProblem(null);
    setNotice(null);
    void (async () => {
      let said: RoadmapAnswer | null = null;
      let status = 0;
      try {
        const response = await postForm(path, fields);
        status = response.status;
        said = (await response.json().catch(() => null)) as RoadmapAnswer | null;
      } catch {
        said = { problem: "The console did not answer." };
      }
      // A start says where it went, here on the Roadmap (#7420): "#7420 added · 3rd up next". Only an answer with nothing to
      // say in place (a second press, asked to go on) still opens where it points.
      if (said && "href" in said && !("notice" in said && said.notice)) {
        client.removeQueries({ queryKey: WORK_READ.key });
        await reread();
        setBusy(null);
        void navigate(said.href);
        return;
      }
      if (said && "notice" in said) setNotice(said.notice ?? null);
      else setProblem(`${refused} ${said && "problem" in said ? said.problem : `The console answered ${status}.`}`);
      await reread();
      setBusy(null);
    })();
  };

  const tabs = data?.tabs.map((one) => ({ label: one.count === null ? one.word : `${one.word} ${one.count}`, to: roadmapHref({ tab: one.tab }), current: one.tab === tab })) ?? [];
  const showAll = (shown: number, total: number) =>
    total > shown && !all ? (
      <Link to={roadmapHref({ tab, all: true })} className="tail">
        Show all {total}
      </Link>
    ) : null;

  return (
    <>
      <PageHeader title="Roadmap" tabs={tabs}>
        {onIssues ? <IssuesButtons filtering={filter.open} onFilter={filter.toggle} panel={filter.id} /> : null}
      </PageHeader>
      <div className="col">
        {onIssues ? <IssuesTab filterOpen={filter.open} filterId={filter.id} /> : null}
        {/* On All issues this read gives only the tabs, so a failure is said there too: the tabs are missing. */}
        {isError ? (
          <p className="note" role="alert">
            The console did not answer. Open the page again.
          </p>
        ) : null}
        {problem ? (
          <p className="note bad" role="alert">
            {problem}
          </p>
        ) : null}
        {notice ? (
          <p className="note" role="status">
            {notice}
          </p>
        ) : null}
        {data && !data.copied && !onIssues ? (
          <p className="note">
            {data.notCopied} <Link to="/health">Open Health</Link>
          </p>
        ) : null}
        {data && data.copied && !onIssues ? (
          <>
            {showStuck ? <StuckList data={data} tab={tab} close={here} press={press} busy={busy} /> : null}
            {tab === "active" ? (
              <>
                <Tiles data={data} stuckHref={roadmapHref({ tab, all, stuck: true })} />
                <section className="st" aria-label="Active">
                  <h2 className="sec">
                    Active <span className="n">{data.activeTotal}</span>
                    <span className="lg">
                      {data.legend.map((one) => (
                        <span key={one.key}>
                          <i className={`sg-${one.key}`} aria-hidden="true" />
                          {one.word}
                        </span>
                      ))}
                    </span>
                    {showAll(data.active.length, data.activeTotal)}
                  </h2>
                  {data.active.length ? (
                    <div className="ecg">
                      {data.active.map((one) => (
                        <EpicCard key={one.number} epic={one} press={press} busy={busy} />
                      ))}
                    </div>
                  ) : (
                    <div className="grp">
                      <Row title={data.words.noActive} />
                    </div>
                  )}
                </section>
              </>
            ) : null}
            {tab === "quiet" ? (
              <section className="st" aria-label={data.words.idleWord}>
                <h2 className="sec">
                  {data.words.idleWord} <span className="n">{data.quietTotal}</span>
                  <span className="fa sm">{data.words.quietNote}</span>
                  {showAll(data.quiet.length, data.quietTotal)}
                </h2>
                <div className="grp">
                  {data.quiet.length ? (
                    data.quiet.map((one) => <QuietRow key={one.number} epic={one} word={data.words.idleWord} owner={data.owner} press={press} busy={busy} />)
                  ) : (
                    <Row title={data.words.noQuiet} />
                  )}
                </div>
              </section>
            ) : null}
            {tab === "finished" ? (
              <section className="st" aria-label={data.words.finishedWord}>
                <h2 className="sec">
                  {data.words.finishedWord} <span className="n">{data.finishedTotal}</span>
                  {data.words.finishedNewest ? <span className="fa sm tail">{data.words.finishedNewest}</span> : null}
                </h2>
                <div className="grp">
                  {data.finished.length ? (
                    data.finished.map((one) => (
                      <Row key={one.number} to={one.href} mark={<StatusMark symbol="ok" word={data.words.finishedWord} />} title={`#${one.number} ${one.title}`} {...(one.closed ? { detail: one.closed } : {})} />
                    ))
                  ) : (
                    <Row title={data.words.noFinished} />
                  )}
                </div>
              </section>
            ) : null}
          </>
        ) : null}
      </div>
    </>
  );
}
