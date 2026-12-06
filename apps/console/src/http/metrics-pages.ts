/**
 * Metrics (#6949): what the team and its agents got done, from the console's
 * own database (metrics.ts), every number drawn by the chart kit (charts.ts).
 * Four tiles lead, each with its change against the period before; then four
 * charts, each headed by its one number.
 */

import { ZONE } from "../day.js";
import { PERIODS, type AccountMetrics, type AccountWindow, type ByAccount, type Metrics, type ProblemPull } from "../metrics.js";
import { atLimit, recentNoReset, type UsageWindow } from "../usage.js";
import { barsByDay, barsInline, cellBar, funnel, meter, seriesOf, stackedByDay, statTile } from "./charts.js";
import { agoInline, count, escapeHtml, heading, shell, type Viewer } from "./pages.js";
import { hours } from "./usage-pages.js";

/** The page's own rules, added to the console's one stylesheet (styles.ts). */
export const METRICS_STYLES = `
.tg{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
.cg2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px 16px}
.mh{display:flex;align-items:baseline;gap:8px;padding:0 4px;color:var(--mut);font-size:13.5px;font-weight:600}
.mh b{font-size:22px;line-height:28px;font-weight:700;color:#f5f5f5;font-variant-numeric:tabular-nums}
.mug{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:12px}
.mtl{display:flex;flex-direction:column;gap:8px;padding:12px 14px;min-width:0}
.mtl .uh{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;min-width:0}
.mtl .uh b{font-weight:600;color:#f5f5f5;flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mtl .chip.lw{color:var(--warn);border-color:var(--warn)}.mtl .chip.lb{color:var(--bad);border-color:var(--bad)}
.mtl .uw{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:2px 8px;font-size:12.5px;color:var(--mut)}
.mtl .uw b{color:#f5f5f5;font-weight:600;font-variant-numeric:tabular-nums}
.mtl .ubar{color:var(--acc-solid)}
.mfg{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.mfg .grp{display:flex;flex-direction:column;gap:8px}
.mfg .mfh{display:flex;align-items:center;gap:8px;font-size:13px;font-weight:600;color:#f5f5f5}
.mtb{width:100%;border-collapse:collapse;font-size:13px}
.mtb th{text-align:left;font-weight:600;font-size:12px;color:var(--mut2);padding:8px 10px;border-bottom:1px solid var(--line)}
.mtb td{padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:top;color:var(--mut);min-width:64px}
.mtb tr:last-child td{border-bottom:0}
.mtb td.an{color:#f5f5f5;font-weight:600;white-space:nowrap}
.mtb .an .sw{margin-right:6px}
.mpr{display:flex;flex-direction:column}
.mpr a{display:flex;align-items:baseline;gap:8px;padding:8px 14px;border-bottom:1px solid var(--line);color:inherit;text-decoration:none;min-width:0;font-size:13px}
.mpr a:last-child{border-bottom:0}
.mpr .el{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#f5f5f5}
.mpr .mu{flex:none;color:var(--mut2);font-variant-numeric:tabular-nums}
.mpr .nd{padding:12px 14px;color:var(--mut2);font-size:13px}
@media (max-width:820px){
.tg{grid-template-columns:repeat(2,minmax(0,1fr))}
.cg2{grid-template-columns:minmax(0,1fr)}
.mfg{grid-template-columns:minmax(0,1fr)}
}
@media (max-width:600px){
.mug{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.mtl{padding:10px 12px}
.mtl .uw{grid-template-columns:minmax(0,1fr)}
.mtb thead{display:none}
.mtb,.mtb tbody{display:block}
.mtb tr{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px 12px;padding:10px 12px;border-bottom:1px solid var(--line)}
.mtb tr:last-child{border-bottom:0}
.mtb td{display:flex;flex-direction:column;gap:2px;padding:0;border:0;min-width:0}
.mtb td::before{content:attr(data-l);font-size:11.5px;color:var(--mut2)}
.mtb td.an{grid-column:1/-1;flex-direction:row;align-items:center}
.mtb td.an::before{content:none}
}
`;

const hoursOrNone = (value: number | null) => (value === null ? "None yet" : hours(value));

