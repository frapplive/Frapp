/**
 * How long opening a page of the console takes in the browser (#7665): from the click (or the start of a full load) to
 * the page's content drawn, as the React app measures it (web/opens.ts) and sends it to `OPENS_PATH`. The server's own
 * time (timing.ts) is only part of what a person waits for: the network both ways, the script, and the reads a page
 * makes one after another are the rest.
 *
 * Kept in memory like timing.ts, so a restart starts again. What is kept is numbers and a page's fixed id from
 * web/routes.ts `ROUTES`: never an address, a query, a body or who opened it.
 */

import { ROUTES, type MovedRoute, OPEN_KINDS, type OpenKind } from "../web/routes.js";
import { median } from "./timing.js";

/** One open, as the browser reports it. */
export interface Open {
  route: MovedRoute["id"];
  kind: OpenKind;
  /** Click (or navigation start) to content drawn. */
  ms: number;
  /** The JSON reads the browser fetched for it. */
  reads: number;
  /** What those reads (and, on a full load, the page and its files) weighed over the wire. */
  bytes: number;
}

/** One page and kind of open, summed up. */
export interface OpenRow {
  route: MovedRoute["id"];
  path: string;
  kind: OpenKind;
  opens: number;
  medianMs: number;
  p95Ms: number;
  reads: number;
  bytes: number;
}

/** The most a report may hold, and the bounds a number must sit in to be kept: anything else is not a real open. */
export const OPENS_PER_REPORT = 20;
const MOST_MS = 120_000;
const MOST_READS = 100;
const MOST_BYTES = 50_000_000;

const ROUTE_IDS = new Set<string>(ROUTES.map((route) => route.id));
const whole = (value: unknown, most: number): number | null => (typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= most ? Math.round(value) : null);

/** The opens a report carries that are well formed; the rest are dropped without a word. */
export function parseOpens(text: string | null): Open[] {
  let body: unknown;
  try {
    body = JSON.parse(text ?? "");
  } catch {
    return [];
  }
  if (!Array.isArray(body)) return [];
  return body.slice(0, OPENS_PER_REPORT).flatMap((one: unknown): Open[] => {
    if (typeof one !== "object" || one === null) return [];
    const { route, kind, ms, reads, bytes } = one as Record<string, unknown>;
    if (typeof route !== "string" || !ROUTE_IDS.has(route)) return [];
    if (typeof kind !== "string" || !(OPEN_KINDS as readonly string[]).includes(kind)) return [];
    const [time, count, weight] = [whole(ms, MOST_MS), whole(reads, MOST_READS), whole(bytes, MOST_BYTES)];
    if (time === null || count === null || weight === null) return [];
    return [{ route: route as MovedRoute["id"], kind: kind as OpenKind, ms: time, reads: count, bytes: weight }];
  });
}

/** The slowest 5%: the value under which 95% of them sit. */
const p95 = (values: readonly number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] as number;
};

export interface Opens {
  record(opens: readonly Open[]): void;
  /** Each page and kind with its median and slowest 5%, slowest first. */
  read(): OpenRow[];
}

/** The last `most` opens, in memory. */
export function createOpens({ most = 1_000 }: { most?: number } = {}): Opens {
  const kept: Open[] = [];
  return {
    record(opens) {
      kept.push(...opens);
      if (kept.length > most) kept.splice(0, kept.length - most);
    },
    read() {
      const groups = new Map<string, Open[]>();
      for (const one of kept) groups.set(`${one.route}\n${one.kind}`, [...(groups.get(`${one.route}\n${one.kind}`) ?? []), one]);
      return [...groups.values()]
        .map((group): OpenRow => {
          const first = group[0] as Open;
          return {
            route: first.route,
            path: ROUTES.find((route) => route.id === first.route)?.path ?? first.route,
            kind: first.kind,
            opens: group.length,
            medianMs: Math.round(median(group.map((one) => one.ms))),
            p95Ms: Math.round(p95(group.map((one) => one.ms))),
            reads: Math.round(median(group.map((one) => one.reads))),
            bytes: Math.round(median(group.map((one) => one.bytes))),
          };
        })
        .sort((a, b) => b.medianMs - a.medianMs || a.path.localeCompare(b.path));
    },
  };
}
