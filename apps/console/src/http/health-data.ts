/**
 * Health › Overview, Uptime and Deploys as the React pages read them (#7183,
 * #7184; web/routes.ts `HealthData`, `UptimeData`, `DeploysData`): every
 * word, symbol and address is written here.
 */

import { accountState, type AccountFacts } from "../facts.js";
import { commitUrl, githubUrl, type Deploy, type DeployState, type Loaded, type RepoHealth } from "../github.js";
import type { InvestigateView } from "../investigate-view.js";
import { ACCOUNT_SYMBOL, meterOf, rowWords, type AccountFacts as RowFacts } from "../health.js";
import { stripDays, type ChipState, type UptimeRow } from "../uptime.js";
import { UPTIME_PATH, type DeploysData, type HealthData, type HealthLine, type IncidentAction, type LineAction, type StatusSymbol, type UptimeData } from "../../web/routes.js";
import { dayWord, upClass, upShare } from "./charts.js";
import { healthLine, shortSha, syncedWords, worstOf } from "./health-lines.js";
import { ago, agoInline, findingHref } from "./pages.js";
import { count } from "./text.js";

/** The symbol and word each domain state draws (pages.ts `status` kinds). */
const DOMAIN: Record<ChipState, { symbol: StatusSymbol; word: string }> = {
  up: { symbol: "ok", word: "Up" },
  warn: { symbol: "wt", word: "Slow or missed a check" },
  down: { symbol: "bad", word: "Down" },
  none: { symbol: "idle", word: "No data yet" },
  access: { symbol: "hand", word: "Needs access" },
};

const latestMs = (row: UptimeRow) => (row.latest && row.latest.status !== null && row.chip !== "access" ? `${count(row.latest.ms)} ms` : null);

const cadence = (every: number) => (every === 1 ? "Every minute" : `Every ${every} minutes`);

/** What a target's rule needs said on each of its cells. */
const NOTE: Record<string, string> = {
  "behind-wall": "Vercel's sign-in wall answering counts as up",
  serving: "Read from Google Cloud: the latest revision is ready and serving. The service is never sent a request",
};

/** The anchor a domain's row has on Uptime. */
export const uptimeHref = (key: string) => `${UPTIME_PATH}#uptime-${key}`;

/** `GET /health/uptime.json`: each domain's state, its 30 days, its share up and its newest round trip. `grantIssue` is where a row that needs access is put right. */
export function uptimeData(rows: readonly UptimeRow[], now: Date, grantIssue: number): UptimeData {
  const days = stripDays(now);
  const fix: LineAction = { label: "Set up", href: githubUrl(grantIssue), outside: true };
  return {
    rows: rows.map((row) => {
      const note = NOTE[row.target.rule] ?? null;
      return {
        key: row.target.key,
        name: row.target.name,
        cadence: cadence(row.target.every),
        ...DOMAIN[row.chip],
        share: row.share === null ? "No data" : upShare(row.share),
        ms: latestMs(row),
        note,
        fix: row.chip === "access" ? fix : null,
        days: row.days.map((one) => {
          const said = one.checks ? `${dayWord(one.day)}: ${upShare(one.ups / one.checks)} up, ${count(one.checks)} ${one.checks === 1 ? "check" : "checks"}` : `${dayWord(one.day)}: no data`;
          return { day: one.day, level: upClass(one.checks, one.ups), said: note ? `${said}. ${note}` : said };
        }),
      };
    }),
    from: `${days.length} days ago`,
    to: "Today",
  };
}

/** How the checks on main are drawn. */
const CHECKS: Record<NonNullable<RepoHealth["checks"]>["state"], { symbol: StatusSymbol; word: string }> = {
  passing: { symbol: "ok", word: "Passing" },
  failing: { symbol: "bad", word: "Failing" },
  running: { symbol: "run", word: "Running" },
};

/** What an incident's row ends with (#7059), from investigate-view.ts's one rule. */
function investigateOf(view: InvestigateView | undefined, issue: number, owner: boolean): IncidentAction {
  if (!view) return null;
  if (view.kind === "investigate") return { kind: "press" };
  if (view.kind === "investigating") return { kind: "words", words: "Investigating" };
  if (view.kind === "finding") return { kind: "link", label: "Finding ready", href: findingHref(view, issue, owner) };
  return { kind: "words", words: view.words };
}

