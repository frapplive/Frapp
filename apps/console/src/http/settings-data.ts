/**
 * Settings' read (#7405): what web/pages/settings.tsx draws, worked out here so every word is the server's. The
 * session, who can sign in, the agents' two pages, and the two forms only the owner saves: the stuck rule's times
 * (settings.ts, stalls.ts) and how many agents run at once (queue.ts).
 */

import type { ConsoleConfig } from "../config.js";
import { START_WORD } from "../facts.js";
import type { Session } from "../sessions.js";
import { AT_A_TIME_LEAST, AT_A_TIME_MOST, HOURS_LEAST, HOURS_MOST, type StallSettings } from "../settings.js";
import { GATEWAY_PATH, QUEUE_SETTINGS_PATH, STALL_SETTINGS_PATH, type SettingsData } from "../../web/routes.js";
import { writtenDate } from "./pages.js";

/** Starting agents: where an account is set up and managed (#7405). */
export const ACCOUNTS_PATH = "/settings/accounts";

export interface SettingsInput {
  session: Pick<Session, "login" | "expiresAt">;
  config: Pick<ConsoleConfig, "allowlist">;
  /** How many Claude accounts are connected, and how many an agent can be started in. */
  connections: number;
  startable: number;
  stalls: StallSettings;
  atATime: number;
  owner: boolean;
}

const accounts = (n: number, what: string) => `${n} Claude ${n === 1 ? "account" : "accounts"} ${what}`;

export function settingsData({ session, config, connections, startable, stalls, atATime, owner }: SettingsInput): SettingsData {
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
          hours("flag_hours", "Flag after, in hours", stalls.flagHours, "An issue in progress or in review with no activity this long is stuck: it is listed on the Roadmap's Stuck list. The Agents page calls a session stuck after the same time."),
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
    ],
    owner,
  };
}
