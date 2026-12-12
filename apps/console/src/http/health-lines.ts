/**
 * What the console knows of itself, as Health › Overview shows it (#7183):
 * one line each for its release, its database, its backups, its copy of
 * GitHub, its App, the manager, Sentry, the provider keys, the speed data and
 * the signed-in sessions. Each line is data (web/routes.ts `HealthLine`) with
 * every word written here, so the React page types none.
 */

import { BACKUP_LATE_HOURS } from "../backup.js";
import { egressSummary, type EgressDay, type EgressTop } from "../db-egress.js";
import type { Granted } from "../github-app.js";
import { FULL_COPY_HOURS, type CopyState } from "../github-copy.js";
import type { Loaded } from "../github.js";
import { MONTHLY_CAP_USD, type MonthSpend } from "../manager/spend.js";
import { keyMissing, keyNotStored, type Source, type SpeedRead } from "../speed.js";
import type { HealthLine, LineAction, StatusSymbol } from "../../web/routes.js";
import { agoInline, writtenDate } from "./pages.js";
import { count } from "./text.js";

/** A line, with what it may add: a link on its value, a meter, its presses. */
export const healthLine = (
  symbol: StatusSymbol,
  word: string,
  label: string,
  value: string,
  { href = null, meter = null, actions = [] }: { href?: string | null; meter?: HealthLine["meter"]; actions?: readonly LineAction[] } = {},
): HealthLine => ({ symbol, word, label, value, href, meter, actions });

/** The worst of the lines' symbols, as the console's own state: red, then amber, else green. */
export function worstOf(lines: readonly HealthLine[]): { symbol: StatusSymbol; word: string } {
  if (lines.some((line) => line.symbol === "bad")) return { symbol: "bad", word: "A line needs a look" };
  if (lines.some((line) => line.symbol === "wt")) return { symbol: "wt", word: "A line needs a look" };
  return { symbol: "ok", word: "Running" };
}

export const shortSha = (sha: string) => (/^[0-9a-f]{40}$/.test(sha) ? sha.slice(0, 7) : sha);

/** The newest backup, late when it is older than a day and a half. */
export function backupLine(lastBackup: Date | null | "off", now: Date): HealthLine {
  if (lastBackup === "off") return healthLine("idle", "Off", "Last backup", "Off on this machine");
  if (!lastBackup) return healthLine("wt", "None yet", "Last backup", "None yet");
  const late = now.getTime() - lastBackup.getTime() > BACKUP_LATE_HOURS * 3_600_000;
  return late ? healthLine("bad", "Late", "Last backup", writtenDate(lastBackup)) : healthLine("ok", "Made", "Last backup", writtenDate(lastBackup));
}

/**
 * "Database egress" (#7776): what the console read from its database today, yesterday and on average, counted on its
 * own side (db-egress.ts). Amber at 150 MB a day, red past the free plan's share of a day, so it never surprises anyone again.
 */
export function egressLine(days: readonly EgressDay[], top: readonly EgressTop[], now: Date): HealthLine {
  const { state, value } = egressSummary(days, top, now);
  if (state === "none") return healthLine("idle", "Not counted yet", "Database egress", value);
  if (state === "over") return healthLine("bad", "Over the free plan", "Database egress", value);
  if (state === "warn") return healthLine("wt", "High", "Database egress", value);
  return healthLine("ok", "Under the line", "Database egress", value);
}

export type ManagerHealth = { on: false; blocked: string | null } | ({ on: true; blocked: string | null } & MonthSpend);

