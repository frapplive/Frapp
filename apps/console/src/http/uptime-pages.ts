import type { ChipState, UptimeRow } from "../uptime.js";
import { upShare, uptimeStrip } from "./charts.js";
import { count, escapeHtml } from "./text.js";

/**
 * Health's status chips and Uptime card (#7071), drawn from `uptimeView`
 * (uptime.ts). A chip says each service's state in one symbol; the card
 * draws 30 days of checks per service as a strip, with its share up and its
 * newest round trip.
 */

/** The status symbol a chip draws, and its word (pages.ts `status` classes). */
const CHIP: Record<ChipState, { kind: "ok" | "wt" | "bad" | "idle"; word: string }> = {
  up: { kind: "ok", word: "Up" },
  warn: { kind: "wt", word: "Slow or missed a check" },
  down: { kind: "bad", word: "Down" },
  none: { kind: "idle", word: "No data yet" },
};

const symbol = (state: ChipState) => `<span class="s ${CHIP[state].kind}" aria-hidden="true"></span>`;

const latestMs = (row: UptimeRow) => (row.latest && row.latest.status !== null ? `${count(row.latest.ms)} ms` : "");

function chipInner(name: string, state: ChipState, ms: string, word = CHIP[state].word): string {
  return `${symbol(state)}<span class="hn">${escapeHtml(name)}</span>${ms ? `<span class="hm num">${escapeHtml(ms)}</span>` : ""}<span class="vh">: ${escapeHtml(word)}</span>`;
}

/**
 * The chips across the top of Health, one per service. The console's own
 * chip opens to its rows (release, database, backups, the GitHub copy and
 * the rest), which used to be the page's long "This console" list. When one
 * of those rows is amber or red (`trouble`), the chip is at least amber, says
 * a row needs a look, and is drawn open, so a failing row is never hidden.
 */
export function statusChips(rows: readonly UptimeRow[], consoleRows: string, { trouble = false }: { trouble?: boolean } = {}): string {
  const own = rows.find((row) => row.target.key === "console");
  const others = rows.filter((row) => row.target.key !== "console");
  const chips = others
    .map((row) => `<a class="hc" href="#uptime-${escapeHtml(row.target.key)}" title="${escapeHtml(`${row.target.name}: ${CHIP[row.chip].word}`)}">${chipInner(row.target.name, row.chip, latestMs(row))}</a>`)
    .join("");
  const probed: ChipState = own?.chip ?? "none";
  const ownState: ChipState = trouble && (probed === "up" || probed === "none") ? "warn" : probed;
  const word = trouble ? "A row needs a look" : CHIP[ownState].word;
  // The id keeps it open or closed across a live redraw (script.ts keys a section by id before its summary's words, which change with each check).
  const ownChip =
    `<details class="hcd" id="console-rows"${trouble ? " open" : ""}><summary class="hc" title="${escapeHtml(`Console: ${word}. Open for its details`)}">${chipInner("Console", ownState, own ? latestMs(own) : "", word)}` +
    `<svg class="cv" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2"/></svg></summary>` +
    `<div class="grp hcp">${consoleRows}</div></details>`;
  return `<div class="hcs" role="group" aria-label="Status">${chips}${ownChip}</div>`;
}

function cadence(every: number): string {
  return every === 1 ? "Every minute" : `Every ${every} min`;
}

/** The note a target's rule needs on each cell. */
const NOTE: Partial<Record<string, string>> = { "web-staging": "Vercel's sign-in wall answering counts as up" };

/** "Uptime": per service, its 30-day strip, share up and newest round trip. */
export function uptimeSection(rows: readonly UptimeRow[]): string {
  const body = rows
    .map((row) => {
      const share = row.share === null ? "No data" : upShare(row.share);
      const ms = latestMs(row);
      return (
        `<div class="r upr" id="uptime-${escapeHtml(row.target.key)}">` +
        `<div class="upn"><span class="tt">${escapeHtml(row.target.name)}</span><span class="mt">${cadence(row.target.every)}</span></div>` +
        uptimeStrip(row.days, { name: row.target.name, note: NOTE[row.target.key] }) +
        `<div class="upv"><span class="num">${escapeHtml(share)}</span>${ms ? `<span class="mt num">${escapeHtml(ms)}</span>` : ""}</div>` +
        `</div>`
      );
    })
    .join("");
  const axis = `<div class="r upa" aria-hidden="true"><span></span><span class="upx"><span>30 days ago</span><span>Today</span></span><span></span></div>`;
  return `<section class="st"><div class="sec">Uptime</div><div class="grp">${body}${axis}</div></section>`;
}

export const UPTIME_STYLES = `
.hcs{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 16px;align-items:flex-start}
.hc{display:inline-flex;align-items:center;gap:8px;height:32px;padding:0 12px;border-radius:8px;border:1px solid var(--line2);background:var(--card);color:#f5f5f5;font-size:13px;font-weight:600;white-space:nowrap}
a.hc{color:#f5f5f5}a.hc:hover,summary.hc:hover{background:var(--held)}
a.hc:active,summary.hc:active{background:rgba(255,255,255,.14);transform:scale(.98)}
.hc .s{margin:0}
.hc .hm{color:var(--mut);font-weight:400;font-size:12px}
.hc .cv{width:12px;height:12px;color:var(--mut);transition:transform .15s}
.hcd>summary.hc{display:inline-flex;width:auto;margin:0;cursor:pointer}
.hcd>summary.hc:before{display:none}
.hcd[open]{flex-basis:100%}
.hcd[open]>summary .cv{transform:rotate(90deg)}
.hcp{margin-top:8px}
.upr{display:grid;grid-template-columns:132px minmax(0,1fr) 72px;gap:12px;align-items:center;padding:8px 14px}
.upn,.upv{display:flex;flex-direction:column;min-width:0}
.upn .tt{font-size:13.5px}
.upv{text-align:right;align-items:flex-end;font-size:13.5px;font-weight:600}
.upa{display:grid;grid-template-columns:132px minmax(0,1fr) 72px;gap:12px;min-height:0;padding:2px 14px 8px;border-top:0}
.upx{display:flex;justify-content:space-between;font-size:12px;color:var(--mut2)}
@media (max-width:620px){
.hc{height:30px;padding:0 10px;gap:6px}.hc .hm{display:none}
.upr{grid-template-columns:minmax(0,1fr) auto;row-gap:6px}
.upr .ups{grid-column:1/-1;grid-row:2}
.upa{grid-template-columns:minmax(0,1fr)}.upa>span:first-child,.upa>span:last-child{display:none}
}
`;
