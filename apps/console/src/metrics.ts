/**
 * The Metrics page's numbers (#7185, step 11 of #7174): one funnel and one
 * usage chart, for a period of 7, 14 or 30 days and one account or all.
 *
 * The funnel counts each plan posted in the period once, followed along its
 * journey (journeys.ts) to the furthest it got, whatever account did each
 * part (facts.ts `FUNNEL_STEPS`). A rebuild is the same plan, because its
 * journey holds every build, and a "Part of" or stacked pull request counts
 * as Opened, because the journey ties all three. Under each step is where
 * the plans that got no further went: the journey's own word for where it
 * stands or why it stopped, an open pull request's state (facts.ts
 * `pullNow`), and for one that ended without a pull request, why.
 *
 * An account's funnel holds the plans it posted and the plans it ran a build
 * of, each still once. Usage is hours at work and starts by day, per
 * account, as the Agents page counts them (usage.ts), over the period.
 */

import type { MetricPeriod, MetricsData, MetricsDrop, MetricsPlan } from "../web/routes.js";
import type { Db } from "./db.js";
import { dayStartsFor } from "./day.js";
import { ENDED_WHY_WORD, FUNNEL_STEP_WORD, FUNNEL_STEPS, JOURNEY_END_WORD, PULL_NOW_WORD, pullNow, pullStateOf, type FunnelStep, type PullNow } from "./facts.js";
import { journeysPosted, type PostedJourney } from "./journeys.js";
import { failureWords } from "./starts.js";
import { accountUsage } from "./usage.js";
import { FACT_COLUMNS, factsOf, hrefOf, type FactRecord } from "./work.js";

/** What the funnel reads for a period, before an account is picked: the server keeps it a while for every account. */
export interface FunnelFacts {
  journeys: PostedJourney[];
  titles: ReadonlyMap<number, string>;
  /** Where each open pull request a journey holds stands now. */
  pulls: ReadonlyMap<number, PullNow>;
}

/** Reads every journey posted in the `days` up to `now`, its issue's title, and the state of each open pull request among them. */
export async function readFunnel(db: Db, days: MetricPeriod, now: Date): Promise<FunnelFacts> {
  const since = dayStartsFor(now, days)[0] as Date;
  const journeys = await journeysPosted(db, since, now);
  const issues = [...new Set(journeys.map((journey) => journey.issue))];
  const open = [...new Set(journeys.flatMap((journey) => journey.pulls.filter((pull) => pull.state === "open" || pull.state === "draft").map((pull) => pull.number)))];
  const [titles, pulls] = await Promise.all([
    issues.length ? db.query<{ number: number; title: string }>("select number, title from console.github_items where number = any($1::int[])", [issues]) : { rows: [] },
    open.length
      ? db.query<FactRecord & { number: number; state: string; draft: boolean; merged_at: Date | string | null }>(
          `select i.number, i.state, i.draft, i.merged_at, ${FACT_COLUMNS} from console.github_items i left join console.github_pulls p on p.number = i.number where i.number = any($1::int[])`,
          [open],
        )
      : { rows: [] },
  ]);
  return {
    journeys,
    titles: new Map(titles.rows.map((row) => [row.number, row.title])),
    pulls: new Map(pulls.rows.map((row) => [row.number, pullNow({ state: pullStateOf(row), facts: factsOf(row) }).state])),
  };
}

/** True for a plan an account posted or ran a build of: the plans its funnel holds. */
export const touchedBy = (journey: PostedJourney, account: string) => journey.postedBy === account || journey.builds.some((build) => build.account === account);

/**
 * The furthest step a plan got to, as an index into `FUNNEL_STEPS`. Each step holds every plan past it. Built is a
 * build that began: one Anthropic refused, one still waiting on Anthropic, or one given back unpicked never did.
 */
export function reachOf(journey: PostedJourney): number {
  if (journey.mergedAt) return 4;
  if (journey.openedAt) return 3;
  if (journey.builds.some((build) => build.outcome === "started")) return 2;
  return journey.approvedAt ? 1 : 0;
}

