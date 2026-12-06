/**
 * Metrics (#6949): what the team and its agents got done, from the console's
 * own database (metrics.ts), every number drawn by the chart kit (charts.ts).
 * Four tiles lead, each with its change against the period before; then four
 * charts, each headed by its one number.
 */

import { PERIODS, type Metrics } from "../metrics.js";
import { barsByDay, stackedByDay, statTile } from "./charts.js";
import { count, escapeHtml, heading, shell, type Viewer } from "./pages.js";

/** The page's own rules, added to the console's one stylesheet (styles.ts). */
export const METRICS_STYLES = `
.tg{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
.cg2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px 16px}
.mh{display:flex;align-items:baseline;gap:8px;padding:0 4px;color:var(--mut);font-size:13.5px;font-weight:600}
.mh b{font-size:22px;line-height:28px;font-weight:700;color:#f5f5f5;font-variant-numeric:tabular-nums}
@media (max-width:820px){
.tg{grid-template-columns:repeat(2,minmax(0,1fr))}
.cg2{grid-template-columns:minmax(0,1fr)}
}
`;

const hours = (value: number | null) => (value === null ? "None yet" : `${value.toLocaleString("en-US", { maximumFractionDigits: 1 })} h`);

/** One chart under its one number. */
const chartSection = (value: number, words: string, chart: string) =>
  `<section class="st"><h2 class="mh"><b>${count(value)}</b>${escapeHtml(words)}</h2><div class="grp pad">${chart}</div></section>`;

/** The 7 / 14 / 30 switch: links, so it works with no script. */
const periodSwitch = (current: number) =>
  `<span class="fx"></span><nav class="mid fl" aria-label="Period">` +
  PERIODS.map((days) => `<a class="chip${days === current ? " on" : ""}" href="/metrics?days=${days}"${days === current ? ' aria-current="page"' : ""}>${days} days</a>`).join("") +
  `</nav>`;

export function metricsPage(session: Viewer, metrics: Metrics): string {
  const { merged, closed, opened, starts, calls, startToMerge, period } = metrics;
  const toMerge = startToMerge.hours;
  const tiles =
    `<div class="tg">` +
    `<div class="grp">${statTile({ value: count(merged.total), word: "Pull requests merged", delta: merged.total - merged.before, trend: merged.days.map((day) => day.value) })}</div>` +
    `<div class="grp">${statTile({ value: count(closed.total), word: "Issues closed", delta: closed.total - closed.before, trend: closed.days.map((day) => day.value) })}</div>` +
    `<div class="grp">${statTile({ value: count(starts.total), word: "Agent starts", delta: starts.total - starts.before })}</div>` +
    `<div class="grp">${statTile({
      value: hours(toMerge),
      word: "Median, start to merge",
      delta: toMerge !== null && startToMerge.before !== null ? Math.round((toMerge - startToMerge.before) * 10) / 10 : null,
      better: "down",
      trend: startToMerge.byDay.map((day) => day.value),
    })}</div>` +
    `</div>` +
    `<p class="note">Start to merge is matched by issue: ${count(startToMerge.matched)} merged ${startToMerge.matched === 1 ? "pull request names" : "pull requests name"} a build's issue with "Fixes".</p>`;
  const charts =
    `<div class="cg2">` +
    chartSection(closed.total, `issues closed, ${count(opened.total)} opened`, barsByDay(closed.days, { word: "issues closed", against: { rows: opened.days, word: "issues opened" } })) +
    chartSection(merged.total, "pull requests merged", barsByDay(merged.days, { word: "pull requests merged" })) +
    chartSection(starts.total, "agent starts", stackedByDay(starts.days, { word: "agent starts" })) +
    chartSection(calls.total, "tool calls", stackedByDay(calls.days, { word: "tool calls" })) +
    `</div>`;
  return shell("/metrics", session, "Metrics", heading("Metrics", periodSwitch(period)), `<div class="stack">${tiles}${charts}</div>`);
}

