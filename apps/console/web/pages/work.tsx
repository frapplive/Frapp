import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Fragment, useEffect, useRef, useState, type DragEvent, type KeyboardEvent } from "react";
import { useLocation, useNavigate } from "react-router";

import { postForm } from "../api.js";
import { Button, LinkButton } from "../kit/button.js";
import { CardView, useCardAnswer } from "../kit/card.js";
import { Dialog, DialogBody, DialogFoot } from "../kit/dialog.js";
import { Failed } from "../kit/failed.js";
import { Icon } from "../kit/icon.js";
import { Menu, type MenuItem } from "../kit/menu.js";
import { resetWords, useMinute } from "../kit/meter.js";
import { PageHeader } from "../kit/page-header.js";
import { PressChip } from "../kit/press-chip.js";
import { readAnswer, confirmed, usePress, type Outcome } from "../kit/press.js";
import { StatusMark } from "../kit/status-mark.js";
import { Track, WorkIcon } from "../kit/track.js";
import { Link } from "../link.js";
import { queryOf } from "../query.js";
import { ACCESS_READ, ACCOUNTS_READ, GRANTED_PATH, SHELL_READ, stallReleasePath, stallRestartPath, START_ALL_PATH, stitchIssuePath, stitchReviewPath, WORK_PATH, WORK_READ, type AccountsData, type FixAnswer, type WorkData, type WorkRow, type WorkRun, type WorkSectionData } from "../routes.js";

/** The key Start all's press is held under, apart from any row's. */
const START_ALL_KEY = "start-all";

/** Where a row is moved to, as `POST /queue/:id/move` reads it. */
type Place = { to: "top" } | { to: "end" } | { to: "before"; before: number };
/** What a press on one row said, under that row: what came of it, or why nothing was done. */
type Said = { key: string; bad: boolean; words: string } | null;

/** The account a paused build goes to (#7732): any with room, or one by its name and its person. */
type MoveChoice = { account: string; person: string } | null;

/**
 * "Move to another account" (#7732): which account a build paused at its account's limit goes to. Any with room comes
 * first and is picked; the others are the accounts that can be started, but the one it is paused in, each with its state.
 */
export function MoveDialog({ row, from, onMove, onClose }: { row: WorkRow; from: NonNullable<WorkRow["menu"]["moveAccount"]>; onMove: (to: MoveChoice) => void; onClose: () => void }) {
  const { data } = useQuery(queryOf<AccountsData>(ACCOUNTS_READ));
  const [picked, setPicked] = useState("");
  // The one it is paused in is left out by its name and its person: another person's account of the same name is another account.
  const others = (data?.accounts ?? []).filter((one) => one.ready && !(one.label === from.account && (from.person === null || one.person === from.person)));
  const chosen = others.find((one) => `${one.person}/${one.label}` === picked);
  return (
    <Dialog title={`Move ${subject(row)} to another account`} onClose={onClose}>
      <DialogBody>
        <p>
          {`It is paused at ${from.account}'s usage limit.`} Its plan is built in another account now, with the yes it already has; its paused session is told to stop on its next call.
        </p>
        <label>
          Account{" "}
          <select value={picked} onChange={(event) => setPicked(event.target.value)} aria-label="Account to move it to">
            <option value="">Any with room</option>
            {others.map((one) => (
              <option key={`${one.person}/${one.label}`} value={`${one.person}/${one.label}`}>
                {`${one.label} (${one.person}) · ${one.word}`}
              </option>
            ))}
          </select>
        </label>
      </DialogBody>
      <DialogFoot>
        <Button quiet onPress={onClose}>
          Cancel
        </Button>
        <Button onPress={() => onMove(chosen ? { account: chosen.label, person: chosen.person } : null)}>Move</Button>
      </DialogFoot>
    </Dialog>
  );
}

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

/** The data without one row: a press that takes it out of its section (Granted, Restart) is drawn before the server answers. */
export function withoutRow(data: WorkData, key: string): WorkData {
  return { ...data, sections: data.sections.map((section) => ({ ...section, rows: section.rows.filter((one) => one.key !== key) })) };
}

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
  /** Review, or Turn into issue, on a Stitch pull request's row (#7758). */
  onStitch: (row: WorkRow, pull: number, kind: "review" | "issue") => void;
}