/** Where a plan that got no further stands, or why it stopped, as a key and its words. */
export function dropOf(journey: PostedJourney, pulls: ReadonlyMap<number, PullNow>): { key: string; word: string } {
  if (journey.end === "ended_without_pull") {
    const ended = JOURNEY_END_WORD.ended_without_pull;
    if (journey.pulls.length) return { key: "ended_without_pull:closed", word: `${ended}: ${ENDED_WHY_WORD.closed}` };
    const reason = journey.builds.at(-1)?.reason ?? null;
    if (reason) return { key: `ended_without_pull:${reason}`, word: `${ended}: ${failureWords(reason)}` };
    return { key: "ended_without_pull:finished", word: `${ended}: ${ENDED_WHY_WORD.finished}` };
  }
  if (!journey.end && journey.stage === "pull_open") {
    // The newest pull request still open says where the plan stands.
    const open = journey.pulls.filter((pull) => pull.state === "open" || pull.state === "draft").at(-1);
    const kept: PullNow = open?.state === "draft" ? "draft" : "open";
    // The copy may already say merged or closed while the journey is a few seconds behind it: until it catches up, the plan stands where its journey says.
    const now = open ? pulls.get(open.number) : undefined;
    const state: PullNow = now && now !== "merged" && now !== "closed" ? now : kept;
    return { key: `pull:${state}`, word: PULL_NOW_WORD[state] };
  }
  return { key: journey.end ?? journey.stage, word: journey.word };
}

/**
 * The funnel for one account, or for all with none named: each step's count,
 * and under it where the plans that went no further went, most first, each
 * with its plans, newest first. No plan in the period draws no funnel.
 */
export function funnelOf(facts: FunnelFacts, account: string | null): MetricsData["steps"] {
  const journeys = account ? facts.journeys.filter((journey) => touchedBy(journey, account)) : facts.journeys;
  if (!journeys.length) return [];
  const reach = journeys.map((journey) => ({ journey, at: reachOf(journey) }));
  return FUNNEL_STEPS.map((step: FunnelStep, index) => {
    const here = reach.filter((one) => one.at >= index);
    const drops = new Map<string, { word: string; plans: MetricsPlan[] }>();
    if (index < FUNNEL_STEPS.length - 1) {
      for (const { journey } of here.filter((one) => one.at === index).reverse()) {
        const drop = dropOf(journey, facts.pulls);
        const found = drops.get(drop.key) ?? { word: drop.word, plans: [] };
        found.plans.push({ plan: journey.planId, issue: journey.issue, title: facts.titles.get(journey.issue) ?? null, word: journey.word, href: hrefOf({ isPull: false, number: journey.issue }) });
        drops.set(drop.key, found);
      }
    }
    const listed: MetricsDrop[] = [...drops].map(([key, drop]) => ({ key: `${step}.${key}`, word: drop.word, plans: drop.plans }));
    listed.sort((a, b) => b.plans.length - a.plans.length || a.word.localeCompare(b.word));
    return { key: step, word: FUNNEL_STEP_WORD[step], count: here.length, drops: listed };
  });
}

/** A day as the tracker writes it (2026-12-04), as a chart says it: "December 4". */
export const dayLabel = (day: string) => new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`));

/**
 * Hours at work and starts, by day and account, for the `days` up to `now`
 * (usage.ts `accountUsage`, over the wider window). Accounts are named by
 * their connection's name, the name the filter and a build's journey use.
 */
export async function readUsage(db: Db, days: MetricPeriod, now: Date): Promise<MetricsData["usage"]> {
  const usage = [...(await accountUsage(db, now, days)).values()];
  const shown = usage.filter((account) => account.days.some((day) => day.hours > 0 || day.starts > 0));
  const series = [...new Set(shown.map((account) => account.label))].sort((a, b) => a.localeCompare(b));
  if (!series.length) return { series: [], points: [] };
  const points = (shown[0]?.days ?? []).map((_, index) => {
    const hours: Record<string, number> = {};
    const starts: Record<string, number> = {};
    for (const account of shown) {
      const day = account.days[index];
      if (!day) continue;
      hours[account.label] = Math.round(((hours[account.label] ?? 0) + day.hours) * 10) / 10;
      starts[account.label] = (starts[account.label] ?? 0) + day.starts;
    }
    return { label: dayLabel(shown[0]?.days[index]?.day ?? ""), hours, starts };
  });
  return { series, points };
}

/** The usage chart for one account, or for all with none named. */
export function usageFor(usage: MetricsData["usage"], account: string | null): MetricsData["usage"] {
  if (!account) return usage;
  if (!usage.series.includes(account)) return { series: [], points: [] };
  const only = (values: Readonly<Record<string, number>>) => ({ [account]: values[account] ?? 0 });
  return { series: [account], points: usage.points.map((point) => ({ label: point.label, hours: only(point.hours), starts: only(point.starts) })) };
}

/** Every account the period saw: one that posted a plan, ran a build, or worked. The filter offers these. */
export function accountsIn(facts: FunnelFacts, usage: MetricsData["usage"]): string[] {
  const names = new Set<string>(usage.series);
  for (const journey of facts.journeys) {
    names.add(journey.postedBy);
    for (const build of journey.builds) names.add(build.account);
  }
  return [...names].filter(Boolean).sort((a, b) => a.localeCompare(b));
}