/** One chart under its one number. */
const chartSection = (value: number, words: string, chart: string) =>
  `<section class="st"><h2 class="mh"><b>${count(value)}</b>${escapeHtml(words)}</h2><div class="grp pad">${chart}</div></section>`;

/** The 7 / 14 / 30 switch: links, so it works with no script. */
const periodSwitch = (current: number) =>
  `<span class="fx"></span><nav class="mid fl" aria-label="Period">` +
  PERIODS.map((days) => `<a class="chip${days === current ? " on" : ""}" href="/metrics?days=${days}"${days === current ? ' aria-current="page"' : ""}>${days} days</a>`).join("") +
  `</nav>`;

export function metricsPage(session: Viewer, metrics: Metrics, byAccount: ByAccount, now: Date): string {
  const { merged, closed, opened, starts, calls, startToMerge, period } = metrics;
  const toMerge = startToMerge.hours;
  const tiles =
    `<div class="tg">` +
    `<div class="grp">${statTile({ value: count(merged.total), word: "Pull requests merged", delta: merged.total - merged.before, trend: merged.days.map((day) => day.value) })}</div>` +
    `<div class="grp">${statTile({ value: count(closed.total), word: "Issues closed", delta: closed.total - closed.before, trend: closed.days.map((day) => day.value) })}</div>` +
    `<div class="grp">${statTile({ value: count(starts.total), word: "Agent starts", delta: starts.total - starts.before })}</div>` +
    `<div class="grp">${statTile({
      value: hoursOrNone(toMerge),
      word: "Median, start to merge",
      delta: toMerge !== null && startToMerge.before !== null ? Math.round((toMerge - startToMerge.before) * 10) / 10 : null,
      better: "down",
    })}</div>` +
    `</div>` +
    `<p class="note">Start to merge is matched by issue: ${count(startToMerge.matched)} merged ${startToMerge.matched === 1 ? "pull request closes" : "pull requests close"} a build's issue.</p>`;
  const charts =
    `<div class="cg2">` +
    chartSection(closed.total, `issues closed, ${count(opened.total)} opened`, barsByDay(closed.days, { word: "issues closed", against: { rows: opened.days, word: "issues opened" } })) +
    chartSection(merged.total, "pull requests merged", barsByDay(merged.days, { word: "pull requests merged" })) +
    chartSection(starts.total, "agent starts", stackedByDay(starts.days, { word: "agent starts" })) +
    chartSection(calls.total, "tool calls", stackedByDay(calls.days, { word: "tool calls" })) +
    `</div>`;
  return shell("/metrics", session, "Metrics", heading("Metrics", periodSwitch(period)), `<div class="stack">${tiles}${charts}${byAccountSection(byAccount, now)}</div>`);
}

/** Hours, or days once it is two days or more: "5.5 h", "3.2 d". */
const span = (value: number) => (value < 48 ? hours(Math.round(value * 10) / 10) : `${(Math.round((value / 24) * 10) / 10).toLocaleString("en-US")} d`);
const spanOrNone = (value: number | null) => (value === null ? "—" : span(value));

/** A time in the owner's zone, as "3:40 PM". */
const timeOfDay = (date: Date) => new Intl.DateTimeFormat("en-US", { timeZone: ZONE, hour: "numeric", minute: "2-digit" }).format(date);

/** Accounts in colour order (Admin, Burner, Shawn, then the rest by name), so each sits in the same place on every part. */
const byColour = <T extends { label: string }>(rows: readonly T[]) => [...rows].sort((a, b) => seriesOf(a.label) - seriesOf(b.label) || a.label.localeCompare(b.label));

const swatch = (label: string) => `<i class="sw k${seriesOf(label)}" aria-hidden="true"></i>`;

const startsIn = (window: UsageWindow) => window.starts.plan + window.starts.build + window.starts.test + window.starts.answer + window.starts.chore + window.starts.investigate;