/** The manager's spend against its cap, or why it is off. A refused read while a key is held is said beside the spend. */
export function managerLine(manager: ManagerHealth): HealthLine {
  if (!manager.on) {
    return manager.blocked ? healthLine("bad", "Can't read key", "Manager", `Off: ${manager.blocked}`) : healthLine("idle", "Off", "Manager", "Off (no key stored)");
  }
  // Whole cents rounded down by Postgres from the exact sum: $39.999 reads $39.99, never a $40.00 that is not yet the cap.
  const dollars = `${Math.floor(manager.spentCents / 100)}.${String(manager.spentCents % 100).padStart(2, "0")}`;
  const spent = `$${dollars} of $${MONTHLY_CAP_USD} this month · ${count(manager.calls)} ${manager.calls === 1 ? "call" : "calls"}`;
  const refused = manager.blocked ? `. Can't re-read the key, still using the one read before: ${manager.blocked}` : "";
  const meter = { used: manager.spentCents, of: MONTHLY_CAP_USD * 100, said: `$${dollars} of the $${MONTHLY_CAP_USD} monthly cap spent` };
  if (manager.spentUsd >= MONTHLY_CAP_USD) return healthLine("wt", "At the cap", "Manager", `At the cap: ${spent}${refused}`, { meter });
  return manager.blocked ? healthLine("wt", "Can't re-read key", "Manager", spent + refused, { meter }) : healthLine("ok", "On", "Manager", spent, { meter });
}

const SPEED_SOURCE = { api: "API (Sentry)", web: "Web (Vercel)", members: "Members (Sentry)" } as const;
/** The key each read uses: what members wait for is read with the API's Sentry key (#7464). */
const SPEED_KEY = { api: "api", web: "web", members: "api" } as const;
/** A pass every five minutes; three missed in a row is behind. */
const SPEED_BEHIND_MS = 15 * 60_000 + 60_000;

/**
 * "Speed data" (#7111): per source, its last good read, or why it is not reading: a key not stored (by name) or the
 * provider's refusal. Red when a source is failing, amber when one is behind, grey while a key is not stored (as the
 * manager's missing key is, so it never turns the console amber by itself), green when all read. What members wait for
 * (#7464) is its own read with the API's key, so a key that can't read the browser's or phone's project shows here. A source whose key
 * is missing (not stored, or Secret Manager would not give it) carries `connect`'s presses (the owner's "Connect
 * Vercel", #7401), so the line has something to press.
 */
export function speedDataLine(reads: readonly SpeedRead[], now: Date, connect: (source: Source) => readonly LineAction[] = () => []): HealthLine {
  if (!reads.length) return healthLine("idle", "Not read yet", "Speed data", "Not read yet");
  const RANK = { ok: 0, idle: 1, wt: 2, bad: 3 } as const;
  let worst: keyof typeof RANK = "ok";
  const worse = (kind: keyof typeof RANK) => {
    if (RANK[kind] > RANK[worst]) worst = kind;
  };
  const actions: LineAction[] = [];
  const press = (source: keyof typeof SPEED_KEY) => {
    for (const action of connect(SPEED_KEY[source])) if (!actions.some((one) => one.href === action.href)) actions.push(action);
  };
  const parts = (["api", "web", "members"] as const).map((source) => {
    const mine = reads.filter((read) => read.source === source);
    const unstored = (read: SpeedRead) => keyNotStored(read.reason);
    const missing = mine.find((read) => !read.ok && unstored(read));
    const failing = mine.find((read) => !read.ok && !unstored(read));
    if (failing) {
      worse("bad");
      if (keyMissing(failing.reason)) press(source);
      return `${SPEED_SOURCE[source]} failing in ${failing.env}: ${failing.reason ?? ""}`;
    }
    if (missing) {
      worse("idle");
      press(source);
      return `${SPEED_SOURCE[source]} not reading: ${(missing.reason ?? "").replace(/ not stored$/, "")} not stored`;
    }
    if (!mine.length) {
      worse("idle");
      return `${SPEED_SOURCE[source]} not read yet`;
    }
    const oldest = mine.reduce((a, b) => (a.at < b.at ? a : b));
    const behind = now.getTime() - oldest.at.getTime() > SPEED_BEHIND_MS;
    if (behind) worse("wt");
    return `${SPEED_SOURCE[source]} ${behind ? "behind, " : ""}read ${agoInline(oldest.at, now)}`;
  });
  const WORD = { ok: "Current", idle: "Not reading", wt: "Behind", bad: "Failing" } as const;
  return healthLine(worst, WORD[worst], "Speed data", parts.join(" · "), { actions });
}

