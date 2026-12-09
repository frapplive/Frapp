import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type DragEvent, type KeyboardEvent } from "react";
import { useSearchParams } from "react-router";

import { postForm } from "../api.js";
import { Button, LinkButton } from "../kit/button.js";
import { Icon } from "../kit/icon.js";
import { Menu } from "../kit/menu.js";
import { PageHeader } from "../kit/page-header.js";
import { Section } from "../kit/section.js";
import { StatusMark } from "../kit/status-mark.js";
import { Link } from "../link.js";
import { queryOf } from "../query.js";
import { QUEUE_READ, type QueueData } from "../routes.js";

type Tile = QueueData["running"][number];
type Waiting = QueueData["line"][number];
/** Where a row is moved to, as `POST /queue/:id/move` reads it. */
type Place = { to: "top" } | { to: "end" } | { to: "before"; before: number };

/** "#7179 Console rebuild 5", or what it is when it names no issue. */
const subject = (one: { issue: number | null; title: string | null; kind: string }) => (one.issue === null ? one.kind : `#${one.issue}${one.title ? ` ${one.title}` : ""}`);
/** A row's one line of state: its kind, account, what it waits on, and who asked. */
const stateLine = (row: Waiting) => `${row.kind} · ${row.account} · ${row.words} · Asked by ${row.by}`;

/** The line with one row taken out and put back at `place`: what the server will answer, drawn before it does. */
export function reordered(line: readonly Waiting[], id: number, place: Place): Waiting[] {
  const moved = line.find((row) => row.id === id);
  if (!moved) return [...line];
  const rest = line.filter((row) => row.id !== id);
  const at = place.to === "top" ? 0 : place.to === "end" ? rest.length : rest.findIndex((row) => row.id === place.before);
  if (at < 0) return [...line];
  return [...rest.slice(0, at), moved, ...rest.slice(at)];
}

/**
 * One slot that holds a start. It opens its agent's page once a session is tied to it; until then it is not a link, so no
 * press goes nowhere. A stuck tile says why in one line, and offers Release when the server says this reader may (#7353).
 */
function RunningTile({ tile, marked, onRelease, busy }: { tile: Tile; marked: boolean; onRelease: (tile: Tile) => void; busy: boolean }) {
  const inner = (
    <>
      <StatusMark symbol={tile.symbol} word={tile.words} />
      <span className="bx">
        <span className="tt el">{subject(tile)}</span>
        <span className="mt el">
          {tile.kind} · {tile.account}
        </span>
        {/* The state on its own line, so a narrow tile never cuts it off (#7353). */}
        <span className="mt el">{tile.words}</span>
        {tile.reason ? <span className="mt">{tile.reason}</span> : null}
      </span>
    </>
  );
  return (
    <div className={`tile${marked ? " hit" : ""}`} data-row={tile.row ?? undefined}>
      {tile.agentHref === null ? (
        <div className="tin">{inner}</div>
      ) : (
        <Link to={tile.agentHref} className="tin" title="Open its agent">
          {inner}
        </Link>
      )}
      {tile.actions.includes("release") ? (
        <Button quiet label={`Release the slot of ${tile.kind} on ${subject(tile)}`} onPress={() => onRelease(tile)} disabled={busy}>
          Release
        </Button>
      ) : null}
    </div>
  );
}

/**
 * Queue (#7018, #7179): the slots that run agents now, one tile each, and
 * the line waiting for one. Each row is its title over one line of state
 * (#7353). The owner reorders the line by dragging a row, or with the arrow
 * keys on its grip. What else can be done to a row is in its ⋮ menu: the
 * owner's Start now, and Remove for its asker or the owner. A build waiting
 * for its plan's yes keeps the one visible button, Build it, beside See plan.
 * A reorder or a removal is drawn at once and sent; a refused one puts the
 * line back and says why. It reads `/queue.json` and listens for the changes
 * that move the line, so it never needs a reload.
 */
