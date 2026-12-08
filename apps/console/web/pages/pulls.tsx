import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";

import { postForm } from "../api.js";
import { Button } from "../kit/button.js";
import { Icon } from "../kit/icon.js";
import { PageHeader } from "../kit/page-header.js";
import { PressChip } from "../kit/press-chip.js";
import { StatusMark } from "../kit/status-mark.js";
import { Link } from "../link.js";
import { queryOf } from "../query.js";
import { findHref, pullsHref, pullTab, PULLS_READ, type FixAnswer, type FixPress, type PressChip as Chip, type PullsData, type PullsRow } from "../routes.js";

/** The data with one row's Fix in its chip's place: what the next read will say, drawn as soon as the press is answered. */
export function withChip(data: PullsData, number: number, chip: Chip): PullsData {
  return {
    ...data,
    tabs: data.tabs.map((tab) => ({ ...tab, rows: tab.rows.map((row) => (row.number === number ? { ...row, fix: { kind: "press", chip, again: null }, symbol: chip.symbol, word: chip.words } : row)) })),
  };
}

/** The Fix button, or the chip a press left with the button back beside it once the fix has ended. */
function FixEnd({ row, onFix, busy }: { row: PullsRow; onFix: (row: PullsRow, press: FixPress) => void; busy: boolean }) {
  const fix = row.fix;
  if (!fix) return null;
  const button = (press: FixPress) => (
    <Button quiet label={`${press.label}: #${row.number}`} onPress={() => onFix(row, press)} disabled={busy}>
      {press.label}
    </Button>
  );
  if (fix.kind === "button") return <span className="pra">{button(fix.press)}</span>;
  return (
    <span className="pra">
      <PressChip chip={fix.chip} />
      {fix.again ? button(fix.again) : null}
    </span>
  );
}

/** One open pull request: the row opens its page in the console; the icon beside it opens it on GitHub; a Fix press ends it. */
function PullRow({ row, onFix, busy }: { row: PullsRow; onFix: (row: PullsRow, press: FixPress) => void; busy: boolean }) {
  return (
    <div className="r pr" id={`pull-${row.number}`}>
      <Link to={row.href} className="prl">
        <StatusMark symbol={row.symbol} word={row.word} />
        <span className="mono mu">#{row.number}</span>
        <span className="prt">
          <span className="tt el">{row.title}</span>
          {row.why ? (
            <span className="mt el" title={row.why}>
              {row.why}
            </span>
          ) : null}
        </span>
        <span className="x-fx" />
        <span className={`x-ck el ${row.checks.tone}`}>{row.checks.words}</span>
        <span className={`x-rv el ${row.review.tone}`}>{row.review.words}</span>
        <span className="x-ch mono">
          {row.changes ? (
            <>
              <span className="add">{row.changes.added}</span> <span className="del">{row.changes.removed}</span>
            </>
          ) : null}
        </span>
        <span className="x-ask el">{row.askedBy}</span>
        <span className="x-when fa">{row.changed}</span>
      </Link>
      <a className="ib prg" href={row.githubHref} target="_blank" rel="noopener noreferrer" aria-label={`Open #${row.number} on GitHub`} title="Open on GitHub (new tab)">
        <Icon name="out" />
      </a>
      <FixEnd row={row} onFix={onFix} busy={busy} />
    </div>
  );
}

/**
 * Pull requests (#7182): the open pull requests in four tabs. Ready to merge is the owner's merge list, Merge queue is
 * GitHub's queue, Needs a fix is a conflict, failed checks or changes asked for, and Open only waits (a draft last). Each
 * row opens the pull request's page in the console, and the icon beside it opens it on GitHub. On Needs a fix, a Fix
 * press becomes a chip that says what came of it until the fix ends; a second press is handed the same chip and starts
 * no second agent. Every word comes from the server.
 */
