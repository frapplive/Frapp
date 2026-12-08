/**
 * The Health tabs the server still draws (#7183): Speed, Errors and Deploys,
 * each its own address under the same tab row as the React tabs (Overview,
 * Uptime, Agents), until step 10 moves them. Also the frame the key dialogs
 * (connect-pages.ts) open over.
 */

import type { Deploy, Loaded, RepoHealth } from "../github.js";
import type { Timings } from "../timing.js";
import { HEALTH_TABS } from "../../web/routes.js";
import { shortSha, syncedWords } from "./health-lines.js";
import { ago, emptyRow, escapeHtml, section, shell, status, type Viewer } from "./pages.js";

/** The server tabs' addresses. */
export const SPEED_PATH = "/health/speed";
export const DEPLOYS_PATH = "/health/deploys";

/** Health's tab row, the same one web/kit/page-header.tsx draws, with `current` marked. */
export function healthHeader(current: string): string {
  const tabs = HEALTH_TABS.map((tab) => `<a${tab.to === current ? ' class="on" aria-current="page"' : ""} href="${tab.to}">${escapeHtml(tab.label)}</a>`).join("");
  return `<h1>Health</h1><span class="seg" role="group" aria-label="Health views">${tabs}</span><span class="fx"></span>`;
}

/** A Health tab drawn by the server, with a dialog over it when `over` holds one. */
export const healthPage = (session: Viewer, current: string, title: string, body: string, over = "") => shell("/health", session, title === "Health" ? title : `${title} · Health`, healthHeader(current), body, over);

type Speed = ReturnType<Timings["read"]>;

const ms = (value: number) => `${value < 10 ? value.toFixed(1) : Math.round(value)} ms`;

/**
 * "Speed": one database round trip first and large, since every wave of
 * queries a page makes pays it; then the slowest pages, each with its median,
 * worst and queries per load, and how many loads were an open tab fetching
 * itself again. Round trips in a row, database wall time, what was left and
 * the event loop's delay ride along as data (#7074) for #7071's bars to draw.
 */
export function speedSection(speed: Speed): string {
  // On the first row whatever it is, so the loop's delay is there before a round trip is sampled too.
  const loop = speed.loop ? ` data-loop-p99-ms="${speed.loop.p99Ms}" data-loop-max-ms="${speed.loop.maxMs}"` : "";
  const trip = (
    speed.roundTrip
      ? `<div class="r d"><span class="lb">One database round trip</span><span class="va"><span class="big num">${ms(speed.roundTrip.median)}</span> <span class="mu sm num">now ${ms(speed.roundTrip.latest)} · ${speed.roundTrip.samples} samples</span></span></div>`
      : emptyRow("No round trip sampled yet.")
  ).replace(/^<div class="r( d)?"/, (opening) => opening + loop);
  const pages = speed.slowest.length
    ? speed.slowest
        .map(
          (row) =>
            `<div class="r d" data-waves="${row.waves}" data-db-wall-ms="${row.dbWallMs}" data-other-ms="${row.otherMs}"><span class="lb mono el">${escapeHtml(row.path)}</span><span class="mu sm va num">${ms(row.medianMs)} median · ${ms(row.worstMs)} worst · ${row.queries} queries · ${row.loads} loads</span></div>`,
        )
        .join("")
    : emptyRow("No pages timed yet.");
  const live = speed.liveShare === null ? "" : `<div class="r d"><span class="lb">Refetches</span><span class="mu sm va num">${Math.round(speed.liveShare * 100)}% of the last ${speed.requests} loads</span></div>`;
  return section("Speed", trip + pages + live);
}

function deployRow(name: string, deploy: Deploy | null, now: Date): string {
  return deploy
    ? `<div class="r t">${status("ok", "Live")}<div class="bx"><div class="tt">${name}</div><div class="mt el"><span class="mono">${escapeHtml(shortSha(deploy.sha))}</span> · ${escapeHtml(ago(deploy.at, now))}</div></div></div>`
    : `<div class="r t">${status("idle", "No deploy found")}<div class="bx"><div class="tt">${name}</div><div class="mt">No deploy found</div></div></div>`;
}

/** "Deploys": staging and production, and the commits on main production does not have yet. */
export function deploysSection(loaded: Loaded<RepoHealth>, now: Date): string {
  const repo = loaded.data;
  const waiting =
    repo && repo.waiting !== null && repo.waiting > 0
      ? `<div class="r t"><div class="bx"><div class="tt">${repo.waiting} ${repo.waiting === 1 ? "commit" : "commits"} waiting</div><div class="mt el">On main, not in production</div></div></div>`
      : "";
  const rows = repo ? deployRow("Staging", repo.staging, now) + deployRow("Production", repo.production, now) + waiting : emptyRow("Not loaded.");
  return section("Deploys", rows) + `<p class="note">${escapeHtml(syncedWords(loaded))}</p>`;
}