export function QueuePage() {
  const client = useQueryClient();
  const [search] = useSearchParams();
  const { data, isError } = useQuery(queryOf<QueueData>(QUEUE_READ));
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // The start a Release is on its way for: its button is off until the console answers, so a second press sends nothing.
  const [releasing, setReleasing] = useState<number | null>(null);
  // The row a Start now or a Build it is on its way for: a second press sends nothing until the console answers.
  const [pressing, setPressing] = useState<number | null>(null);
  // The row whose Start now waits for "Start anyway", and the question: it waits on an issue that has not closed.
  const [confirming, setConfirming] = useState<{ id: number; words: string } | null>(null);
  const [dragging, setDragging] = useState<number | null>(null);
  const [over, setOver] = useState<{ id: number; below: boolean } | null>(null);
  // The row whose grip takes the keyboard back once the line is drawn in its new order.
  const [held, setHeld] = useState<{ id: number } | null>(null);
  // Where "Start plan" lands (src/http/start-http.ts): the row or tile its start became.
  const landed = /^\d+$/.test(search.get("row") ?? "") ? Number(search.get("row")) : null;
  const ready = data !== undefined;

  useEffect(() => {
    document.title = "Queue · Frapp Console";
  }, []);
  useEffect(() => {
    if (landed === null || !ready) return;
    const found = document.querySelector<HTMLElement>(`[data-row="${landed}"]`);
    // jsdom has no layout, so a spec has nothing to scroll.
    if (found && typeof found.scrollIntoView === "function") found.scrollIntoView({ block: "center" });
  }, [landed, ready]);

  // Moving a row moves its element, which drops the keyboard's focus in a browser. The grip of the row that moved
  // takes the focus back, so the next arrow press still moves it.
  useEffect(() => {
    if (held) document.querySelector<HTMLElement>(`.qr[data-row="${held.id}"] .grip`)?.focus();
  }, [held]);

  // One press at a time across the page (Release, Start now, Build it), so no answer clears what another press said.
  const busy = releasing !== null || pressing !== null;
  const line = data?.line ?? [];
  const running = data?.running ?? [];
  // A paused tile frees its slot (#7467), so only the tiles that hold one take from the free ones.
  const free = Math.max(0, (data?.atATime ?? 0) - running.filter((one) => one.holdsSlot).length);

  /** Draws the change, sends it, and reads the line again. A refusal puts the line back as it was. */
  const send = async (path: string, fields: Record<string, string>, drawn: (line: readonly Waiting[]) => Waiting[], refused: string, focus: number | null = null) => {
    // A read already on its way would land after the change is drawn and put the old line back.
    await client.cancelQueries({ queryKey: QUEUE_READ.key });
    const before = client.getQueryData<QueueData>(QUEUE_READ.key);
    setProblem(null);
    setNotice(null);
    if (before) client.setQueryData<QueueData>(QUEUE_READ.key, { ...before, line: drawn(before.line) });
    if (focus !== null) setHeld({ id: focus });
    let said: string | null = null;
    try {
      const response = await postForm(path, fields);
      if (!response.ok) said = ((await response.json().catch(() => null)) as { problem?: string } | null)?.problem ?? `The console answered ${response.status}.`;
    } catch {
      said = "The console did not answer.";
    }
    if (said !== null) {
      if (before) client.setQueryData<QueueData>(QUEUE_READ.key, before);
      setProblem(`${refused} ${said}`);
    }
    await client.invalidateQueries({ queryKey: QUEUE_READ.key });
  };
  const move = (row: Waiting, place: Place, keys = false) => {
    // Already there: nothing is sent.
    if (reordered(line, row.id, place).every((one, index) => one.id === line[index]?.id)) return;
    void send(`/queue/${row.id}/move`, place.to === "before" ? { to: "before", before: String(place.before) } : { to: place.to }, (now) => reordered(now, row.id, place), "Not moved.", keys ? row.id : null);
  };
  /** Frees a stuck tile's slot; the server says what it kept, or why it did not. */
  const release = async (tile: Tile) => {
    if (busy) return;
    setReleasing(tile.start);
    setProblem(null);
    setNotice(null);
    try {
      const response = await postForm(`/queue/start/${tile.start}/release`, {});
      const body = (await response.json().catch(() => null)) as { notice?: string; problem?: string } | null;
      if (response.ok) setNotice(body?.notice ?? null);
      else setProblem(`Not released. ${body?.problem ?? `The console answered ${response.status}.`}`);
    } catch {
      setProblem("Not released. The console did not answer.");
    }
    await client.invalidateQueries({ queryKey: QUEUE_READ.key });
    setReleasing(null);
  };
  /** A press the server answers with a notice (Start now, Build it): said here, then the line is read again. */
  const press = async (row: Waiting, path: string, fields: Record<string, string>, refused: string) => {
    if (busy) return;
    setPressing(row.id);
    setConfirming(null);
    setProblem(null);
    setNotice(null);
    try {
      const response = await postForm(path, fields);
      const body = (await response.json().catch(() => null)) as { notice?: string; problem?: string; confirm?: boolean } | null;
      if (response.ok) setNotice(body?.notice ?? null);
      // The row came to wait on an issue after the page was drawn: the server asks the question this page did not.
      else if (body?.confirm && body.problem) setConfirming({ id: row.id, words: body.problem });
      else setProblem(`${refused} ${body?.problem ?? `The console answered ${response.status}.`}`);
    } catch {
      setProblem(`${refused} The console did not answer.`);
    }
    await client.invalidateQueries({ queryKey: QUEUE_READ.key });
    setPressing(null);
  };
  /** Start now: a row that waits on an issue asks first, under the row; any other starts at once, or goes first in line. */
  const startNow = (row: Waiting, again = false) => {
    if (row.confirm !== null && !again) {
      setConfirming({ id: row.id, words: row.confirm });
      return;
    }
    void press(row, `/queue/${row.id}/start-now`, again ? { again: "1" } : {}, "Not started.");
  };
  const build = (row: Waiting) => void press(row, `/queue/${row.id}/build`, {}, "Not built.");
  const remove = (row: Waiting) => void send(`/queue/${row.id}/cancel`, {}, (now) => now.filter((one) => one.id !== row.id), "Not removed.");

  /** One place up or down from the grip's arrow keys. */
  const step = (event: KeyboardEvent, row: Waiting, index: number) => {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    if (event.key === "ArrowUp") {
      const above = line[index - 1];
      if (above) move(row, { to: "before", before: above.id }, true);
    } else if (index < line.length - 1) {
      const next = line[index + 2];
      move(row, next ? { to: "before", before: next.id } : { to: "end" }, true);
    }
  };
  /** A drop on a row's upper half goes above it; on its lower half, above the row after it. */
  const drop = (event: DragEvent, target: Waiting, index: number) => {
    event.preventDefault();
    const moved = line.find((row) => row.id === dragging);
    const below = over?.id === target.id && over.below;
    setDragging(null);
    setOver(null);
    if (!moved || moved.id === target.id) return;
    const next = below ? line.slice(index + 1).find((row) => row.id !== moved.id) : target;
    move(moved, next ? { to: "before", before: next.id } : { to: "end" });
  };

  return (
    <>
      <PageHeader title="Queue">
        <LinkButton to="/settings#queue" quiet>
          Settings: At a time
        </LinkButton>
      </PageHeader>
      <div className="col">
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
        {data ? (
          <section className="st" aria-label="Running">
            <h2 className="sec">Running</h2>
            <div className="tiles">
              {running.map((tile) => (
                <RunningTile key={tile.start} tile={tile} marked={landed !== null && tile.row === landed} onRelease={(one) => void release(one)} busy={busy} />
              ))}
              {Array.from({ length: free }, (_, index) => (
                <div key={`free-${index}`} className="tile free">
                  <span className="tin mu">Free slot</span>
                </div>
              ))}
            </div>
          </section>
        ) : null}
        <Section title="Waiting">
          {line.flatMap((row, index) => [
            <div
              key={row.id}
              className={`r qr${dragging === row.id ? " lift" : ""}${over?.id === row.id && dragging !== row.id ? (over.below ? " under" : " above") : ""}${landed === row.id ? " hit" : ""}`}
              data-row={row.id}
              draggable={row.mayMove}
              onDragStart={(event) => {
                if (!row.mayMove) return;
                event.dataTransfer.effectAllowed = "move";
                // Firefox starts no drag without data.
                event.dataTransfer.setData("text/plain", String(row.id));
                setDragging(row.id);
              }}
              onDragOver={(event) => {
                if (dragging === null) return;
                event.preventDefault();
                const box = event.currentTarget.getBoundingClientRect();
                const below = event.clientY > box.top + box.height / 2;
                if (over?.id !== row.id || over.below !== below) setOver({ id: row.id, below });
              }}
              onDrop={(event) => drop(event, row, index)}
              onDragEnd={() => {
                setDragging(null);
                setOver(null);
              }}
            >
              {row.mayMove ? (
                <button type="button" className="grip" aria-label={`Reorder ${row.kind} on ${subject(row)}: drag, or press the up or down arrow`} title="Drag to reorder" onKeyDown={(event) => step(event, row, index)}>
                  <Icon name="grip" />
                </button>
              ) : null}
              <StatusMark symbol={row.symbol} word={row.words} />
              <span className="bx">
                <span className="tt el">{row.href === null ? subject(row) : <Link to={row.href}>{subject(row)}</Link>}</span>
                {/* One grey line of state; cut short on a narrow screen, and whole in its tooltip. */}
                <span className="mt el" title={stateLine(row)}>
                  {stateLine(row)}
                </span>
              </span>
              {row.mayBuild ? (
                <span className="qb">
                  <Button label={`Build it: ${subject(row)}`} onPress={() => build(row)} disabled={busy}>
                    Build it
                  </Button>
                  {row.href ? (
                    <LinkButton to={row.href} quiet>
                      See plan
                    </LinkButton>
                  ) : null}
                </span>
              ) : null}
              <Menu
                label={`More for ${subject(row)}`}
                items={[
                  ...(row.mayStartNow ? [{ label: "Start now", onPress: () => startNow(row), disabled: busy }] : []),
                  ...(row.mayRemove ? [{ label: "Remove", onPress: () => remove(row) }] : []),
                ]}
              />
            </div>,
            confirming?.id === row.id ? (
              <div key={`confirm-${row.id}`} className="r qc" role="group" aria-label={`Start ${subject(row)} now?`}>
                <span className="mt">{confirming.words}</span>
                <Button label={`Start anyway: ${subject(row)}`} onPress={() => startNow(row, true)} disabled={busy}>
                  Start anyway
                </Button>
                <Button quiet onPress={() => setConfirming(null)}>
                  Cancel
                </Button>
              </div>
            ) : null,
          ])}
        </Section>
      </div>
    </>
  );
}
