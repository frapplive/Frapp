/**
 * Connect on Health › Agents (#7467 step 2; Paul, 2026-12-09: "Build on
 * Health › Agents"). An account's own person connects its usage meter from
 * its row: the dialog asks the console to start `claude auth login` for it
 * (begin), which gives the claude.ai link; the person signs in there as that
 * account and pastes the code it shows (finish). The console then reads the
 * account's meter at once (meter.ts), so the row fills in. Disconnect removes
 * the stored sign-in and the last reading. The token is never shown, logged
 * or kept in the database (claude-cli.ts).
 *
 * Test now (step "test") sends the account a test start from its row. Its
 * usage history (GET usage.json) is open to everyone who can read the tab, as
 * the row's meters are.
 *
 * Only the account's own person may act on it: a press on anyone else's
 * account is refused like an unknown one. Every answer is JSON, for the page.
 */

import type { IncomingMessage, ServerResponse } from "node:http";

import { audit } from "../audit.js";
import { CliProblem, type Cli } from "../claude-cli.js";
import type { Db } from "../db.js";
import { meterHistory, readMeters } from "../meter.js";
import { meterStops } from "../settings.js";
import type { Session } from "../sessions.js";
import type { Account } from "../starts.js";
import { METER_CONNECT_PATH, USAGE_HISTORY_PATH, type MeterConnectAnswer, type UsageHistory } from "../../web/routes.js";

export { METER_CONNECT_PATH };

export interface MeterConnectHost {
  db: Db;
  cli: Cli;
  accounts(): Promise<readonly Account[]>;
  requireCsrf(request: IncomingMessage, session: Session): Promise<URLSearchParams>;
  json(response: ServerResponse, status: number, body: MeterConnectAnswer | UsageHistory): void;
  /** Test now (#7467 step 3): a test start in the reader's own account, as Starting agents' Send a test makes. */
  test(account: { githubId: number; label: string }, by: { githubId: number; login: string }): Promise<{ id: number } | { refused: string }>;
  /** The pages are told the account's row changed. */
  changed(): void;
  now(): Date;
}

export function createMeterConnectRoutes(host: MeterConnectHost) {
  return {
    async signedIn(request: IncomingMessage, response: ServerResponse, url: URL, session: Session): Promise<boolean> {
      if (url.pathname === USAGE_HISTORY_PATH && request.method === "GET") {
        const label = url.searchParams.get("label") ?? "";
        // The row's person is its GitHub login (health.ts `agentsData`), which is what the page sends.
        const person = url.searchParams.get("person") ?? "";
        const account = (await host.accounts()).find((one) => one.login === person && one.label === label);
        if (!account) {
          host.json(response, 404, { problem: "No such connected Claude account." });
          return true;
        }
        const [points, stops] = await Promise.all([meterHistory(host.db, account, host.now()), meterStops(host.db)]);
        host.json(response, 200, { label: account.label, points: points.map((one) => ({ at: one.at.toISOString(), session: one.session, weekly: one.weekly })), stops });
        return true;
      }
      if (url.pathname !== METER_CONNECT_PATH || request.method !== "POST") return false;
      const form = await host.requireCsrf(request, session);
      // The reader's own accounts alone: a sign-in is kept for its own person (two people may use one name).
      const label = form.get("label") ?? "";
      const step = form.get("step");
      // A sign-in is kept by its person's id and the account's name (claude-cli.ts configDir), so Disconnect needs no live
      // connection: an account whose connections all ended can still have its stored sign-in removed by its own person.
      const listed = (await host.accounts()).find((one) => one.githubId === session.githubId && one.label === label);
      const account = listed ?? (step === "disconnect" && label ? { githubId: session.githubId, label } : undefined);
      if (!account) {
        host.json(response, 404, { problem: "That is not one of your connected Claude accounts." });
        return true;
      }
      const who = { githubId: session.githubId, login: session.login };
      try {
        if (step === "test") {
          if (!listed) {
            host.json(response, 404, { problem: "That is not one of your connected Claude accounts." });
            return true;
          }
          const tested = await host.test(account, who);
          host.changed();
          host.json(response, "refused" in tested ? 409 : 200, "refused" in tested ? { problem: tested.refused } : { done: true });
        } else if (step === "begin") {
          host.json(response, 200, { link: await host.cli.begin(account) });
        } else if (step === "finish") {
          await host.cli.finish(account, form.get("code") ?? "");
          await audit(host.db, "claude_signed_in", who, { account: account.label });
          // Read at once, so the row shows the meter now rather than at the next round.
          const [read] = await readMeters(host.db, host.cli, [account], host.now(), true);
          // Signed in, but no reading kept: a stale mark (never trusted for starting) still offers the row Reconnect and
          // Disconnect, so the sign-in just stored can be removed from the page.
          if (read?.state !== "room" && read?.state !== "full")
            await host.db.query(
              "insert into console.account_meters (github_id, label, read_at, full_until, limits) values ($1, $2, to_timestamp(0), null, '[]'::jsonb) on conflict (github_id, label) do nothing",
              [account.githubId, account.label],
            );
          host.changed();
          // Who signed in, so a sign-in made as the wrong Claude account is caught on the spot.
          const email = await host.cli.email(account).catch(() => null);
          host.json(response, 200, read?.state === "room" || read?.state === "full" ? { done: true, email } : { done: true, email, problem: `Connected, but the meter did not answer: ${read?.why ?? "no reading came back"}` });
        } else if (step === "disconnect") {
          await host.cli.forget(account);
          await host.db.query("delete from console.account_meters where github_id = $1 and label = $2", [account.githubId, account.label]);
          // Its history goes too: a sign-in as another Claude account under the same label starts a chart of its own.
          await host.db.query("delete from console.account_meter_readings where github_id = $1 and label = $2", [account.githubId, account.label]);
          await audit(host.db, "claude_signed_out", who, { account: account.label });
          host.changed();
          host.json(response, 200, { done: true });
        } else {
          host.json(response, 400, { problem: "Nothing to do." });
        }
      } catch (error) {
        if (!(error instanceof CliProblem)) throw error;
        host.json(response, 409, { problem: error.message });
      }
      return true;
    },
  };
}