/** The usage window's state, as one chip: at its limit and until when, hit lately, or clear. */
function limitChip(window: AccountWindow, now: Date): string {
  const limit = window.usage.limit;
  if (limit && atLimit(limit, now) && limit.until) return `<span class="chip lb">At limit until ${escapeHtml(timeOfDay(limit.until))}</span>`;
  if (limit && (recentNoReset(limit, now) || now.getTime() - limit.hitAt.getTime() < 7 * 86_400_000)) return `<span class="chip lw">Limit hit ${escapeHtml(agoInline(limit.hitAt, now))}</span>`;
  return `<span class="chip">Clear</span>`;
}

/** One account's usage window: its chip, the hour's starts against the most, today and 7 days, and 7 days of hours. */
function usageTile(window: AccountWindow, now: Date): string {
  const { usage, startedLastHour, hourMost } = window;
  const left = Math.max(0, hourMost - startedLastHour);
  return (
    `<div class="grp mtl"><div class="uh">${swatch(window.label)}<b>${escapeHtml(window.label)}</b>${limitChip(window, now)}</div>` +
    meter({ used: startedLastHour, of: hourMost, said: `${window.label}: ${startedLastHour} of ${hourMost} starts this hour, ${left} left` }) +
    `<div class="uw"><span><b>${count(startedLastHour)}</b>/${count(hourMost)} this hour</span><span><b>${count(left)}</b> left</span>` +
    `<span><b>${count(startsIn(usage.today))}</b> starts today</span><span><b>${hours(usage.today.hours)}</b> today</span>` +
    `<span><b>${count(startsIn(usage.lastSevenDays))}</b> starts, 7 d</span><span><b>${hours(usage.lastSevenDays.hours)}</b> 7 d</span></div>` +
    barsInline(
      usage.days.map((day) => ({ day: day.day, value: day.hours })),
      { word: `hours at work, ${window.label}`, className: "ubar" },
    ) +
    `</div>`
  );
}

const STEPS = [
  ["plans", "Plans"],
  ["approved", "Approved"],
  ["builds", "Builds"],
  ["opened", "Opened"],
  ["merged", "Merged"],
] as const;

/** One account's funnel, plans to merged. */
const funnelCard = (account: AccountMetrics) =>
  `<div class="grp pad"><div class="mfh">${swatch(account.label)}${escapeHtml(account.label)}</div>${funnel(
    STEPS.map(([key, word]) => ({ word, value: account.funnel[key] })),
    { name: account.label },
  )}</div>`;

/** A table cell with its heading kept, for the phone's cards. */
const cell = (heading: string, inner: string, className = "") => `<td data-l="${escapeHtml(heading)}"${className ? ` class="${className}"` : ""}>${inner}</td>`;

/** One row per account, sorted by merged, each count drawn as a bar inside its cell. */
function accountTable(accounts: readonly AccountMetrics[], windows: readonly AccountWindow[], now: Date): string {
  const sorted = [...accounts].sort((a, b) => b.funnel.merged - a.funnel.merged || seriesOf(a.label) - seriesOf(b.label) || a.label.localeCompare(b.label));
  const most = Math.max(0, ...sorted.map((one) => one.funnel.merged));
  const startsMost = Math.max(0, ...sorted.map((one) => one.starts.plan + one.starts.build));
  const windowOf = (label: string) => windows.find((one) => one.label === label);
  const rows = sorted
    .map((one) => {
      const window = windowOf(one.label);
      const limit = window?.usage.limit;
      return (
        `<tr>${cell("Account", `${swatch(one.label)}${escapeHtml(one.label)}`, "an")}` +
        cell("Starts", cellBar(one.starts.plan + one.starts.build, startsMost, { name: one.label, text: `${count(one.starts.plan)} plan · ${count(one.starts.build)} build` })) +
        cell("Merged", cellBar(one.funnel.merged, most, { name: one.label })) +
        cell("Start to merge", escapeHtml(spanOrNone(one.startToMerge))) +
        cell("Lines", `<span class="num">+${count(one.lines.added)} −${count(one.lines.removed)}</span>`) +
        cell("Last limit", escapeHtml(limit ? agoInline(limit.hitAt, now) : "Never")) +
        cell("Hours, 7 d", escapeHtml(window ? hours(window.usage.lastSevenDays.hours) : "—")) +
        `</tr>`
      );
    })
    .join("");
  const heads = ["Account", "Starts", "Merged", "Start to merge", "Lines", "Last limit", "Hours, 7 d"].map((one) => `<th scope="col">${one}</th>`).join("");
  return `<div class="grp"><table class="mtb" aria-label="Plans, builds and merges by account"><thead><tr>${heads}</tr></thead><tbody>${rows}</tbody></table></div>`;
}

