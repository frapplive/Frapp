/**
 * Health › Access (#7600): what agents could not reach and went on without, one row per missing thing however many
 * accounts hit it (gaps.ts `gapGroups`), each with where it is put right and Granted for whoever may grant it. A missing
 * thing that stopped an agent is not here: it waits on a person, on Work's Needs you (work-data.ts `waitRows`). No badge
 * counts these rows.
 *
 * Pure: the server reads the open gaps (server.ts), so a spec can hand it any.
 */

import { fixPlace, gapGroups, mayGrant, type Gap } from "../gaps.js";
import type { Person } from "../home.js";
import { hrefOf } from "../work.js";
import type { AccessData } from "../../web/routes.js";
import { agoInline } from "./pages.js";
import { count } from "./text.js";

/** `GET /health/access.json`: the groups every report of which went on without the thing, newest report first. */
export function accessData(gaps: readonly Gap[], reader: Pick<Person, "githubId" | "owner">, now: Date): AccessData {
  return {
    rows: gapGroups(gaps)
      .filter((group) => !group.stopped)
      .map((group) => {
        const newest = group.gaps[0] as Gap;
        return {
          key: group.key,
          title: `Cannot reach ${group.what}`,
          detail: [
            group.accounts.length === 1 ? (group.accounts[0] as string) : `${count(group.accounts.length)} accounts hit it`,
            group.kind,
            `Needed for: ${newest.neededFor}`,
            group.reports > 1 ? `${count(group.reports)} reports, the newest ${agoInline(group.lastAt, now)}` : agoInline(group.lastAt, now),
          ].join(" · "),
          place: fixPlace(group.kind),
          href: newest.issue !== null ? hrefOf({ isPull: false, number: newest.issue }) : null,
          grant: group.gaps.filter((one) => mayGrant(one, reader)).map((one) => one.id),
        };
      }),
    empty: "Every agent reached what it asked for.",
  };
}
