/**
 * The console's one way to draw data (#6949): every chart is inline SVG
 * built on the server from rows, so a page reads with no script and no
 * library. Each function takes rows and returns a string.
 *
 * The rules live here so a page cannot get them wrong: bars start at zero
 * and share one value axis, written as its top line; days are written out
 * ("Dec 5") with at most five ticks, each under its own bar; at most four
 * series colours, one per account and the same on every chart (`seriesOf`),
 * with a muted grey for context; a legend for stacked bars, and for bars with
 * a grey count beside them a line naming the two; an empty period draws its
 * frame and "No data yet"; every chart is `role="img"` with a label stating
 * its one fact, and the day charts carry the same rows as a visually hidden
 * table (a meter says its one value in the label). The marks stretch
 * to the width they are given at a fixed height, and the words sit in HTML
 * beside them, so nothing is squashed and nothing scrolls sideways.
 *
 * Two kinds are not day charts and keep only some of these rules. A funnel
 * has no value axis (each step's count is written under its bar) and draws
 * "No data yet" in place of its bars when every step is zero; it is still
 * `role="img"` with its fact and a hidden table. A cell bar sits inside a
 * table cell beside its number: the table is what a screen reader walks, so
 * the bar is drawn for the eye only.
 */

import { count, escapeHtml } from "./text.js";

/** One day's value. `day` is the day as the tracker writes it, 2026-12-05. */
export interface DayValue {
  day: string;
  value: number;
}

/** One day's values by series, a series being an account's name. */
export interface DayValues {
  day: string;
  values: Readonly<Record<string, number>>;
}

/** The series colours and the chart rules, added to the console's one stylesheet (styles.ts). */
export const CHART_STYLES = `
:root{--s1:#ddb844;--s2:#5cc8c2;--s3:#a597ff;--s4:#ff9478;--s0:rgba(255,255,255,.22)}
.k0{fill:var(--s0);background:var(--s0)}.k1{fill:var(--s1);background:var(--s1)}.k2{fill:var(--s2);background:var(--s2)}.k3{fill:var(--s3);background:var(--s3)}.k4{fill:var(--s4);background:var(--s4)}.kw{fill:rgba(255,255,255,.82);background:rgba(255,255,255,.82)}
.vh{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0}
.ch{display:flex;flex-direction:column;gap:6px;min-width:0;margin:0}
.ch .ax{display:flex;justify-content:space-between;gap:8px;font-size:12px;line-height:16px;color:var(--mut2)}
.ch .tk{gap:0;justify-content:flex-start}
.ch .tk span{flex:1 1 0;min-width:0;text-align:center;white-space:nowrap;overflow:visible}
.ch .pl{position:relative;height:140px;border-bottom:1px solid var(--line2);border-top:1px dashed var(--line)}
.ch .pl svg{display:block;width:100%;height:100%;stroke:none}
.ch .pl .ln{fill:none;stroke:rgba(255,255,255,.82);stroke-width:2}
.ch .pl .nd{position:absolute;inset:0;display:grid;place-items:center;color:var(--mut2);font-size:13px}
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
.mfn{margin:0;display:flex;flex-direction:column;gap:6px;min-width:0}
.mfn .fr{display:flex;align-items:flex-end;gap:4px;min-width:0}
.mfn .fs{flex:1 1 0;min-width:0;display:flex;flex-direction:column;align-items:center;gap:2px}
.mfn .fb{display:block;width:100%;height:72px;border-bottom:1px solid var(--line2)}
.mfn .fb svg{display:block;width:100%;height:100%;stroke:none}
.mfn .fv{font-size:15px;font-weight:700;color:#f5f5f5;font-variant-numeric:tabular-nums}
.mfn .fw{font-size:11.5px;color:var(--mut);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}
.mfn .fa{flex:none;align-self:center;display:flex;flex-direction:column;align-items:center;font-size:11px;line-height:14px;color:var(--mut2);font-variant-numeric:tabular-nums}
.mfn .nd{color:var(--mut2);font-size:13px;text-align:center;padding:24px 0}
.mcb{display:flex;flex-direction:column;gap:3px;min-width:0}
.mcb svg{display:block;width:100%;height:5px;border-radius:3px;background:var(--line);stroke:none}
@media (max-width:420px){
.ch .tk .t2{visibility:hidden}
}
`;

