/**
 * Settings' read (#7405): what web/pages/settings.tsx draws, worked out here so every word is the server's. The
 * session, who can sign in, the agents' two pages, and the forms only the owner saves: the stuck rule's times
 * (settings.ts, stalls.ts), how many agents run at once (queue.ts), and pacing with the meter's stop lines (pacing.ts).
 */

import type { ConsoleConfig } from "../config.js";
import { clock } from "../day.js";
import { clockOf, EVERY_DAY, scheduleWords } from "../job-list.js";
import type { JobState } from "../jobs.js";
import { START_WORD } from "../facts.js";
import type { Session } from "../sessions.js";
import { AT_A_TIME_LEAST, AT_A_TIME_MOST, HOURS_LEAST, HOURS_MOST, METER_STOP_LEAST, METER_STOP_MOST, type MeterStops, type StallSettings } from "../settings.js";
import { FAMILY_WORD, READ_FAMILIES, switchField, switchKey } from "../tool-switches.js";
import { ACCOUNTS_PATH, GATEWAY_PATH, PACING_SETTINGS_PATH, QUEUE_SETTINGS_PATH, READS_SETTINGS_PATH, STALL_SETTINGS_PATH, WORK_PATH, type SettingsData, type SettingsJob } from "../../web/routes.js";
import { ago, writtenDate } from "./pages.js";

export interface SettingsInput {
  session: Pick<Session, "login" | "expiresAt">;
  config: Pick<ConsoleConfig, "allowlist">;
  /** How many Claude accounts are connected, and how many an agent can be started in. */
  connections: number;
  startable: number;
  stalls: StallSettings;
  atATime: number;
  pacing: MeterStops & { keepRoom: boolean };
  /** The read tools switched off, as tool-switches.ts `switchKey`s. */
  readsOff: ReadonlySet<string>;
  /** The scheduled jobs (jobs.ts `readJobs`). */
  jobs: readonly JobState[];
  owner: boolean;
  now: Date;
}

const RUN_WORDS: Record<NonNullable<JobState["lastRun"]>["state"], string> = { running: "Running", done: "Done", stopped: "Stopped", retried: "Put back in line" };

/** One job as Settings › Jobs draws it (#7584). */
export function jobRow(job: JobState, now: Date): SettingsJob {
  const run = job.lastRun;
  return {
    slug: job.slug,
    name: job.name,
    does: job.does,
    enabled: job.enabled,
    weekdays: job.schedule.weekdays.length ? job.schedule.weekdays : EVERY_DAY,
    at: clockOf(job.schedule.atMinute),
    when: job.enabled ? `${scheduleWords(job.schedule)} New York time${job.next ? ` · next ${clock(job.next)}` : ""}` : "Off",
    lastRun: run
      ? {
          words: `${RUN_WORDS[run.state]} · ${ago(run.at, now)} in ${run.account}`,
          // A run still going is on Work; one that ended is read in its session.
          href: run.state === "running" || run.state === "retried" ? WORK_PATH : run.sessionUrl,
          outside: run.state !== "running" && run.state !== "retried" && run.sessionUrl !== null,
        }
      : null,
    note: job.waiting ? `A run waits in the start queue${job.waiting.reason ? `: ${job.waiting.reason}` : "."}` : job.note,
  };
}

const accounts = (n: number, what: string) => `${n} Claude ${n === 1 ? "account" : "accounts"} ${what}`;

/** What each read family reads, for its switch's note. */
const FAMILY_READS = {
  sentry: "sentry_error, sentry_events, sentry_event and sentry_usage: one Sentry error with its stack, its events, an event's breadcrumbs (screens, taps, network host and path, console lines) and its device, OS and app version, and Sentry's volume.",
  analytics: "analytics_query: PostHog's event counts by day.",
  records: "console_records: the console's audit log, meter readings, starts and slowest queries.",
} as const;

