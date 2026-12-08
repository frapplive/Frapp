/**
 * The server pages' small charts (#6949), until those pages move to React
 * (#7174): a stat tile with its change and trend, a meter and a split meter,
 * a row's small bars over days, and an uptime strip. Each is inline SVG
 * built on the server from rows, so a page reads with no script, and each
 * returns a string. Every one is `role="img"` (or a group of them) with a
 * label stating its one fact; the row's bars also carry their rows as a
 * visually hidden table. The React pages draw with web/kit/chart.tsx and
 * web/kit/funnel.tsx instead.
 */

import { count, escapeHtml } from "./text.js";

/** One day's value. `day` is the day as the tracker writes it, 2026-12-05. */
export interface DayValue {
  day: string;
  value: number;
}

/** The series colours and the chart rules, added to the console's one stylesheet (styles.ts). */
export const CHART_STYLES = `
:root{--s1:#ddb844;--s2:#5cc8c2;--s3:#a597ff;--s4:#ff9478;--s0:rgba(255,255,255,.22)}
.k0{fill:var(--s0);background:var(--s0)}.k1{fill:var(--s1);background:var(--s1)}.k2{fill:var(--s2);background:var(--s2)}.k3{fill:var(--s3);background:var(--s3)}.k4{fill:var(--s4);background:var(--s4)}.kw{fill:rgba(255,255,255,.82);background:rgba(255,255,255,.82)}
.vh{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0}
.lg{display:flex;flex-wrap:wrap;gap:4px 12px;font-size:12.5px;color:var(--mut)}
.lg span{display:inline-flex;align-items:center;gap:6px}
.lg i,.sw{display:inline-block;width:9px;height:9px;border-radius:3px;flex:none}
.tl{display:flex;flex-direction:column;gap:2px;min-width:0;padding:12px 14px}
.tl .v{font-size:28px;line-height:34px;font-weight:700;color:#f5f5f5;font-variant-numeric:tabular-nums}
.tl .w{color:var(--mut);font-size:13px}
.tl .dl{font-size:12px;font-weight:600;color:var(--mut)}
.tl .dl.up{color:var(--ok)}.tl .dl.dn{color:var(--bad)}
.tl svg{width:100%;height:24px;stroke:none;margin-top:4px}
.va .mtr{margin-top:6px}
.mtr{display:block;width:100%;height:6px;border-radius:3px;background:var(--line);overflow:hidden}
.mtr svg{display:block;width:100%;height:6px;stroke:none}
.mtr .pa{fill:var(--ok)}.mtr .pd{fill:var(--bad)}
.ups{display:flex;gap:2px;height:22px;min-width:0}
.ups .uc{flex:1 1 0;min-width:2px;border-radius:2px}
.u0{background:var(--s0)}.u1{background:var(--ok)}.u2{background:var(--warn)}.u3{background:var(--bad)}
`;

/** "Dec 5", from 2026-12-05. */
export function dayWord(day: string): string {
  const at = new Date(`${day}T12:00:00Z`);
  if (Number.isNaN(at.getTime())) return day;
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(at);
}

/** The axis top: the smallest of 1, 2 or 5 times a power of ten at or above the largest value, so the axis reads in round numbers. */
export function niceTop(most: number): number {
  if (most <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(most));
  for (const step of [1, 2, 5, 10]) if (step * power >= most) return step * power;
  return 10 * power;
}

const plain = (value: number) => count(Math.round(value * 10) / 10);

/** The rows as a table a screen reader can walk, hidden from sight. */
function hiddenTable(caption: string, heads: readonly string[], rows: readonly (readonly (string | number)[])[]): string {
  const cell = (value: string | number) => escapeHtml(typeof value === "number" ? plain(value) : value);
  return (
    `<div class="vh"><table><caption>${escapeHtml(caption)}</caption><thead><tr>${heads.map((head) => `<th scope="col">${escapeHtml(head)}</th>`).join("")}</tr></thead>` +
    `<tbody>${rows.map((row) => `<tr>${row.map((value, index) => (index === 0 ? `<th scope="row">${cell(value)}</th>` : `<td>${cell(value)}</td>`)).join("")}</tr>`).join("")}</tbody></table></div>`
  );
}

/** The day with the most, as "Dec 3 (7)"; empty when every day is zero. */
function peak(rows: readonly DayValue[]): string {
  const best = rows.reduce<DayValue | null>((most, row) => (row.value > (most?.value ?? 0) ? row : most), null);
  return best ? `${dayWord(best.day)} (${plain(best.value)})` : "";
}

const total = (rows: readonly DayValue[]) => rows.reduce((sum, row) => sum + row.value, 0);

/** "38 pull requests merged over 14 days; most on Dec 3 (7)", or that there were none. */
function factOf(rows: readonly DayValue[], word: string): string {
  const sum = total(rows);
  if (!sum) return `No ${word} over ${rows.length} days`;
  return `${plain(sum)} ${word} over ${rows.length} days; most on ${peak(rows)}`;
}

/** The points of a line over days, inside a `wide` by `high` box. */
function linePoints(rows: readonly DayValue[], top: number, wide: number, high: number): string {
  const step = wide / Math.max(1, rows.length);
  return rows.map((row, index) => `${((index + 0.5) * step).toFixed(2)},${(high - (Math.max(0, row.value) / top) * high).toFixed(2)}`).join(" ");
}

/** "+3", "−2" or "No change" against the period before, with its direction for colour; nothing when there was no period before to compare. */
function deltaChip(delta: number, better: "up" | "down"): string {
  if (!delta) return `<span class="dl">No change</span>`;
  const good = (delta > 0) === (better === "up");
  return `<span class="dl ${good ? "up" : "dn"}">${delta > 0 ? "+" : "−"}${plain(Math.abs(delta))} vs before</span>`;
}