/** The one button a row has, only when it needs the reader. */
function RowButton({ row, open, pending, onReview, onBuild, onFix, onGrant, onRestart, onGiveBack, onStitch }: { row: WorkRow; open: boolean; pending: (key: string) => boolean } & Presses) {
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
      <Button label={`Granted: ${row.title}`} onPress={() => onGrant(row, button.gaps)} pending={pending(`grant-${row.key}`)}>
        Granted
      </Button>
    );
  if (button.kind === "restart")
    return (
      <Button label={`Restart #${button.issue}: give its claim back and line up a fresh plan`} onPress={() => onRestart(row, button.issue)} pending={pending(`restart-${button.issue}`)}>
        Restart
      </Button>
    );
  if (button.kind === "give_back")
    return (
      <Button label={`Give back #${button.issue}: release its claim to the board`} onPress={() => onGiveBack(row, button.issue)} pending={pending(`give-back-${button.issue}`)}>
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
      <Button label={`Build: ${subject(row)}`} onPress={() => onBuild(row, button.row)} pending={pending(`build-${button.row}`)}>
        Build
      </Button>
    );
  if (button.kind === "fix")
    return (
      <Button label={`${button.press.label}: ${subject(row)}`} onPress={() => onFix(row)} pending={pending(`fix-${button.pull}`)}>
        Fix
      </Button>
    );
  if (button.kind === "stitch_review")
    return (
      <Button label={`${button.again ? "Review again" : "Review"}: ${subject(row)}`} onPress={() => onStitch(row, button.pull, "review")} pending={pending(`stitch-review-${button.pull}`)}>
        {button.again ? "Review again" : "Review"}
      </Button>
    );
  if (button.kind === "stitch_issue")
    return (
      <Button label={`Turn into issue: ${subject(row)}`} onPress={() => onStitch(row, button.pull, "issue")} pending={pending(`stitch-issue-${button.pull}`)}>
        Turn into issue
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
function GoNote({ row, pending, onHold }: { row: WorkRow; pending: (key: string) => boolean; onHold: (row: WorkRow) => void }) {
  if (!row.go) return null;
  return (
    <>
      <span className="chip wgo" title={row.go.words}>
        {row.go.words}
      </span>
      {row.go.hold ? (
        <Button quiet label={`Hold: ${subject(row)}`} onPress={() => onHold(row)} pending={pending(`hold-${row.go.card}`)}>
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
  pending: (key: string) => boolean;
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
function RunRow({ row, run, tied, marked, open, pending, said, presses, menu }: Omit<RowProps, "drag"> & { run: WorkRun }) {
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
          <GoNote row={row} pending={pending} onHold={presses.onHold} />
          <RowButton row={row} open={open} pending={pending} {...presses} />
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
function Row({ row, tied, marked, open, pending, said, drag, presses, menu }: RowProps) {
  if (row.run) return <RunRow row={row} run={row.run} tied={tied} marked={marked} open={open} pending={pending} said={said} presses={presses} menu={menu} />;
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
      {row.lane ? (
        <span className="chip" title={row.lane.title} aria-label={`${row.lane.word} lane: ${row.lane.title}`}>
          {row.lane.word}
        </span>
      ) : null}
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
        <GoNote row={row} pending={pending} onHold={presses.onHold} />
        <RowButton row={row} open={open} pending={pending} {...presses} />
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
 * pull request on GitHub in a new tab. Sections (#7778, `WORK_SECTIONS`): Needs you (fixes and merges first, reviews
 * last; everything stuck is here, marked red on its row), Running, Up next (numbered, and the owner reorders it by
 * dragging a row or with the arrow keys on its grip), Stitch, and Done today, folded. A row that waits on another hangs under
 * it; what else it waits on is a small chip. A running row shows its agent at work (`RunRow`). No press moves
 * the reader to another page but Open, which says where it leads: each says what came of it on its row. Every word comes from the server.
 */
export function WorkPage() {
  const client = useQueryClient();
  const navigate = useNavigate();
  const { hash } = useLocation();
  // What presses on their way look like once done, drawn over every read until each ends (#7647): a re-read another press
  // asks for keeps them, and a refusal takes away its own drawing alone, so nothing else drawn meanwhile moves back.
  const [drawings, setDrawings] = useState<ReadonlyMap<string, (data: WorkData) => WorkData>>(new Map());
  const { data, isError } = useQuery({ ...queryOf<WorkData>(WORK_READ), select: (read: WorkData) => [...drawings.values()].reduce((drawn, one) => one(drawn), read) });
  const draw = (key: string, drawing: (data: WorkData) => WorkData) => setDrawings((was) => new Map(was).set(key, drawing));
  const undraw = (key: string) =>
    setDrawings((was) => {
      if (!was.has(key)) return was;
      const left = new Map(was);
      left.delete(key);
      return left;
    });
  // Each move of Up next is its own press, so three quick arrow presses send three moves.
  const moves = useRef(0);
  const [said, setSaid] = useState<Said>(null);
  // Every press runs on its own (kit/press.tsx, #7647): its own button waits, the rest of the page stays live, and its toast says how it ended.
  const presses = usePress();
  const [reviewing, setReviewing] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<{ key: string; words: string } | null>(null);
  /** The row whose "Move to another account" dialog is open (#7732). */
  const [movingKey, setMovingKey] = useState<string | null>(null);
  const [dragging, setDragging] = useState<number | null>(null);
  const [over, setOver] = useState<{ row: number; below: boolean } | null>(null);
  // The row whose grip takes the keyboard back once Up next is drawn in its new order.
  const [held, setHeld] = useState<number | null>(null);
  const reread = () => Promise.all([client.invalidateQueries({ queryKey: WORK_READ.key }), client.invalidateQueries({ queryKey: SHELL_READ.key }), client.invalidateQueries({ queryKey: ACCESS_READ.key })]);
  /** The row a card is drawn in: a plan's row (`issue-N`) or an agent's question's (`card-N`). */
  const rowOfCard = (id: number) => client.getQueryData<WorkData>(WORK_READ.key)?.sections.flatMap((section) => section.rows).find((row) => (row.button?.kind === "review" || row.button?.kind === "answer") && row.button.card.id === id)?.key ?? null;
  const answering = useRef(new Map<number, string>());
  const card = useCardAnswer({
    reread,
    // An answer closes its card at once (#7647). What came of a plan's answer is said on its row; an agent's question
    // leaves Needs you once answered (#7600), so its toast says it. A refusal opens the card again, saying why.
    stay: {
      sent: (answered) => {
        const key = rowOfCard(answered.id);
        if (key === null) return;
        answering.current.set(answered.id, key);
        setReviewing((was) => (was === key ? null : was));
      },
      done: (answered, words) => {
        const key = answering.current.get(answered.id);
        answering.current.delete(answered.id);
        if (words && key?.startsWith("issue-")) setSaid({ key, bad: false, words });
      },
      failed: (answered) => {
        const key = answering.current.get(answered.id);
        answering.current.delete(answered.id);
        // It opens again unless the reader has opened another card meanwhile; its refusal waits on it either way.
        if (key) setReviewing((was) => was ?? key);
      },
    },
  });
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

  /** A press's drawing ends: at once when it was refused, or once the read it asked for has the server's own answer. */
  const ended = (key: string, outcome: Outcome) => {
    if (outcome.ok) void reread().finally(() => undraw(key));
    else {
      undraw(key);
      void reread();
    }
    return outcome;
  };

  /**
   * A press the server answers with a notice or a problem (#7647): sent at once as its own press, its toast saying how it
   * ended, and the page read again in the background. `drawn` is what the page looks like once it is done, drawn before
   * the server answers (Build is in line, Granted, Restart and Give back leave Needs you); a refusal takes that drawing away.
   * A notice that belongs to the row is said on it too, unless the press took the row away.
   */
  const pressRow = (row: WorkRow, key: string, label: string, path: string, fields: Record<string, string>, drawn: "chip" | "gone" | null = null) =>
    void presses.run(key, label, async (signal): Promise<Outcome> => {
      setConfirming((was) => (was?.key === row.key ? null : was));
      setSaid((was) => (was?.key === row.key ? null : was));
      if (drawn === "chip") draw(key, (now) => withChip(now, row.key, { words: "In line", symbol: "wt", href: null, open: true }));
      if (drawn === "gone") draw(key, (now) => withoutRow(now, row.key));
      let outcome: Outcome;
      try {
        const { body, outcome: read } = await readAnswer<{ notice?: string; problem?: string; confirm?: boolean }>(await postForm(path, fields, signal));
        outcome = read;
        if (outcome.ok && outcome.words && drawn !== "gone") setSaid({ key: row.key, bad: false, words: outcome.words });
        // The row came to wait on an issue after the page was drawn: the server asks the question this page did not,
        // answered on the row with Start anyway. Sending the same press again would only ask again.
        if (!outcome.ok && body?.confirm && body.problem) {
          setConfirming({ key: row.key, words: body.problem });
          outcome = { ok: false, words: body.problem, retry: false };
        }
      } catch {
        outcome = await confirmed(signal);
      }
      return ended(key, outcome);
    });
  const hold = (row: WorkRow) => {
    if (row.go) pressRow(row, `hold-${row.go.card}`, `Hold ${subject(row)}`, `/goes/card/${row.go.card}/hold`, {});
  };
  /**
   * Start all (#7017): one press answers every counted card with its recommended building option; its toast says what
   * came of each. Some not started is said as not done, with no Retry: the ones that started are answered already.
   */
  const startAll = () => {
    if (!data?.startAll) return;
    const cards = data.startAll.cards;
    void presses.run(START_ALL_KEY, data.startAll.label, async (signal): Promise<Outcome> => {
      let outcome: Outcome;
      try {
        const { body, outcome: read } = await readAnswer<{ notice?: string; problem?: string; bad?: boolean }>(await postForm(START_ALL_PATH, { cards: cards.join(",") }, signal));
        outcome = read.ok && body?.bad ? { ok: false, words: body.notice ?? "", retry: false } : read;
      } catch {
        outcome = await confirmed(signal);
      }
      void reread();
      return outcome;
    });
  };
  const build = (row: WorkRow, at: number) => pressRow(row, `build-${at}`, `Build ${subject(row)}`, `/queue/${at}/build`, {}, "chip");
  const startNow = (row: WorkRow, again = false) => {
    if (row.row === null) return;
    if (row.menu.confirm !== null && !again) {
      setConfirming({ key: row.key, words: row.menu.confirm });
      return;
    }
    pressRow(row, `start-${row.row}`, `Start now ${subject(row)}`, `/queue/${row.row}/start-now`, again ? { again: "1" } : {});
  };
  const grant = (row: WorkRow, gaps: readonly number[]) => pressRow(row, `grant-${row.key}`, `Granted: ${row.title}`, GRANTED_PATH, { ids: gaps.join(",") }, "gone");
  const restart = (row: WorkRow, issue: number) => pressRow(row, `restart-${issue}`, `Restart #${issue}`, stallRestartPath(issue), {}, "gone");
  /** Review starts a review session on a Stitch pull request; Turn into issue files it for the team's own agents (#7758). Each says what came of it on its row. */
  const stitch = (row: WorkRow, pull: number, kind: "review" | "issue") =>
    pressRow(row, `stitch-${kind}-${pull}`, `${kind === "review" ? "Review" : "Turn into issue"}: #${pull}`, kind === "review" ? stitchReviewPath(pull) : stitchIssuePath(pull), {});
  const giveBack = (row: WorkRow, issue: number) => pressRow(row, `give-back-${issue}`, `Give back #${issue}`, stallReleasePath(issue), {}, "gone");
  const moveAccount = (row: WorkRow, to: MoveChoice) => {
    setMovingKey(null);
    if (row.start !== null) pressRow(row, `move-account-${row.start}`, `Move ${subject(row)} to another account`, `/queue/start/${row.start}/move`, to ? { account: to.account, person: to.person } : {});
  };
  const release = (row: WorkRow) => {
    if (row.start !== null) pressRow(row, `release-${row.start}`, `Release the slot of ${subject(row)}`, `/queue/start/${row.start}/release`, {});
  };
  /** Fix starts at once (#7417): the chip the console answers with takes the button's place on the row. */
  const fix = (row: WorkRow) => {
    if (row.button?.kind !== "fix") return;
    const { pull, press: asked } = row.button;
    void presses.run(`fix-${pull}`, `${asked.label}: #${pull}`, async (signal): Promise<Outcome> => {
      setSaid((was) => (was?.key === row.key ? null : was));
      const { body, outcome } = await readAnswer<Exclude<FixAnswer, { problem: string }>>(await postForm(`/pulls/${pull}/fix`, { back: `/pulls/${pull}` }, signal));
      void reread();
      if (!outcome.ok || !body) return outcome;
      await client.cancelQueries({ queryKey: WORK_READ.key });
      if (body.press) client.setQueryData<WorkData>(WORK_READ.key, (before) => (before && body.press ? withChip(before, row.key, body.press) : before));
      const already = body.already ? `A fix of #${pull} was already under way, so no second agent was started.` : null;
      if (already) setSaid({ key: row.key, bad: false, words: already });
      return { ok: true, words: already ?? body.press?.words ?? null };
    });
  };

  /** Draws Up next's new order, sends it, and reads the page again. A refusal takes back its own new order alone, and its toast says why. */
  const send = (row: WorkRow, key: string, label: string, path: string, fields: Record<string, string>, drawn: (rows: readonly WorkRow[]) => WorkRow[], focus = false) =>
    void presses.run(key, label, async (signal): Promise<Outcome> => {
      setSaid((was) => (was?.key === row.key ? null : was));
      draw(key, (now) => withLine(now, drawn));
      if (focus && row.row !== null) setHeld(row.row);
      let outcome: Outcome;
      try {
        outcome = (await readAnswer(await postForm(path, fields, signal))).outcome;
      } catch {
        outcome = await confirmed(signal);
      }
      return ended(key, outcome);
    });
  const move = (row: WorkRow, place: Place, keys = false) => {
    if (row.row === null) return;
    const id = row.row;
    // Already there: nothing is sent.
    if (reordered(line, id, place).every((one, index) => one.key === line[index]?.key)) return;
    const fields: Record<string, string> = place.to === "before" ? { to: "before", before: String(place.before) } : { to: place.to };
    send(row, `move-${id}-${(moves.current += 1)}`, `Move ${subject(row)}`, `/queue/${id}/move`, fields, (rows) => reordered(rows, id, place), keys);
  };
  const remove = (row: WorkRow) => {
    if (row.row !== null) send(row, `remove-${row.row}`, `Remove ${subject(row)}`, `/queue/${row.row}/cancel`, {}, (rows) => rows.filter((one) => one.key !== row.key));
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
    ...(row.menu.startNow ? [{ label: "Start now", onPress: () => startNow(row), disabled: row.row !== null && presses.pending(`start-${row.row}`) }] : []),
    ...(row.menu.moveAccount ? [{ label: "Move to another account…", onPress: () => setMovingKey(row.key), disabled: row.start !== null && presses.pending(`move-account-${row.start}`) }] : []),
    ...(row.menu.release ? [{ label: "Release its slot", onPress: () => release(row), disabled: row.start !== null && presses.pending(`release-${row.start}`) }] : []),
    ...(row.menu.remove ? [{ label: "Remove", onPress: () => remove(row), disabled: row.row !== null && presses.pending(`remove-${row.row}`) }] : []),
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
          pending={presses.pending}
          said={said}
          drag={section.key === "up_next" ? dragOf(row) : null}
          presses={{ onReview: () => setReviewing((was) => (was === row.key ? null : row.key)), onBuild: build, onFix: fix, onGrant: grant, onRestart: restart, onGiveBack: giveBack, onHold: hold, onStitch: stitch }}
          menu={menuOf(row)}
        />
        {reviewing === row.key && (row.button?.kind === "review" || row.button?.kind === "answer") ? (
          // The card, inside its row: no overlay and no trip to another page. An answer says where the build went, here.
          <div className="wrv">
            <CardView card={row.button.card} pending={card.chosen.get(row.button.card.id) ?? null} refused={card.refused.get(row.button.card.id) ?? null} onAnswer={(one, chosen, fields) => void card.answer(one, chosen, fields)} />
          </div>
        ) : null}
        {movingKey === row.key && row.menu.moveAccount ? <MoveDialog row={row} from={row.menu.moveAccount} onMove={(to) => moveAccount(row, to)} onClose={() => setMovingKey(null)} /> : null}
        {confirming?.key === row.key ? (
          <div className="r qc" role="group" aria-label={`Start ${subject(row)} now?`}>
            <span className="mt">{confirming.words}</span>
            <Button label={`Start anyway: ${subject(row)}`} onPress={() => startNow(row, true)} pending={row.row !== null && presses.pending(`start-${row.row}`)}>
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
                        <Button label={`${data.startAll.label}: answer each plan with its recommended option${data.startAll.note ? `. ${data.startAll.note}` : ""}`} onPress={startAll} pending={presses.pending(START_ALL_KEY)}>
                          {data.startAll.label}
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