export function settingsData({ session, config, connections, startable, stalls, atATime, pacing, readsOff, jobs, owner, now }: SettingsInput): SettingsData {
  const stop = (name: string, label: string, value: number, note: string) => ({ name, label, value, least: METER_STOP_LEAST, most: METER_STOP_MOST, note });
  const hours = (name: string, label: string, value: number, note: string) => ({ name, label, value, least: HOURS_LEAST, most: HOURS_MOST, note });
  return {
    session: { login: session.login, ends: writtenDate(session.expiresAt) },
    people: config.allowlist.map((account) => account.login),
    agents: [
      { key: "gateway", title: "MCP gateway", detail: accounts(connections, "connected"), href: GATEWAY_PATH },
      { key: "accounts", title: "Starting agents", detail: accounts(startable, "can be started"), href: ACCOUNTS_PATH },
    ],
    forms: [
      {
        id: "stalls",
        title: START_WORD.stuck,
        path: STALL_SETTINGS_PATH,
        fields: [
          hours("flag_hours", "Flag after, in hours", stalls.flagHours, "An issue in progress or in review with no activity this long is stuck: it is a row of Work's Needs you, with its fix. The Agents page calls a session stuck after the same time."),
          hours("release_hours", "Release after, in hours", stalls.releaseHours, "Still stuck this long, it goes back on the board with a comment naming its branch and pull request. Nothing is closed or deleted."),
        ],
        readOnly: "Only the owner changes these.",
      },
      {
        id: "queue",
        title: "Start queue",
        path: QUEUE_SETTINGS_PATH,
        fields: [
          {
            name: "at_a_time",
            label: "At a time",
            value: atATime,
            least: AT_A_TIME_LEAST,
            most: AT_A_TIME_MOST,
            note: "How many plans, builds, answers and investigations run at once across every account. Every other one waits in line and starts on its own when one finishes. A fix (Fix conflicts, Fix checks) never waits for a slot, since what is stacked on its pull request waits on it. The hour's limit of each account still applies.",
          },
        ],
        readOnly: "Only the owner changes this.",
      },
      {
        id: "pacing",
        title: "Pacing",
        path: PACING_SETTINGS_PATH,
        fields: [
          {
            name: "keep_room",
            label: "Keep room for running agents to finish",
            value: pacing.keepRoom ? 1 : 0,
            least: 0,
            most: 1,
            choices: [
              { value: 1, label: "On" },
              { value: 0, label: "Off" },
            ],
            note: "On, a start goes only to an account whose 5-hour window has room for it and for what its running agents still need until the reset. With no room anywhere it waits in line; Start now starts it anyway.",
          },
          stop("stop_session", "Start nothing past, 5-hour window", pacing.session, "Percent of an account's 5-hour window. Pacing keeps what is used, still needed and the new start's use under it."),
          stop("stop_weekly", "Start nothing past, week", pacing.weekly, "Percent of an account's week. Past it, starts go to the next account."),
        ],
        readOnly: "Only the owner changes these.",
      },
      {
        id: "reads",
        title: "Read tools",
        path: READS_SETTINGS_PATH,
        // One switch per person and family: every connected account of that person has the family's tools unless it is Off.
        fields: config.allowlist.flatMap((person) =>
          READ_FAMILIES.map((family) => ({
            name: switchField(person.id, family),
            label: `${person.login} · ${FAMILY_WORD[family]}`,
            value: readsOff.has(switchKey(person.id, family)) ? 0 : 1,
            least: 0,
            most: 1,
            choices: [
              { value: 1, label: "On" },
              { value: 0, label: "Off" },
            ],
            note: `Agents in ${person.login}'s Claude accounts read through the console with ${FAMILY_READS[family]} Off, the tools leave their list.`,
          })),
        ),
        readOnly: "Only the owner changes these.",
      },
    ],
    jobs: jobs.map((job) => jobRow(job, now)),
    owner,
  };
}