const STAGES = [
  ["planning", "Planning"],
  ["waiting", "Waiting for a yes"],
  ["building", "Building"],
  ["review", "In review"],
] as const;

/** Where the time goes: each stage's median per account, in hours, drawn against the slowest of them all. */
function stageTable(accounts: readonly AccountMetrics[]): string {
  const most = Math.max(0, ...accounts.flatMap((one) => STAGES.map(([key]) => one.stages[key] ?? 0)));
  const rows = byColour(accounts)
    .map(
      (one) =>
        `<tr>${cell("Account", `${swatch(one.label)}${escapeHtml(one.label)}`, "an")}` +
        STAGES.map(([key, word]) => cell(word, cellBar(one.stages[key] ?? 0, most, { name: one.label, text: spanOrNone(one.stages[key]) }))).join("") +
        `</tr>`,
    )
    .join("");
  const heads = ["Account", ...STAGES.map(([, word]) => word)].map((one) => `<th scope="col">${one}</th>`).join("");
  return `<div class="grp"><table class="mtb" aria-label="Median hours of each stage, by account"><thead><tr>${heads}</tr></thead><tbody>${rows}</tbody></table></div>`;
}

/** A worst-first list of pull requests, each with its account and its hours. */
const problemList = (pulls: readonly ProblemPull[], empty: string) =>
  `<div class="grp mpr">${
    pulls.length
      ? pulls
          .map(
            (pull) =>
              `<a href="/pulls/${pull.number}"><span class="num">#${pull.number}</span><span class="el">${escapeHtml(pull.title)}</span><span class="mu">${escapeHtml(pull.account ?? "—")} · ${escapeHtml(span(pull.hours))}</span></a>`,
          )
          .join("")
      : `<div class="nd">${escapeHtml(empty)}</div>`
  }</div>`;

/** "By account": usage windows, then the funnel, where the time goes, the table and the problem lists. */
function byAccountSection(data: ByAccount, now: Date): string {
  const atNow = data.windows.filter((one) => atLimit(one.usage.limit, now)).length;
  const active = byColour(data.accounts.filter((one) => one.funnel.plans + one.funnel.builds + one.funnel.merged + one.starts.plan > 0));
  const merged = data.accounts.reduce((sum, one) => sum + one.funnel.merged, 0);
  const plans = data.accounts.reduce((sum, one) => sum + one.funnel.plans, 0);
  const usage = byColour(data.windows);
  return (
    `<section class="st"><h2 class="mh"><b>${count(usage.length)}</b>${usage.length === 1 ? "account" : "accounts"}, ${count(atNow)} at the limit now</h2>` +
    (usage.length ? `<div class="mug">${usage.map((one) => usageTile(one, now)).join("")}</div>` : `<div class="grp pad note">No data yet</div>`) +
    `<p class="note">Hours at work stand in for tokens, which the console cannot read (#6936).</p></section>` +
    `<section class="st"><h2 class="mh"><b>${count(merged)}</b>merged from ${count(plans)} plans</h2>` +
    (active.length ? `<div class="mfg">${active.map(funnelCard).join("")}</div>` : `<div class="grp pad note">No data yet</div>`) +
    `</section>` +
    (active.length
      ? `<section class="st"><h2 class="mh">Where the time goes</h2>${stageTable(active)}</section>` + `<section class="st"><h2 class="mh">By account</h2>${accountTable(active, data.windows, now)}</section>`
      : "") +
    `<div class="cg2"><section class="st"><h2 class="mh"><b>${count(data.waiting.length)}</b>open, waiting longest</h2>${problemList(data.waiting, "No pull request is open")}</section>` +
    `<section class="st"><h2 class="mh"><b>${count(data.slowest.length)}</b>slowest merges</h2>${problemList(data.slowest, "No data yet")}</section></div>`
  );
}

