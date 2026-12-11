"use client";

/**
 * The landing: the signature moment of a Discord import (#3493).
 *
 * When a completed import is first shown, its Discord categories drop into
 * place one after another, the message count runs up to its final number,
 * the check mark lands beside the state line, and a light passes once across
 * the figures. Once per import per browser, never looping and never in the
 * way: the page is usable from the first frame.
 *
 * At rest, under reduced motion, and on every later visit, the page shows the
 * finished frame (the categories in place, the final count, the check mark),
 * which is what the moment lands on. Its timings are the signature motion
 * class (`@repo/theme/tokens`' `motion`); legacy's `@repo/theme/signature`
 * is behind the fence.
 */

import { CircleCheck } from "lucide-react";
import { useEffect, useRef, useState, type RefObject } from "react";
import { curve, motion, timing } from "@repo/theme/tokens";
import type { ImportRow } from "@repo/hooks/discord-import/import-progress";
import type { CategoryTile } from "@repo/hooks/discord-import/category-progress";
import { Group, Row } from "../../ui/row";
import { SectionHeader } from "../../ui/section-header";
import { cn } from "../../ui/cn";

/**
 * The moment's beats, from the signature class: the count runs for one
 * signature duration, then the mark and the light land over a second, so
 * nothing plays past `totalMs`. A list lands in turn, half a micro beat
 * apart; past `maxStaggered` the rest arrive with the last.
 */
export const ARRIVAL_MOMENT = {
  countMs: motion.signature.duration,
  totalMs: motion.signature.duration * 2,
  staggerMs: motion.micro.duration / 2,
  maxStaggered: 8,
} as const;

const SETTLE = `cubic-bezier(${curve[motion.signature.curve].join(", ")})`;

/** Where a browser remembers that an import's landing has played. */
function arrivalKey(importId: string): string {
  return `frapp:discord-import-landed:${importId}`;
}

function seen(importId: string): boolean {
  try {
    return window.localStorage.getItem(arrivalKey(importId)) !== null;
  } catch {
    return false;
  }
}

function remember(importId: string): void {
  try {
    window.localStorage.setItem(arrivalKey(importId), "1");
  } catch {
    // Without storage the landing plays again next time, which is harmless.
  }
}

function reducedMotion(): boolean {
  return (
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * How long after an import finishes its landing may still play: the window
 * in which "it just landed" is true (the finish notification brings the
 * admin here). An import that finished before it rests from the first frame.
 */
const ARRIVAL_WINDOW_MS = timing.importLandingWindow;

function recent(completedAt: string | null | undefined, now: number): boolean {
  if (!completedAt) return false;
  const at = Date.parse(completedAt);
  return Number.isFinite(at) && now - at <= ARRIVAL_WINDOW_MS;
}

/**
 * How long the landing waits for what it lands (a bot import's categories)
 * before it gives up and the page rests. While it waits, the count and the
 * check mark hold their first frame instead of showing the end and then
 * jumping back to start.
 */
const ARRIVAL_WAIT_MS = timing.importLandingWait;

export type Arrival = { playing: boolean; holding: boolean };

/**
 * The landing's state. It may play on an import that completed within
 * `ARRIVAL_WINDOW_MS` and that this browser hasn't landed yet, unless the
 * person asked for reduced motion; settled once, when the finished state
 * mounts. It is `holding` until `ready` (everything it lands is loaded), for
 * at most `ARRIVAL_WAIT_MS`; then `playing` for `totalMs`. It is remembered
 * as played only once it has run to the end, so leaving mid-way, or a wait
 * that gave up, plays it again next time.
 */
export function useArrival(row: ImportRow, ready: boolean): Arrival {
  const [eligible] = useState(
    () =>
      row.status === "completed" &&
      typeof window !== "undefined" &&
      recent(row.completed_at, Date.now()) &&
      !reducedMotion() &&
      !seen(row.id),
  );
  const [over, setOver] = useState(false);
  const [gaveUp, setGaveUp] = useState(false);
  const live = eligible && !over && !gaveUp;
  const playing = live && ready;
  const holding = live && !ready;
  useEffect(() => {
    if (!holding) return;
    const timer = window.setTimeout(() => setGaveUp(true), ARRIVAL_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [holding]);
  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => {
      remember(row.id);
      setOver(true);
    }, ARRIVAL_MOMENT.totalMs);
    return () => window.clearTimeout(timer);
  }, [playing, row.id]);
  return { playing, holding };
}

/** The signature curve's progress, 0 to 1, `elapsed` into `duration`. */
function settle(elapsed: number, duration: number): number {
  if (duration <= 0) return 1;
  const t = Math.min(1, Math.max(0, elapsed / duration));
  return 1 - Math.pow(1 - t, 3);
}

/**
 * `target`, or while the landing plays, the count running up to it; 0 while
 * it holds.
 */
export function useCountUp(
  target: number,
  { playing, holding }: Arrival,
): number {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const next = Math.floor(
        target * settle(now - start, ARRIVAL_MOMENT.countMs),
      );
      setValue(next);
      if (next < target) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, target]);
  if (holding) return 0;
  return playing ? value : target;
}

