/**
 * How much each Claude account has been used (src/usage.ts), as the lines
 * under an account's row: today and the last 7 days (starts, sessions, tool
 * calls, hours at work), when it last hit its usage limit, and a small bar
 * for each of the seven days' tool calls. The Agents page leads with one row
 * per account; Starting agents adds the same lines to each account's row,
 * with the control a person marks their own account "at its limit" with.
 */

import { ZONE } from "../day.js";
import type { Session } from "../sessions.js";
import { atLimit, recentNoReset, type AccountUsage, type UsageWindow } from "../usage.js";
import { agoInline, count, emptyRow, escapeHtml, face, post, section } from "./pages.js";

export const LIMIT_PATH = "/settings/accounts/limit";
export const LIMIT_CLEAR_PATH = "/settings/accounts/limit/clear";
/** What a person can mark their account at its limit for: an hour up to the week a weekly limit lasts. */
export const LIMIT_HOURS = [1, 2, 3, 5, 12, 24, 48, 72, 168] as const;

/** The rules for the strip, added to the console's one stylesheet (styles.ts). */
export const USAGE_STYLES = `
.us{flex-wrap:wrap}
/* At most the row less its 28px face and 12px gap, so on a phone the words stay beside the face (#6945). */
.us .bx{flex:1 1 min(260px, calc(100% - 40px))}
.us .mt b{font-weight:600;color:#f5f5f5}
.ubar{flex:none;display:block;width:80px;height:28px;stroke:none;color:var(--acc-solid)}
.ubar .z{color:var(--line2)}
.us .mt.ulw{color:var(--warn)}
.ulim{display:flex;flex-wrap:wrap;align-items:center;gap:6px}
.ulim select{height:30px;border-radius:8px;border:1px solid var(--line2);background:rgba(255,255,255,.04);color:#f5f5f5;font:inherit;font-size:13px;padding:0 6px}
@media (max-width:820px){
.ubar{order:3;margin-left:44px}
}
`;

const plural = (value: number, one: string, many = `${one}s`) => `${count(value)} ${value === 1 ? one : many}`;
const hours = (value: number) => `${value.toLocaleString("en-US", { maximumFractionDigits: 1 })} h`;

/** "2 starts · 3 sessions · 140 calls · 1.5 h", with the failed starts named when there are any. */
function windowLine(window: UsageWindow): string {
  const started = window.starts.plan + window.starts.build + window.starts.test + window.starts.answer;
  const failed = window.starts.failed ? ` (${count(window.starts.failed)} not started)` : "";
  return `${plural(started, "start")}${failed} · ${plural(window.sessions, "session")} · ${plural(window.calls, "call")} · ${hours(window.hours)}`;
}

/** A time in the owner's zone, as "Dec 5, 18:00". */
const clock = (date: Date) =>
  new Intl.DateTimeFormat("en-US", { timeZone: ZONE, month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(date);

/** What is known of the account's usage limit, in a sentence; empty when nothing was ever said. */
export function limitLine(usage: AccountUsage, now: Date): string {
  const limit = usage.limit;
  if (!limit) return "";
  const who = limit.byAgent ? `reported by ${limit.by}` : `marked by ${limit.by}`;
  if (atLimit(limit, now) && limit.until) return `At its usage limit until ${clock(limit.until)} · ${who} ${agoInline(limit.hitAt, now)}`;
  // Nobody said when it lifts, and it was said lately: shown as hit, with no time.
  if (recentNoReset(limit, now)) return `Hit its usage limit ${agoInline(limit.hitAt, now)}, reset time not known · ${who}`;
  return `Last hit its usage limit ${agoInline(limit.hitAt, now)}`;
}

/** The seven days' tool calls as bars, oldest on the left: a day with none is a short grey tick. */
export function usageBars(usage: AccountUsage): string {
  const most = Math.max(1, ...usage.days.map((day) => day.calls));
  const width = 8;
  const gap = 4;
  const tall = 28;
  const bars = usage.days
    .map((day, index) => {
      const x = index * (width + gap);
      if (!day.calls) return `<rect class="z" x="${x}" y="${tall - 2}" width="${width}" height="2" rx="1" fill="currentColor"/>`;
      const high = Math.max(3, Math.round((day.calls / most) * tall));
      return `<rect x="${x}" y="${tall - high}" width="${width}" height="${high}" rx="2" fill="currentColor"><title>${escapeHtml(day.day)}: ${escapeHtml(plural(day.calls, "call"))}</title></rect>`;
    })
    .join("");
  const said = usage.days.map((day) => `${day.day} ${plural(day.calls, "call")}`).join(", ");
  return `<svg class="ubar" width="${usage.days.length * (width + gap) - gap}" height="${tall}" viewBox="0 0 ${usage.days.length * (width + gap) - gap} ${tall}" role="img" aria-label="Tool calls a day: ${escapeHtml(said)}">${bars}</svg>`;
}

/** The lines under an account's name: today, the 7 days, and its limit. */
export function usageLines(usage: AccountUsage, now: Date): string {
  const limit = limitLine(usage, now);
  return (
    `<div class="mt"><b>Today</b> ${escapeHtml(windowLine(usage.today))}</div>` +
    `<div class="mt"><b>7 days</b> ${escapeHtml(windowLine(usage.lastSevenDays))}</div>` +
    (limit ? `<div class="mt${atLimit(usage.limit, now) ? " ulw" : ""}">${escapeHtml(limit)}</div>` : "")
  );
}

/** For a person's own account: mark it at its limit for a while, or say the limit has lifted. */
export function limitControl(session: Session, label: string, usage: AccountUsage, now: Date): string {
  const hidden = `<input type="hidden" name="label" value="${escapeHtml(label)}">`;
  if (atLimit(usage.limit, now) || recentNoReset(usage.limit, now)) {
    return post(session, LIMIT_CLEAR_PATH, `${hidden}<button class="btn gh sm" type="submit">Its limit has lifted</button>`, ' class="ulim" data-once');
  }
  const options = LIMIT_HOURS.map((value) => `<option value="${value}"${value === 5 ? " selected" : ""}>${value < 24 ? plural(value, "hour") : plural(value / 24, "day")}</option>`).join("");
  return post(
    session,
    LIMIT_PATH,
    `${hidden}<label class="ulim"><span class="mu">At its limit for</span><select name="hours" aria-label="How long ${escapeHtml(label)} is at its limit">${options}</select></label><button class="btn gh sm" type="submit">Mark</button>`,
    ' class="ulim" data-once',
  );
}

/** The Agents page's first section: one row per connected account with what it has done. */
export function usageSection(accounts: readonly { login: string; label: string; usage: AccountUsage }[], now: Date): string {
  const rows = accounts
    .map(
      (account) =>
        `<div class="r t us">${face(account.label, false, true)}<div class="bx"><div class="tt el">${escapeHtml(account.label)} <span class="mu">for ${escapeHtml(account.login)}</span></div>` +
        `${usageLines(account.usage, now)}</div>${usageBars(account.usage)}</div>`,
    )
    .join("");
  return section("Claude accounts", rows || emptyRow("No Claude account is connected."), { count: accounts.length, link: `<a href="/settings/accounts">Starting agents</a>` });
}