/**
 * One number, its word, its change against the period before, and a small
 * line of its days. `better` says which way is good, for the change's colour.
 */
export function statTile({ value, word, delta, better = "up", trend }: { value: string; word: string; delta?: number | null; better?: "up" | "down"; trend?: readonly number[] }): string {
  const line =
    trend && trend.length > 1 && trend.some((one) => one > 0)
      ? `<svg viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden="true"><polyline class="ln" fill="none" stroke="var(--acc-solid)" stroke-width="1.5" vector-effect="non-scaling-stroke" points="${linePoints(
          trend.map((one, index) => ({ day: String(index), value: one })),
          niceTop(Math.max(...trend)),
          100,
          22,
        )}"/></svg>`
      : "";
  return `<div class="tl"><span class="v">${escapeHtml(value)}</span><span class="w">${escapeHtml(word)}</span>${delta === undefined || delta === null ? "" : deltaChip(delta, better)}${line}</div>`;
}

/** How much of a limit is used, as a bar from zero to the limit, gold until it is reached. `said` is the words a screen reader hears. */
export function meter({ used, of, said }: { used: number; of: number; said: string }): string {
  const share = of > 0 ? Math.min(1, Math.max(0, used / of)) : 0;
  return (
    `<span class="mtr" role="img" aria-label="${escapeHtml(said)}"><svg viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true">` +
    `<rect class="${share >= 1 ? "k4" : "k1"}" x="0" y="0" width="${(share * 100).toFixed(2)}" height="6"/></svg></span>`
  );
}

/**
 * A meter split in two, lines added and lines taken out (a plan's card,
 * #7054), in the colours their numbers are written in. Its fact is said in
 * words, as every chart's is.
 */
export function splitMeter({ added, removed, said }: { added: number; removed: number; said: string }): string {
  const all = Math.max(0, added) + Math.max(0, removed);
  const share = all > 0 ? (Math.max(0, added) / all) * 100 : 0;
  return (
    `<span class="mtr" role="img" aria-label="${escapeHtml(said)}"><svg viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true">` +
    (all > 0 ? `<rect class="pa" x="0" y="0" width="${share.toFixed(2)}" height="6"/><rect class="pd" x="${share.toFixed(2)}" y="0" width="${(100 - share).toFixed(2)}" height="6"/>` : "") +
    `</svg></span>`
  );
}

/**
 * Bars over days at a small fixed size with no axis, for a row's end (the
 * Agents page's tool calls a day). Its fact and rows are said the same way.
 */
export function barsInline(rows: readonly DayValue[], { word, className }: { word: string; className: string }): string {
  const width = 8;
  const gap = 4;
  const tall = 28;
  const wide = Math.max(1, rows.length * (width + gap) - gap);
  const top = Math.max(1, ...rows.map((row) => row.value));
  const bars = rows
    .map((row, index) => {
      const x = index * (width + gap);
      if (row.value <= 0) return `<rect class="z" x="${x}" y="${tall - 2}" width="${width}" height="2" rx="1" fill="currentColor"/>`;
      const high = Math.max(3, Math.round((row.value / top) * tall));
      return `<rect x="${x}" y="${tall - high}" width="${width}" height="${high}" rx="2" fill="currentColor"><title>${escapeHtml(`${dayWord(row.day)}: ${plain(row.value)}`)}</title></rect>`;
    })
    .join("");
  return (
    `<svg class="${className}" width="${wide}" height="${tall}" viewBox="0 0 ${wide} ${tall}" role="img" aria-label="${escapeHtml(factOf(rows, word))}">${bars}</svg>` +
    hiddenTable(word, ["Day", word], rows.map((row) => [dayWord(row.day), row.value]))
  );
}

/** "100%", "99.9%": a share of checks up, rounded down so a day with a miss never reads 100%. */
export function upShare(share: number): string {
  if (share >= 1) return "100%";
  return `${(Math.floor(share * 1000) / 10).toFixed(1)}%`;
}

/** The colour a day of checks draws in: green at 99.9% up or more, amber at 99%, red below, grey with no checks. */
export function upClass(checks: number, ups: number): "u0" | "u1" | "u2" | "u3" {
  if (!checks) return "u0";
  const share = ups / checks;
  return share >= 0.999 ? "u1" : share >= 0.99 ? "u2" : "u3";
}

/**
 * Uptime over days (#7071): one cell a day, oldest first, coloured by the
 * share of checks that were up. Each cell says its day, share and checks in
 * its title and to a screen reader; `note` is added to each, for a target
 * whose rule needs saying ("the sign-in wall counts as up").
 */
export function uptimeStrip(days: readonly { day: string; checks: number; ups: number }[], { name, note = "" }: { name: string; note?: string }): string {
  const cells = days
    .map((one) => {
      const said = one.checks ? `${dayWord(one.day)}: ${upShare(one.ups / one.checks)} up, ${count(one.checks)} ${one.checks === 1 ? "check" : "checks"}` : `${dayWord(one.day)}: no data`;
      const words = escapeHtml(note ? `${said}. ${note}` : said);
      return `<span class="uc ${upClass(one.checks, one.ups)}" role="img" aria-label="${words}" title="${words}"></span>`;
    })
    .join("");
  return `<div class="ups" role="group" aria-label="${escapeHtml(`${name}, uptime by day over ${days.length} days`)}">${cells}</div>`;
}
