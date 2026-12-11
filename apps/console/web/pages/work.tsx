import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Fragment, useEffect, useState, type DragEvent, type KeyboardEvent } from "react";
import { useLocation, useNavigate } from "react-router";

import { postForm } from "../api.js";
import { Button, LinkButton } from "../kit/button.js";
import { CardView, useCardAnswer } from "../kit/card.js";
import { Failed } from "../kit/failed.js";
import { Icon } from "../kit/icon.js";
import { Menu, type MenuItem } from "../kit/menu.js";
import { resetWords, useMinute } from "../kit/meter.js";
import { PageHeader } from "../kit/page-header.js";
import { PressChip } from "../kit/press-chip.js";
import { StatusMark } from "../kit/status-mark.js";
import { Track, WorkIcon } from "../kit/track.js";
import { Link } from "../link.js";
import { queryOf } from "../query.js";
import { ACCESS_READ, GRANTED_PATH, SHELL_READ, stallReleasePath, stallRestartPath, START_ALL_PATH, WORK_PATH, WORK_READ, type FixAnswer, type WorkData, type WorkRow, type WorkRun, type WorkSectionData } from "../routes.js";

/** The key Start all's press is held under, apart from any row's. */
const START_ALL_KEY = "start-all";

/** Where a row is moved to, as `POST /queue/:id/move` reads it. */
type Place = { to: "top" } | { to: "end" } | { to: "before"; before: number };
/** What a press on one row said, under that row: what came of it, or why nothing was done. */
type Said = { key: string; bad: boolean; words: string } | null;

/** "#7420 One Work page", or its title alone when it names no number. */
const subject = (row: Pick<WorkRow, "number" | "title">) => (row.number === null ? row.title : `#${row.number} ${row.title}`);

/** The line with one row taken out and put back at `place`: what the server will answer, drawn before it does. Rows are named by their row of the line. */
export function reordered<T extends { row: number | null }>(line: readonly T[], id: number, place: Place): T[] {
  const moved = line.find((one) => one.row === id);
  if (!moved) return [...line];
  const rest = line.filter((one) => one.row !== id);
  const at = place.to === "top" ? 0 : place.to === "end" ? rest.length : rest.findIndex((one) => one.row === place.before);
  if (at < 0) return [...line];
  return [...rest.slice(0, at), moved, ...rest.slice(at)];
}

/** The data with Up next in a new order: drawn at once, before the server answers. */
const withLine = (data: WorkData, drawn: (rows: readonly WorkRow[]) => WorkRow[]): WorkData => ({
  ...data,
  sections: data.sections.map((section) => (section.key === "up_next" ? { ...section, rows: drawn(section.rows) } : section)),
});

/** The data with one row's press drawn in place: its chip, and its button gone while the press is open. */
export function withChip(data: WorkData, key: string, chip: NonNullable<WorkRow["chip"]>): WorkData {
  return {
    ...data,
    sections: data.sections.map((section) => ({ ...section, rows: section.rows.map((row) => (row.key === key ? { ...row, chip, button: chip.open ? null : row.button } : row)) })),
  };
}

/** What a row's button does that the page carries out: a press that posts, said on its row. */
interface Presses {
  onReview: () => void;
  onBuild: (row: WorkRow, at: number) => void;
  onFix: (row: WorkRow) => void;
  onGrant: (row: WorkRow, gaps: readonly number[]) => void;
  onRestart: (row: WorkRow, issue: number) => void;
  onGiveBack: (row: WorkRow, issue: number) => void;
  onHold: (row: WorkRow) => void;
}