/** A pass reads them every five minutes; three missed in a row is behind. */
const PULLS_BEHIND_MINUTES = 20;

/** The console's copy of GitHub: whether it exists, how current it is, and when GitHub last called. */
export function copyLines(copy: CopyState | null, now: Date, blocked: string | null = null): HealthLine[] {
  if (!copy) return [blocked ? healthLine("bad", "Can't connect", "GitHub copy", `Can't connect: ${blocked}`) : healthLine("idle", "Not connected", "GitHub copy", "Not connected")];
  const held = `${copy.items.toLocaleString("en-US")} issues and pull requests`;
  const read = copy.lastReadAt ? `, read ${agoInline(copy.lastReadAt, now)}` : "";
  // An error no good read has cleared: something is not being kept, and the reason is the console's own wording.
  // (A catch-up read leaves a failed whole copy's error in place, with its own moment.)
  const failing = copy.lastError !== null && copy.lastErrorAt !== null && (!copy.lastReadAt || copy.lastErrorAt >= copy.lastReadAt);
  // Twice the daily interval with no whole copy.
  const overdue = copy.fullCopyAt !== null && now.getTime() - copy.fullCopyAt.getTime() > 2 * FULL_COPY_HOURS * 3_600_000;
  const state = failing
    ? healthLine("bad", "Failing", "GitHub copy", `Failing: ${copy.lastError ?? ""} Holding ${held}${read}`)
    : !copy.fullCopyAt
      ? healthLine("run", "Copying", "GitHub copy", `First copy under way, ${held} so far`)
      : overdue
        ? healthLine("bad", "Behind", "GitHub copy", `Behind: ${held}${read}`)
        : healthLine("ok", "Current", "GitHub copy", `${held}${read}`);
  const delivery = copy.lastDeliveryAt
    ? healthLine("ok", "Received", "Last GitHub delivery", writtenDate(copy.lastDeliveryAt))
    : healthLine("wt", "None yet", "Last GitHub delivery", "None yet");
  // Checks, reviews and the merge queue are read by themselves (src/github-pulls.ts), so they fail by themselves.
  const pullsRead = copy.pullsReadAt ? `read ${agoInline(copy.pullsReadAt, now)}` : "not read yet";
  const pulls =
    copy.pullsError !== null
      ? healthLine("bad", "Failing", "Pull request details", `Failing: ${copy.pullsError} Last ${pullsRead}`)
      : copy.pullsReadAt && now.getTime() - copy.pullsReadAt.getTime() > PULLS_BEHIND_MINUTES * 60_000
        ? healthLine("wt", "Behind", "Pull request details", `Behind: last ${pullsRead}`)
        : copy.pullsReadAt
          ? healthLine("ok", "Current", "Pull request details", `Checks, reviews and the merge queue, ${pullsRead}`)
          : healthLine("idle", "Not read yet", "Pull request details", "Not read yet");
  return [state, pulls, delivery];
}

/** What the console's App may do on GitHub, by GitHub's own account: this is what decides whether an issue can be filed from the console. */
export function grantedLine(granted: Granted | null): HealthLine {
  if (!granted) return healthLine("wt", "Not known", "GitHub App", "GitHub has not said what it may do");
  return granted.issues === "write"
    ? healthLine("ok", "Allowed", "GitHub App", "Reads the repository, writes issues")
    : healthLine("wt", "Read only", "GitHub App", "Reads the repository. Not allowed to write issues");
}

/** When the page's GitHub data was read, and whether the newest read failed. */
export function syncedWords(loaded: Loaded<unknown>): string {
  const when = loaded.syncedAt ? `Last synced ${writtenDate(loaded.syncedAt)}` : "Last synced: never";
  return loaded.problem ? `${when}. GitHub could not be read just now: ${loaded.problem}.` : when;
}