export function PullsPage() {
  const client = useQueryClient();
  const [search] = useSearchParams();
  const current = pullTab(search.get("tab"));
  const { data, isError } = useQuery(queryOf<PullsData>(PULLS_READ));
  // The pull request a Fix press is on its way for: every Fix button is off until the console answers, so a second press sends nothing.
  const [pressing, setPressing] = useState<number | null>(null);
  const [said, setSaid] = useState<{ bad: boolean; words: string } | null>(null);
  const tab = data?.tabs.find((one) => one.tab === current) ?? null;

  useEffect(() => {
    document.title = `${tab && current !== "ready" ? `${tab.label} · ` : ""}Pull requests · Frapp Console`;
  }, [tab, current]);

  const fix = async (row: PullsRow, press: FixPress) => {
    if (pressing !== null) return;
    setPressing(row.number);
    setSaid(null);
    try {
      const response = await postForm(`/pulls/${row.number}/fix`, { back: "/pulls" });
      const body = (await response.json().catch(() => null)) as FixAnswer | null;
      // A 200 with no chip (the same press received twice, or its status not read) still placed the fix: the next read draws it.
      if (response.ok) {
        const chip = body && "press" in body ? body.press : null;
        await client.cancelQueries({ queryKey: PULLS_READ.key });
        if (chip) client.setQueryData<PullsData>(PULLS_READ.key, (before) => (before ? withChip(before, row.number, chip) : before));
        if (body && "already" in body && body.already) setSaid({ bad: false, words: `A fix of #${row.number} was already under way, so no second agent was started.` });
      } else {
        setSaid({ bad: true, words: `${press.label} was not started. ${body && "problem" in body ? body.problem : `The console answered ${response.status}.`}` });
      }
    } catch {
      setSaid({ bad: true, words: `${press.label} was not started. The console did not answer.` });
    }
    await client.invalidateQueries({ queryKey: PULLS_READ.key });
    setPressing(null);
  };

  return (
    <>
      <PageHeader title="Pull requests" current={pullsHref(current)} tabs={(data?.tabs ?? []).map((one) => ({ label: one.label, to: pullsHref(one.tab), count: one.count }))}>
        <Link to={findHref("", "pulls")} className="ib" aria-label="Search pull requests" title="Search pull requests">
          <Icon name="find" />
        </Link>
        {data ? (
          <a className="ib" href={data.githubHref} target="_blank" rel="noopener noreferrer" aria-label="Open the pull requests on GitHub" title="Open the pull requests on GitHub (new tab)">
            <Icon name="out" />
          </a>
        ) : null}
      </PageHeader>
      <div className="col">
        {isError ? (
          <p className="note bad" role="alert">
            The console did not answer. This page catches up by itself when it does.
          </p>
        ) : null}
        {said ? (
          <p className={`note${said.bad ? " bad" : ""}`} role={said.bad ? "alert" : "status"}>
            {said.words}
          </p>
        ) : null}
        {data && !data.copied ? (
          <div className="grp">
            <div className="r">
              <StatusMark symbol="idle" word="Not copied yet" />
              <span className="bx">
                <span className="tt">Nothing has been copied from GitHub yet</span>
              </span>
              <Link to="/health" className="btn gh">
                Open Health
              </Link>
            </div>
          </div>
        ) : tab ? (
          <section className={`st pls${tab.rows.some((row) => row.fix) ? " hasfix" : ""}`} aria-label={tab.label}>
            <div className="prh" aria-hidden="true">
              <span />
              <span />
              <span>Pull request</span>
              <span className="x-fx" />
              <span className="x-ck">Checks</span>
              <span className="x-rv">Review</span>
              <span className="x-ch">Changes</span>
              <span className="x-ask">Asked by</span>
              <span className="x-when">Changed</span>
            </div>
            <div className="grp">
              {tab.rows.length ? (
                tab.rows.map((row) => <PullRow key={row.number} row={row} onFix={(one, press) => void fix(one, press)} busy={pressing !== null} />)
              ) : (
                <div className="r">
                  <span className="mt">{tab.empty}</span>
                </div>
              )}
            </div>
            <p className="note">{data?.synced}</p>
          </section>
        ) : null}
      </div>
    </>
  );
}