export interface OverviewFacts {
  /** Whether the reader is the owner, who answers every finding: anyone else's "Finding ready" opens the incident (#7385). */
  owner?: boolean;
  uptime: readonly UptimeRow[];
  repo: Loaded<RepoHealth>;
  incidentsCopied: ReadonlySet<number>;
  investigations: ReadonlyMap<number, NonNullable<InvestigateView>>;
  lines: readonly HealthLine[];
  accounts: readonly (AccountFacts & { label: string; login: string; githubId: number })[];
  /** Each account's usage meter (health.ts `accountFacts`), so a row says what Health › Agents says (#7467 step 3). */
  meters?: Pick<RowFacts, "meters" | "stops">;
  now: Date;
}

/** `GET /health.json` from what the server read. */
export function overviewOf({ uptime, repo, incidentsCopied, investigations, lines, accounts, meters, now, owner = false }: OverviewFacts): HealthData {
  const data = repo.data;
  const checks = data?.checks ? healthLine(CHECKS[data.checks.state].symbol, CHECKS[data.checks.state].word, "Checks on main", `${shortSha(data.checks.sha)} · ${ago(data.checks.at, now)}`) : null;
  return {
    domains: uptime.map((row) => ({ key: row.target.key, name: row.target.name, ...DOMAIN[row.chip], ms: latestMs(row), href: uptimeHref(row.target.key) })),
    incidents: data
      ? data.incidents.map((incident) => {
          const copied = incidentsCopied.has(incident.number);
          const view = copied ? investigations.get(incident.number) : undefined;
          const running = view?.kind === "investigating";
          return {
            number: incident.number,
            title: incident.title,
            href: copied ? `/issues/${incident.number}` : githubUrl(incident.number),
            outside: !copied,
            detail: `Changed ${agoInline(incident.changedAt, now)} · #${incident.number}`,
            symbol: running ? "run" : "bad",
            word: running ? "Investigating" : "Open incident",
            investigate: investigateOf(view, incident.number, owner),
          };
        })
      : null,
    console: { ...worstOf(lines), lines },
    checks,
    // In Health › Agents' words, and listed when it is not Ready or its usage sign-in ended: both need a look.
    accounts: accounts
      .map((account) => {
        const state = accountState(account, now);
        const meter = meterOf(meters?.meters?.get(`${account.githubId}\n${account.label}`) ?? null, now, meters?.stops);
        return { account, state, meter, word: rowWords(state, meter, 0, now) };
      })
      .filter(({ state, meter }) => state.state !== "ready" || meter.state === "stale")
      .map(({ account, state, meter, word }) => ({ label: account.label, person: account.login, symbol: meter.state === "stale" && state.state === "ready" ? "wt" : ACCOUNT_SYMBOL[state.state], word })),
    synced: syncedWords(repo),
    unread: data ? null : "The open incidents and the checks on main are not loaded yet: GitHub has not been read.",
  };
}

/** How each deploy state is drawn. */
const DEPLOY: Record<DeployState, { symbol: StatusSymbol; word: string }> = {
  deployed: { symbol: "ok", word: "Deployed" },
  failed: { symbol: "bad", word: "Failed" },
  deploying: { symbol: "run", word: "Deploying" },
  unknown: { symbol: "idle", word: "State not read" },
};

const deployRow = (deploy: Deploy, now: Date) => ({
  id: String(deploy.id),
  ...DEPLOY[deploy.state],
  sha: shortSha(deploy.sha),
  when: ago(deploy.at, now),
  href: deploy.href,
  // The run on GitHub or the provider's page for it; the commit only when the status named neither.
  label: deploy.href === commitUrl(deploy.sha) ? "Commit" : "Run",
});

/** `GET /health/deploys.json`: Staging and Production, each with its newest deploys and where each one ran, then the commits production does not have. */
export function deploysData(loaded: Loaded<RepoHealth>, now: Date): DeploysData {
  const repo = loaded.data;
  const env = (key: string, name: string, deploys: readonly Deploy[]) => ({ key, name, deploys: deploys.map((deploy) => deployRow(deploy, now)), none: deploys.length ? null : "No deploy found" });
  return {
    envs: repo ? [env("staging", "Staging", repo.stagingRecent), env("production", "Production", repo.productionRecent)] : [],
    waiting: repo && repo.waiting !== null && repo.waiting > 0 ? `${count(repo.waiting)} ${repo.waiting === 1 ? "commit" : "commits"} waiting on main, not in production` : null,
    synced: syncedWords(loaded),
    unread: repo ? null : "The deploys are not loaded yet: GitHub has not been read.",
  };
}