/** The one button a row has, only when it needs the reader. */
function RowButton({ row, open, busy, onReview, onBuild, onFix, onGrant, onRestart, onGiveBack }: { row: WorkRow; open: boolean; busy: boolean } & Presses) {
  const button = row.button;
  if (!button) return null;
  if (button.kind === "review")
    return (
      <Button label={`${open ? "Close the plan" : "Review the plan"}: ${subject(row)}`} onPress={onReview}>
        {open ? "Close" : "Review"}
      </Button>
    );
  // An agent's question opens inside its row, as a plan does (#7600).
  if (button.kind === "answer")
    return (
      <Button label={`${open ? "Close the question" : "Answer the question"}: ${row.title}`} onPress={onReview}>
        {open ? "Close" : "Answer"}
      </Button>
    );
  if (button.kind === "grant")
    return (
      <Button label={`Granted: ${row.title}`} onPress={() => onGrant(row, button.gaps)} disabled={busy}>
        Granted
      </Button>
    );
  if (button.kind === "restart")
    return (
      <Button label={`Restart #${button.issue}: give its claim back and line up a fresh plan`} onPress={() => onRestart(row, button.issue)} disabled={busy}>
        Restart
      </Button>
    );
  if (button.kind === "give_back")
    return (
      <Button label={`Give back #${button.issue}: release its claim to the board`} onPress={() => onGiveBack(row, button.issue)} disabled={busy}>
        Give back
      </Button>
    );
  if (button.kind === "open")
    return (
      <LinkButton to={button.href} quiet>
        {button.label}
      </LinkButton>
    );
  if (button.kind === "build")
    return (
      <Button label={`Build: ${subject(row)}`} onPress={() => onBuild(row, button.row)} disabled={busy}>
        Build
      </Button>
    );
  if (button.kind === "fix")
    return (
      <Button label={`${button.press.label}: ${subject(row)}`} onPress={() => onFix(row)} disabled={busy}>
        Fix
      </Button>
    );
  return (
    <a className="btn" href={button.href} target="_blank" rel="noopener noreferrer" aria-label={`Merge ${row.pull ? `#${row.pull.number}` : subject(row)} on GitHub (new tab)`}>
      Merge
      <Icon name="out" className="mno" />
    </a>
  );
}

/** A step started on an epic's go (#7017): a quiet line saying whose go, and Hold for its giver or the owner. */
function GoNote({ row, busy, onHold }: { row: WorkRow; busy: boolean; onHold: (row: WorkRow) => void }) {
  if (!row.go) return null;
  return (
    <>
      <span className="chip wgo" title={row.go.words}>
        {row.go.words}
      </span>
      {row.go.hold ? (
        <Button quiet label={`Hold: ${subject(row)}`} onPress={() => onHold(row)} disabled={busy}>
          Hold
        </Button>
      ) : null}
    </>
  );
}

interface RowProps {
  row: WorkRow;
  tied: boolean;
  marked: boolean;
  open: boolean;
  busy: boolean;
  said: Said;
  drag: { draggable: boolean; className: string; handlers: Partial<Record<"onDragStart" | "onDragOver" | "onDrop" | "onDragEnd", (event: DragEvent) => void>>; onStep: (event: KeyboardEvent) => void } | null;
  presses: Presses;
  menu: readonly MenuItem[];
}

/** "step 3 of 6 · Write the tests". */
/** Past this many steps a plan's bar is one filled line: a segment each would be too thin to see. */
const STEP_SEGMENTS_MOST = 12;

const stepWords = (step: NonNullable<WorkRun["step"]>) => `step ${step.at} of ${step.of}${step.name ? ` · ${step.name}` : ""}`;

/**
 * A running row (#7467; the top bar and running rows page, picked as drawn 2026-12-10): the mark on its left moves while
 * its agent works, its state is one word over a bar of its plan's steps, and on its right its pull request, the checks
 * done of all, and where it runs, or when a start its account's limit paused carries on.
 */
function RunRow({ row, run, tied, marked, open, busy, said, presses, menu }: Omit<RowProps, "drag"> & { run: WorkRun }) {
  const now = useMinute();
  const checks = run.checks;
  const done = checks ? checks.passed + checks.failed : 0;
  return (
    <div className={`r wr wrun${tied ? " tied" : ""}${marked ? " hit" : ""}`} id={row.key} data-row={row.row ?? undefined} title={row.detail}>
      <span className={`rmk ${run.mark}`} role="img" aria-label={run.word} />
      <span className="wm">
        <span className="tt el">
          {row.number !== null ? <span className="mono mu">#{row.number} </span> : null}
          {row.href ? <Link to={row.href}>{row.title}</Link> : row.title}
        </span>
        <span className="wst">
          <b>{run.word}</b>
          {run.step ? (
            <>
              {run.step.of <= STEP_SEGMENTS_MOST ? (
                <span className="wsb" role="img" aria-label={stepWords(run.step)}>
                  {Array.from({ length: run.step.of }, (_, index) => (
                    <i key={index} className={index + 1 < (run.step?.at ?? 0) ? "d" : index + 1 === run.step?.at ? (run.mark === "paused" ? "d" : "n") : ""} />
                  ))}
                </span>
              ) : (
                <svg className="wsb wsl" viewBox="0 0 100 5" preserveAspectRatio="none" role="img" aria-label={stepWords(run.step)}>
                  <rect className="wsl0" x="0" y="0" width="100" height="5" rx="2.5" />
                  <rect className="wsl1" x="0" y="0" width={Math.round((run.step.at / run.step.of) * 100)} height="5" rx="2.5" />
                </svg>
              )}
              <span className="mt el">{stepWords(run.step)}</span>
            </>
          ) : null}
        </span>
      </span>
      {row.chips.length ? (
        <span className="wc">
          {row.chips.map((chip) => (
            <Link key={chip.number} to={chip.href} className="chip tie" title={`Waits on #${chip.number} ${chip.title}`} aria-label={`Waits on #${chip.number} ${chip.title}`}>
              <Icon name="tie" />#{chip.number}
            </Link>
          ))}
        </span>
      ) : null}
      <span className="we wre">
        <span className="wrt">
          {row.pull ? (
            <a className="wpr" href={row.pull.githubHref} target="_blank" rel="noopener noreferrer" aria-label={`Pull request #${row.pull.number} on GitHub (new tab)`}>
              PR {row.pull.number}
              <Icon name="out" className="mno" />
            </a>
          ) : null}
          {checks ? (
            <span className={`wck${checks.failed ? " bad" : ""}`} title={`${checks.passed} passed, ${checks.failed} failed, ${checks.running} running`}>
              <svg className="ckr" viewBox="0 0 16 16" aria-hidden="true">
                <circle className="ck0" cx="8" cy="8" r="6" />
                {done ? <circle className="ck1" cx="8" cy="8" r="6" pathLength={100} strokeDasharray={`${Math.round((done / checks.total) * 100)} 100`} transform="rotate(-90 8 8)" /> : null}
              </svg>
              {done}/{checks.total} checks
            </span>
          ) : null}
          {row.chip ? <PressChip chip={row.chip} /> : null}
          <GoNote row={row} busy={busy} onHold={presses.onHold} />
          <RowButton row={row} open={open} busy={busy} {...presses} />
        </span>
        {run.continuesAt ? <span className="wco">Continues at {resetWords(run.continuesAt, now)}</span> : null}
        {run.where ? <span className="mt">{run.where}</span> : null}
      </span>
      <Menu label={`More for ${subject(row)}`} items={menu} />
      {said?.key === row.key ? (
        <p className={`wsd note${said.bad ? " bad" : ""}`} role={said.bad ? "alert" : "status"}>
          {said.words}
        </p>
      ) : null}
    </div>
  );
}

/** One piece of work: its symbol, title, track, what else it waits on, its one button, and its ⋮ menu. */
function Row({ row, tied, marked, open, busy, said, drag, presses, menu }: RowProps) {
  if (row.run) return <RunRow row={row} run={row.run} tied={tied} marked={marked} open={open} busy={busy} said={said} presses={presses} menu={menu} />;
  return (
    <div
      className={`r wr${tied ? " tied" : ""}${marked ? " hit" : ""}${drag?.className ?? ""}`}
      id={row.key}
      data-row={row.row ?? undefined}
      draggable={drag?.draggable ?? false}
      {...(drag?.handlers ?? {})}
    >
      <span className="wgp">
        {drag?.draggable ? (
          <button type="button" className="grip" aria-label={`Reorder ${subject(row)}: drag, or press the up or down arrow`} title="Drag to reorder" onKeyDown={drag.onStep}>
            <Icon name="grip" />
          </button>
        ) : null}
        {row.place !== null ? (
          <span className="wpl mono" aria-label={`Place ${row.place}`}>
            {row.place}
          </span>
        ) : null}
      </span>
      {row.mark ? (
        // A row that is no piece of work (#7600): its state as a symbol and word, and no track.
        <span className="wi">
          <StatusMark symbol={row.mark.symbol} word={row.mark.word} />
        </span>
      ) : (
        <WorkIcon symbol={row.symbol} word={row.word} />
      )}
      <span className="wm">
        <span className="tt el">
          {row.number !== null ? <span className="mono mu">#{row.number} </span> : null}
          {row.href ? <Link to={row.href}>{row.title}</Link> : row.title}
        </span>
        <span className="mt el" title={row.detail}>
          {row.detail}
        </span>
        {row.said ? (
          <span className="mt el" title={"words" in row.said ? row.said.words : row.said.href}>
            {"words" in row.said ? (
              <>Said: “{row.said.words}”</>
            ) : (
              <>
                Said in{" "}
                <a href={row.said.href} target="_blank" rel="noreferrer">
                  their message
                </a>
              </>
            )}
          </span>
        ) : null}
      </span>
      {row.track.length ? (
        <span className="wt">
          <Track stops={row.track} words={row.trackWords} />
        </span>
      ) : null}
      {row.chips.length ? (
        <span className="wc">
          {row.chips.map((chip) => (
            <Link key={chip.number} to={chip.href} className="chip tie" title={`Waits on #${chip.number} ${chip.title}`} aria-label={`Waits on #${chip.number} ${chip.title}`}>
              <Icon name="tie" />#{chip.number}
            </Link>
          ))}
        </span>
      ) : null}
      <span className="we">
        {row.chip ? <PressChip chip={row.chip} /> : null}
        <GoNote row={row} busy={busy} onHold={presses.onHold} />
        <RowButton row={row} open={open} busy={busy} {...presses} />
      </span>
      {menu.length ? <Menu label={`More for ${subject(row)}`} items={menu} /> : <span className="rmenu" />}
      {said?.key === row.key ? (
        <p className={`wsd note${said.bad ? " bad" : ""}`} role={said.bad ? "alert" : "status"}>
          {said.words}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Work (#7420): Queue and Pull requests in one. Each row is one piece of work, an issue with its plan, its start and
 * its pull request together, with a track from plan to merged and, only when it needs the reader, its one button:
 * Review opens the plan's card inside the row (Answer an agent's question, the same way: #7600), Build gives a yes again,
 * Fix starts a fix at once, Granted marks a missing thing put right, Restart gives a stuck claim back with a fresh plan,
 * Give back gives it back to the board, Open leads where its label says, and Merge opens the
 * pull request on GitHub in a new tab. Sections (#7646): Running, Up next (numbered, and the owner reorders it by
 * dragging a row or with the arrow keys on its grip), Needs you (fixes and merges first, reviews last; everything stuck
 * is here, marked red on its row), and Done today, folded. A row that waits on another hangs under
 * it; what else it waits on is a small chip. A running row shows its agent at work (`RunRow`). No press moves
 * the reader to another page but Open, which says where it leads: each says what came of it on its row. Every word comes from the server.
 */
export function WorkPage() {
  const client = useQueryClient();
  const navigate = useNavigate();
  const { hash } = useLocation();
  const { data, isError } = useQuery(queryOf<WorkData>(WORK_READ));
  const [said, setSaid] = useState<Said>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ bad: boolean; words: string } | null>(null);
  // One press at a time across the page, so no answer clears what another press said.
  const [pressing, setPressing] = useState<string | null>(null);
  const [reviewing, setReviewing] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<{ key: string; words: string } | null>(null);
  const [dragging, setDragging] = useState<number | null>(null);
  const [over, setOver] = useState<{ row: number; below: boolean } | null>(null);
  // The row whose grip takes the keyboard back once Up next is drawn in its new order.
  const [held, setHeld] = useState<number | null>(null);
  const reread = () => Promise.all([client.invalidateQueries({ queryKey: WORK_READ.key }), client.invalidateQueries({ queryKey: SHELL_READ.key }), client.invalidateQueries({ queryKey: ACCESS_READ.key })]);
  const card = useCardAnswer({
    reread,
    // An answered card says where its build went on its row, never by moving the page. An agent's question leaves Needs you
    // once answered (#7600), so what came of it is said over the page instead.
    stay: (answered, words) => {
      const plan = reviewing === `issue-${answered.issue}`;
      setReviewing(null);
      if (words) {
        if (plan) setSaid({ key: `issue-${answered.issue}`, bad: false, words });
        else setNotice({ bad: false, words });
      }
    },
    stillShown: (id) => {
      const now = client.getQueryData<WorkData>(WORK_READ.key);
      return !now || now.sections.some((section) => section.rows.some((row) => (row.button?.kind === "review" || row.button?.kind === "answer") && row.button.card.id === id));
    },
  });
  const busy = pressing !== null || card.pressing !== null;
  const ready = data !== undefined;
  const target = hash.slice(1);

  useEffect(() => {
    document.title = "Work · Frapp Console";
  }, []);
  // A link to one row (`/work#row-12` where a start landed, `/work#issue-7420` where a plan is reviewed, `/work#card-12` where
  // an agent's question is answered) or a section lands on it. A question's link opens it, as Answer would.
  const question = /^card-\d+$/.test(target) && Boolean(data?.sections.some((section) => section.rows.some((row) => row.key === target && row.button?.kind === "answer")));
  // Opened once per link landed on, while drawing (React's way to follow a change of what it was given), so Close stays closed.
  const [landed, setLanded] = useState<string | null>(null);
  if (question && landed !== target) {
    setLanded(target);
    setReviewing(target);
  }
  useEffect(() => {
    if (!ready || !target) return;
    const row = /^row-(\d+)$/.exec(target);
    const found = row ? document.querySelector<HTMLElement>(`[data-row="${row[1]}"]`) : document.getElementById(target);
    // jsdom has no layout, so a spec has nothing to scroll.
    if (found && typeof found.scrollIntoView === "function") found.scrollIntoView({ block: "center" });
  }, [target, ready]);
  useEffect(() => {
    if (held !== null) document.querySelector<HTMLElement>(`.wr[data-row="${held}"] .grip`)?.focus();
  }, [held]);

  const line = data?.sections.find((section) => section.key === "up_next")?.rows.filter((row) => row.row !== null) ?? [];
  const isMarked = (row: WorkRow) => target === row.key || (row.row !== null && target === `row-${row.row}`);

  /**
   * A press the server answers with a notice or a problem, said on its row; then the page is read again. A press that takes
   * its row out of Needs you (Granted, Restart, Give back: #7600, #7646) says what came of it over the page, since its row is gone.
   */
  const press = async (row: WorkRow, path: string, fields: Record<string, string>, refused: string, leaves = false) => {
    if (busy) return;
    setPressing(row.key);
    setConfirming(null);
    setSaid(null);
    setProblem(null);
    setNotice(null);
    try {
      const response = await postForm(path, fields);
      const body = (await response.json().catch(() => null)) as { notice?: string; problem?: string; confirm?: boolean } | null;
      if (response.ok && leaves) setNotice(body?.notice ? { bad: false, words: body.notice } : null);
      else if (response.ok) setSaid(body?.notice ? { key: row.key, bad: false, words: body.notice } : null);
      // The row came to wait on an issue after the page was drawn: the server asks the question this page did not.
      else if (body?.confirm && body.problem) setConfirming({ key: row.key, words: body.problem });
      else setSaid({ key: row.key, bad: true, words: `${refused} ${body?.problem ?? `The console answered ${response.status}.`}` });
    } catch {
      setSaid({ key: row.key, bad: true, words: `${refused} The console did not answer.` });
    }
    await reread();
    setPressing(null);
  };
  const build = (row: WorkRow, at: number) => void press(row, `/queue/${at}/build`, {}, "Not built.");
  const hold = (row: WorkRow) => {
    if (row.go) void press(row, `/goes/card/${row.go.card}/hold`, {}, "Not held.");
  };
  /** Start all (#7017): one press answers every counted card with its recommended building option; one notice says what came of each. */
  const startAll = async () => {
    if (busy || !data?.startAll) return;
    const cards = data.startAll.cards;
    setPressing(START_ALL_KEY);
    setSaid(null);
    setProblem(null);
    setNotice(null);
    try {
      const response = await postForm(START_ALL_PATH, { cards: cards.join(",") });
      const body = (await response.json().catch(() => null)) as { notice?: string; problem?: string; bad?: boolean } | null;
      if (response.ok) setNotice({ bad: body?.bad === true, words: body?.notice ?? "" });
      else setNotice({ bad: true, words: `Nothing was started. ${body?.problem ?? `The console answered ${response.status}.`}` });
    } catch {
      setNotice({ bad: true, words: "Nothing was started. The console did not answer." });
    }
    await reread();
    setPressing(null);
  };
  const startNow = (row: WorkRow, again = false) => {
    if (row.row === null) return;
    if (row.menu.confirm !== null && !again) {
      setConfirming({ key: row.key, words: row.menu.confirm });
      return;
    }
    void press(row, `/queue/${row.row}/start-now`, again ? { again: "1" } : {}, "Not started.");
  };
  const grant = (row: WorkRow, gaps: readonly number[]) => void press(row, GRANTED_PATH, { ids: gaps.join(",") }, "Not marked granted.", true);
  const restart = (row: WorkRow, issue: number) => void press(row, stallRestartPath(issue), {}, "Not restarted.", true);
  const giveBack = (row: WorkRow, issue: number) => void press(row, stallReleasePath(issue), {}, "Not given back.", true);
  const release = (row: WorkRow) => {
    if (row.start !== null) void press(row, `/queue/start/${row.start}/release`, {}, "Not released.");
  };
  /** Fix starts at once (#7417): the chip the console answers with takes the button's place on the row. */
  const fix = async (row: WorkRow) => {
    if (busy || row.button?.kind !== "fix") return;
    const { pull, press: asked } = row.button;
    setPressing(row.key);
    setSaid(null);
    try {
      const response = await postForm(`/pulls/${pull}/fix`, { back: `/pulls/${pull}` });
      const body = (await response.json().catch(() => null)) as FixAnswer | null;
      if (response.ok) {
        const chip = body && "press" in body ? body.press : null;
        await client.cancelQueries({ queryKey: WORK_READ.key });
        if (chip) client.setQueryData<WorkData>(WORK_READ.key, (before) => (before ? withChip(before, row.key, chip) : before));
        if (body && "already" in body && body.already) setSaid({ key: row.key, bad: false, words: `A fix of #${pull} was already under way, so no second agent was started.` });
      } else setSaid({ key: row.key, bad: true, words: `${asked.label} was not started. ${body && "problem" in body ? body.problem : `The console answered ${response.status}.`}` });
    } catch {
      setSaid({ key: row.key, bad: true, words: `${asked.label} was not started. The console did not answer.` });
    }
    await reread();
    setPressing(null);
  };

  /** Draws Up next's new order, sends it, and reads the page again. A refusal puts the order back and says why. */
  const send = async (row: WorkRow, path: string, fields: Record<string, string>, drawn: (rows: readonly WorkRow[]) => WorkRow[], refused: string, focus = false) => {
    await client.cancelQueries({ queryKey: WORK_READ.key });
    const before = client.getQueryData<WorkData>(WORK_READ.key);
    setSaid(null);
    setProblem(null);
    if (before) client.setQueryData<WorkData>(WORK_READ.key, withLine(before, drawn));
    if (focus && row.row !== null) setHeld(row.row);
    let refusal: string | null = null;
    try {
      const response = await postForm(path, fields);
      if (!response.ok) refusal = ((await response.json().catch(() => null)) as { problem?: string } | null)?.problem ?? `The console answered ${response.status}.`;
    } catch {
      refusal = "The console did not answer.";
    }
    if (refusal !== null) {
      if (before) client.setQueryData<WorkData>(WORK_READ.key, before);
      setProblem(`${refused} ${refusal}`);
    }
    await reread();
  };
  const move = (row: WorkRow, place: Place, keys = false) => {
    if (row.row === null) return;
    const id = row.row;
    // Already there: nothing is sent.
    if (reordered(line, id, place).every((one, index) => one.key === line[index]?.key)) return;
    const fields: Record<string, string> = place.to === "before" ? { to: "before", before: String(place.before) } : { to: place.to };
    void send(row, `/queue/${id}/move`, fields, (rows) => reordered(rows, id, place), "Not moved.", keys);
  };
  const remove = (row: WorkRow) => {
    if (row.row !== null) void send(row, `/queue/${row.row}/cancel`, {}, (rows) => rows.filter((one) => one.key !== row.key), "Not removed.");
  };
  /** One place up or down from the grip's arrow keys. */
  const step = (event: KeyboardEvent, row: WorkRow) => {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    const index = line.findIndex((one) => one.key === row.key);
    if (event.key === "ArrowUp") {
      const above = line[index - 1];
      if (above?.row != null) move(row, { to: "before", before: above.row }, true);
    } else if (index >= 0 && index < line.length - 1) {
      const next = line[index + 2];
      move(row, next?.row != null ? { to: "before", before: next.row } : { to: "end" }, true);
    }
  };
  /** A drop on a row's upper half goes above it; on its lower half, above the row after it. */
  const drop = (event: DragEvent, target: WorkRow) => {
    event.preventDefault();
    const moved = line.find((one) => one.row === dragging);
    const below = over?.row === target.row && over.below;
    setDragging(null);
    setOver(null);
    if (!moved || moved.key === target.key) return;
    const index = line.findIndex((one) => one.key === target.key);
    const next = below ? line.slice(index + 1).find((one) => one.key !== moved.key) : target;
    move(moved, next?.row != null ? { to: "before", before: next.row } : { to: "end" });
  };
  const dragOf = (row: WorkRow): RowProps["drag"] => {
    if (!row.menu.move || row.row === null) return null;
    const id = row.row;
    return {
      draggable: true,
      className: `${dragging === id ? " lift" : ""}${over?.row === id && dragging !== id ? (over.below ? " under" : " above") : ""}`,
      onStep: (event) => step(event, row),
      handlers: {
        onDragStart: (event) => {
          event.dataTransfer.effectAllowed = "move";
          // Firefox starts no drag without data.
          event.dataTransfer.setData("text/plain", String(id));
          setDragging(id);
        },
        onDragOver: (event) => {
          if (dragging === null) return;
          event.preventDefault();
          const box = event.currentTarget.getBoundingClientRect();
          const below = event.clientY > box.top + box.height / 2;
          if (over?.row !== id || over.below !== below) setOver({ row: id, below });
        },
        onDrop: (event) => drop(event, row),
        onDragEnd: () => {
          setDragging(null);
          setOver(null);
        },
      },
    };
  };
  const menuOf = (row: WorkRow): MenuItem[] => [
    ...(row.menu.startNow ? [{ label: "Start now", onPress: () => startNow(row), disabled: busy }] : []),
    ...(row.menu.release ? [{ label: "Release its slot", onPress: () => release(row), disabled: busy }] : []),
    ...(row.menu.remove ? [{ label: "Remove", onPress: () => remove(row), disabled: busy }] : []),
    ...(row.agentHref ? [{ label: "Open its agent", onPress: () => void navigate(row.agentHref ?? WORK_PATH) }] : []),
    ...(row.pull ? [{ label: `Open #${row.pull.number} on GitHub`, onPress: () => window.open(row.pull?.githubHref, "_blank", "noopener"), leaves: true }] : []),
  ];

  const rowsOf = (section: WorkSectionData) =>
    section.rows.map((row) => (
      <Fragment key={row.key}>
        <Row
          row={row}
          tied={row.parent !== null}
          marked={isMarked(row)}
          open={reviewing === row.key}
          busy={busy}
          said={said}
          drag={section.key === "up_next" ? dragOf(row) : null}
          presses={{ onReview: () => setReviewing((was) => (was === row.key ? null : row.key)), onBuild: build, onFix: (one) => void fix(one), onGrant: grant, onRestart: restart, onGiveBack: giveBack, onHold: hold }}
          menu={menuOf(row)}
        />
        {reviewing === row.key && (row.button?.kind === "review" || row.button?.kind === "answer") ? (
          // The card, inside its row: no overlay and no trip to another page. An answer says where the build went, here.
          <div className="wrv">
            <CardView card={row.button.card} pressing={card.pressing} refused={card.refused?.card === row.button.card.id ? card.refused.words : null} onAnswer={(one, chosen, fields) => void card.answer(one, chosen, fields)} />
          </div>
        ) : null}
        {confirming?.key === row.key ? (
          <div className="r qc" role="group" aria-label={`Start ${subject(row)} now?`}>
            <span className="mt">{confirming.words}</span>
            <Button label={`Start anyway: ${subject(row)}`} onPress={() => startNow(row, true)} disabled={busy}>
              Start anyway
            </Button>
            <Button quiet onPress={() => setConfirming(null)}>
              Cancel
            </Button>
          </div>
        ) : null}
      </Fragment>
    ));

  const slots = data ? Math.max(data.atATime, data.running) : 0;
  return (
    <>
      <PageHeader title="Work">
        {data ? (
          <span className="slots" role="img" aria-label={`${data.running} of ${data.atATime} at a time running`} title={`${data.running} of ${data.atATime} at a time running`}>
            {Array.from({ length: slots }, (_, index) => (
              <span key={index} className={`slot${index < data.running ? " on" : ""}`} />
            ))}
          </span>
        ) : null}
      </PageHeader>
      <div className="col">
        <Failed failed={isError} />
        {problem ?? card.problem ? (
          <p className="note bad" role="alert">
            {problem ?? card.problem}
          </p>
        ) : null}
        {notice ? (
          // Over the sections, not on a row: a press that empties Needs you (Start all, Granted, Restart, Give back) still says what came of it.
          <p className={`note${notice.bad ? " bad" : ""}`} role={notice.bad ? "alert" : "status"}>
            {notice.words}
          </p>
        ) : null}
        {data
          ? data.sections.map((section) =>
              section.folded ? (
                <details key={section.key} className="st wfold" id={section.key} open={section.rows.some(isMarked) || target === section.key}>
                  <summary className="sec">
                    {section.title} <span className="mu">{section.rows.length}</span>
                  </summary>
                  <div className="grp">{section.rows.length ? rowsOf(section) : <div className="r mt">{section.empty}</div>}</div>
                </details>
              ) : (
                <section key={section.key} className="st" id={section.key} aria-label={section.title}>
                  <div className="wsh">
                    <h2 className="sec">
                      {section.title} {section.rows.length ? <span className="mu">{section.rows.length}</span> : null}
                    </h2>
                    {section.key === "needs_you" && data.startAll ? (
                      <>
                        {data.startAll.note ? <span className="mt wsn">{data.startAll.note}</span> : null}
                        <Button label={`${data.startAll.label}: answer each plan with its recommended option${data.startAll.note ? `. ${data.startAll.note}` : ""}`} onPress={() => void startAll()} disabled={busy}>
                          {pressing === START_ALL_KEY ? "Starting…" : data.startAll.label}
                        </Button>
                      </>
                    ) : null}
                  </div>

                  <div className="grp">{section.rows.length ? rowsOf(section) : <div className="r mt">{section.empty}</div>}</div>
                </section>
              ),
            )
          : null}
        {data ? <p className="note">{data.synced}</p> : null}
      </div>
    </>
  );
}