/** At most this many ticks on a day axis. */
export const TICKS_MOST = 5;

/**
 * The colour an account draws in, 1 to 4, the same on every chart: Admin,
 * Burner and Shawn have their own, and every other account shares the fourth.
 */
export function seriesOf(label: string): 1 | 2 | 3 | 4 {
  if (/admin/i.test(label)) return 1;
  if (/burner/i.test(label)) return 2;
  if (/shawn/i.test(label)) return 3;
  return 4;
}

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

/** The days a tick is written under: the first, the last, and evenly between, at most `TICKS_MOST`. */
export function tickDays(days: readonly string[]): string[] {
  if (days.length <= TICKS_MOST) return [...days];
  const picked = new Set<number>();
  for (let index = 0; index < TICKS_MOST; index++) picked.add(Math.round((index * (days.length - 1)) / (TICKS_MOST - 1)));
  return [...picked].sort((a, b) => a - b).map((index) => days[index] as string);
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

/** The frame every day chart shares: the axis top, the marks, the day ticks, then the hidden table. */
function dayFrame(label: string, top: number, marks: string, days: readonly string[], empty: boolean, table: string, legend = ""): string {
  // One cell per day, so a tick sits under its own bar; every other written tick (never the last) is the one a phone hides.
  const written = tickDays(days);
  const ticks = days
    .map((day) => {
      const index = written.indexOf(day);
      if (index < 0) return "<span></span>";
      return `<span${index % 2 === 1 && index < written.length - 1 ? ' class="t2"' : ""}>${escapeHtml(dayWord(day))}</span>`;
    })
    .join("");
  return (
    `<figure class="ch" role="img" aria-label="${escapeHtml(label)}">` +
    legend +
    `<div class="ax" aria-hidden="true"><span class="num">${empty ? "" : plain(top)}</span></div>` +
    `<div class="pl" aria-hidden="true">${marks}${empty ? `<span class="nd">No data yet</span>` : ""}</div>` +
    `<div class="ax tk" aria-hidden="true">${ticks}</div>` +
    `</figure>` +
    table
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

/** A bar for each value, from zero, `slot` wide; a day with none is a thin grey tick so the day still shows. */
function barRects(rows: readonly DayValue[], top: number, slot: number, offset: number, width: number, colour: string, high: number): string {
  return rows
    .map((row, index) => {
      const x = index * slot + offset;
      if (row.value <= 0) return `<rect class="k0" x="${x}" y="${high - 1}" width="${width}" height="1"/>`;
      const tall = Math.max(1.5, (row.value / top) * high);
      return `<rect class="${colour}" x="${x}" y="${(high - tall).toFixed(2)}" width="${width}" height="${tall.toFixed(2)}"><title>${escapeHtml(`${dayWord(row.day)}: ${plain(row.value)}`)}</title></rect>`;
    })
    .join("");
}

/**
 * Bars over days. `against` is a second count for the same days drawn as
 * grey bars beside each bar (opened against closed): context, so both are
 * named in a line above the chart, not a legend.
 */
export function barsByDay(rows: readonly DayValue[], { word, against }: { word: string; against?: { rows: readonly DayValue[]; word: string } }): string {
  const days = rows.map((row) => row.day);
  const top = niceTop(Math.max(0, ...rows.map((row) => row.value), ...(against?.rows ?? []).map((row) => row.value)));
  const empty = total(rows) + total(against?.rows ?? []) === 0;
  const slot = 10;
  const marks = against
    ? barRects(against.rows, top, slot, 1, 3.8, "k0", 100) + barRects(rows, top, slot, 5.2, 3.8, "kw", 100)
    : barRects(rows, top, slot, 1.5, 7, "kw", 100);
  const svg = `<svg viewBox="0 0 ${Math.max(1, rows.length) * slot} 100" preserveAspectRatio="none">${empty ? "" : marks}</svg>`;
  const label = against ? `${factOf(rows, word)}. ${factOf(against.rows, against.word)}` : factOf(rows, word);
  const named = against
    ? `<div class="lg" aria-hidden="true"><span><i class="kw"></i>${escapeHtml(word)}</span><span><i class="k0"></i>${escapeHtml(against.word)}</span></div>`
    : "";
  const heads = against ? ["Day", word, against.word] : ["Day", word];
  const table = hiddenTable(word, heads, rows.map((row, index) => (against ? [dayWord(row.day), row.value, against.rows[index]?.value ?? 0] : [dayWord(row.day), row.value])));
  return dayFrame(label, top, svg, days, empty, table, named);
}

/** The series a stacked chart draws: one per colour, an account's own name, or "Other accounts" for the shared colour when it holds more than one. */
function seriesIn(rows: readonly DayValues[]): { key: 1 | 2 | 3 | 4; name: string; labels: string[] }[] {
  const byKey = new Map<1 | 2 | 3 | 4, Set<string>>();
  for (const row of rows) {
    for (const [label, value] of Object.entries(row.values)) {
      if (value <= 0) continue;
      const key = seriesOf(label);
      const labels = byKey.get(key) ?? new Set<string>();
      labels.add(label);
      byKey.set(key, labels);
    }
  }
  return [...byKey.entries()]
    .sort(([a], [b]) => a - b)
    .map(([key, labels]) => ({ key, labels: [...labels].sort(), name: labels.size === 1 ? ([...labels][0] as string) : "Other accounts" }));
}

/** Bars over days stacked by account, each account in its own colour, with the one legend the kit allows. */
export function stackedByDay(rows: readonly DayValues[], { word }: { word: string }): string {
  const series = seriesIn(rows);
  const valueOf = (row: DayValues, labels: readonly string[]) => labels.reduce((sum, label) => sum + (row.values[label] ?? 0), 0);
  const sums: DayValue[] = rows.map((row) => ({ day: row.day, value: Object.values(row.values).reduce((sum, value) => sum + Math.max(0, value), 0) }));
  const top = niceTop(Math.max(0, ...sums.map((row) => row.value)));
  const empty = total(sums) === 0;
  const slot = 10;
  const marks = rows
    .map((row, index) => {
      const x = index * slot + 1.5;
      if (!sums[index]?.value) return `<rect class="k0" x="${x}" y="99" width="7" height="1"/>`;
      let floor = 100;
      return series
        .map((one) => {
          const value = valueOf(row, one.labels);
          if (value <= 0) return "";
          const tall = (value / top) * 100;
          floor -= tall;
          return `<rect class="k${one.key}" x="${x}" y="${floor.toFixed(2)}" width="7" height="${tall.toFixed(2)}"><title>${escapeHtml(`${dayWord(row.day)}, ${one.name}: ${plain(value)}`)}</title></rect>`;
        })
        .join("");
    })
    .join("");
  const svg = `<svg viewBox="0 0 ${Math.max(1, rows.length) * slot} 100" preserveAspectRatio="none">${empty ? "" : marks}</svg>`;
  const totals = series.map((one) => ({ ...one, sum: rows.reduce((sum, row) => sum + valueOf(row, one.labels), 0) }));
  const legend = totals.length
    ? `<div class="lg" aria-hidden="true">${totals.map((one) => `<span><i class="k${one.key}"></i>${escapeHtml(one.name)} <span class="num">${plain(one.sum)}</span></span>`).join("")}</div>`
    : "";
  const leader = [...totals].sort((a, b) => b.sum - a.sum)[0];
  const label = empty ? factOf(sums, word) : `${factOf(sums, word)}. Most from ${leader?.name ?? ""} (${plain(leader?.sum ?? 0)})`;
  const table = hiddenTable(word, ["Day", ...series.map((one) => one.name)], rows.map((row) => [dayWord(row.day), ...series.map((one) => valueOf(row, one.labels))]));
  return dayFrame(label, top, svg, rows.map((row) => row.day), empty, table, legend);
}

/** The points of a line over days, inside a `wide` by `high` box. */
function linePoints(rows: readonly DayValue[], top: number, wide: number, high: number): string {
  const step = wide / Math.max(1, rows.length);
  return rows.map((row, index) => `${((index + 0.5) * step).toFixed(2)},${(high - (Math.max(0, row.value) / top) * high).toFixed(2)}`).join(" ");
}

/** A line over days, for a value that is a level (hours, a median) rather than a count. */
export function lineByDay(rows: readonly DayValue[], { word }: { word: string }): string {
  const top = niceTop(Math.max(0, ...rows.map((row) => row.value)));
  const empty = rows.every((row) => row.value <= 0);
  const svg = `<svg viewBox="0 0 100 100" preserveAspectRatio="none">${empty || rows.length < 2 ? "" : `<polyline class="ln" vector-effect="non-scaling-stroke" points="${linePoints(rows, top, 100, 100)}"/>`}</svg>`;
  const table = hiddenTable(word, ["Day", word], rows.map((row) => [dayWord(row.day), row.value]));
  return dayFrame(factOf(rows, word), top, svg, rows.map((row) => row.day), empty, table);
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

/** "−40%": how much the next step kept against the one before it; "—" when the one before had none. */
export function dropWord(before: number, after: number): string {
  if (before <= 0) return "—";
  const change = Math.round(((after - before) / before) * 100);
  return change === 0 ? "0%" : `${change > 0 ? "+" : "−"}${Math.abs(change)}%`;
}

/**
 * A funnel: one bar per step with its count and word under it, and the
 * change between two steps written on the arrow between them, in the
 * colour of the account it belongs to (`seriesOf`).
 */
export function funnel(steps: readonly { word: string; value: number }[], { name }: { name: string }): string {
  const key = seriesOf(name);
  const most = Math.max(0, ...steps.map((step) => step.value));
  const first = steps[0]?.value ?? 0;
  const last = steps.at(-1)?.value ?? 0;
  const said = most
    ? `${name}: ${steps.map((step) => `${plain(step.value)} ${step.word.toLowerCase()}`).join(", ")}` + (first ? `; ${Math.round((last / first) * 100)}% of ${steps[0]?.word.toLowerCase()} reached ${steps.at(-1)?.word.toLowerCase()}` : "")
    : `${name}: no data yet`;
  const table = hiddenTable(name, ["Step", "Count"], steps.map((step) => [step.word, step.value]));
  if (!most) return `<figure class="mfn" role="img" aria-label="${escapeHtml(said)}"><div class="nd" aria-hidden="true">No data yet</div></figure>${table}`;
  const bars = steps
    .map((step, index) => {
      const tall = step.value > 0 ? Math.max(2, (step.value / most) * 100) : 0;
      const arrow = index ? `<span class="fa"><span>→</span><span>${escapeHtml(dropWord(steps[index - 1]?.value ?? 0, step.value))}</span></span>` : "";
      return (
        arrow +
        `<div class="fs"><span class="fb"><svg viewBox="0 0 10 100" preserveAspectRatio="none">${tall ? `<rect class="k${key}" x="1" y="${(100 - tall).toFixed(2)}" width="8" height="${tall.toFixed(2)}"/>` : ""}</svg></span>` +
        `<span class="fv">${plain(step.value)}</span><span class="fw">${escapeHtml(step.word)}</span></div>`
      );
    })
    .join("");
  return `<figure class="mfn" role="img" aria-label="${escapeHtml(said)}"><div class="fr" aria-hidden="true">${bars}</div></figure>${table}`;
}

/**
 * A count drawn as a bar inside its table cell, so rows compare at a
 * glance. The number is the cell's words; the bar is drawn for the eye only,
 * since the table it sits in is already what a screen reader walks.
 */
export function cellBar(value: number, most: number, { name, text }: { name: string; text?: string }): string {
  const share = most > 0 ? Math.min(1, Math.max(0, value / most)) : 0;
  return (
    `<span class="mcb"><span class="num">${escapeHtml(text ?? plain(value))}</span>` +
    `<svg viewBox="0 0 100 5" preserveAspectRatio="none" aria-hidden="true">${share > 0 ? `<rect class="k${seriesOf(name)}" x="0" y="0" width="${(share * 100).toFixed(2)}" height="5"/>` : ""}</svg></span>`
  );
}