/**
 * Plays `keyframes` on the element while `playing`, filling backwards so it
 * waits at its first frame through its delay, and cancels it when the moment
 * ends, which leaves the still frame the markup draws.
 */
function usePlay(
  ref: RefObject<HTMLElement | null>,
  playing: boolean,
  keyframes: Keyframe[],
  options: KeyframeAnimationOptions,
) {
  const delay = options.delay ?? 0;
  const duration = options.duration;
  useEffect(() => {
    const element = ref.current;
    if (!playing || !element || typeof element.animate !== "function") return;
    const animation = element.animate(keyframes, {
      easing: SETTLE,
      fill: "backwards",
      ...options,
    });
    return () => animation.cancel();
    // The keyframes and options are constants per call site; the delay and
    // duration are what can change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, ref, delay, duration]);
}

/** The check mark beside a completed import's state line; it lands last. */
export function ArrivalMark({ playing, holding }: Arrival) {
  const ref = useRef<HTMLSpanElement>(null);
  usePlay(
    ref,
    playing,
    [
      { opacity: 0, transform: "scale(0.5)" },
      { opacity: 1, transform: "none" },
    ],
    { duration: motion.standard.duration, delay: ARRIVAL_MOMENT.countMs },
  );
  return (
    <span
      ref={ref}
      aria-hidden="true"
      data-arrival={playing ? "playing" : holding ? "holding" : undefined}
      className={cn(
        "fr:flex fr:shrink-0 fr:items-center fr:text-ok",
        holding && "fr:opacity-hidden",
      )}
    >
      <CircleCheck className="fr:size-icon" />
    </span>
  );
}

/**
 * A light passing once over what it sits in (a `relative` box with its
 * overflow hidden), as the count lands. Nothing is left behind: at rest the
 * figures are neutral, and the chapter's colour stays for what is selected
 * (rulebook § 7, the accent).
 */
export function ArrivalSweep({ playing }: { playing: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  usePlay(
    ref,
    playing,
    [
      { opacity: 0, transform: "translateX(-100%)" },
      { opacity: 1, transform: "translateX(0)" },
      { opacity: 0, transform: "translateX(100%)" },
    ],
    { duration: motion.signature.duration, delay: ARRIVAL_MOMENT.countMs },
  );
  if (!playing) return null;
  return (
    <span
      ref={ref}
      aria-hidden="true"
      data-testid="discord-import-sweep"
      className="fr:pointer-events-none fr:absolute fr:inset-0 fr:bg-fill-hover fr:opacity-hidden"
    />
  );
}

function described(tile: CategoryTile): string {
  return `${tile.total.toLocaleString("en-US")} ${
    tile.total === 1 ? "channel or thread" : "channels and threads"
  }`;
}

/** One category's row, dropping in `index` beats after the first. */
function ArrivalCategory({
  tile,
  index,
  playing,
}: {
  tile: CategoryTile;
  index: number;
  playing: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  usePlay(
    ref,
    playing,
    [
      { opacity: 0, transform: "translateY(-50%)" },
      { opacity: 1, transform: "none" },
    ],
    {
      duration: motion.standard.duration,
      delay:
        Math.min(index, ARRIVAL_MOMENT.maxStaggered - 1) *
        ARRIVAL_MOMENT.staggerMs,
    },
  );
  return (
    <div ref={ref} data-arrival={playing ? "playing" : undefined}>
      <Row
        size="compact"
        title={tile.name}
        trailing={
          <span className="fr:text-label fr:tabular-nums fr:text-text-muted">
            <span aria-hidden="true">{tile.total.toLocaleString("en-US")}</span>
            <span className="fr:sr-only">{described(tile)}</span>
          </span>
        }
      />
    </div>
  );
}

/**
 * What came over, by Discord category: the moment's list. Each row drops in
 * after the one above it.
 */
export function ArrivalCategories({
  tiles,
  playing,
}: {
  tiles: CategoryTile[];
  playing: boolean;
}) {
  if (tiles.length === 0) return null;
  return (
    <section className="fr:flex fr:flex-col fr:gap-1">
      <SectionHeader title="By Discord category" />
      <Group aria-label="By Discord category">
        {tiles.map((tile, index) => (
          <ArrivalCategory
            key={tile.key}
            tile={tile}
            index={index}
            playing={playing}
          />
        ))}
      </Group>
    </section>
  );
}
