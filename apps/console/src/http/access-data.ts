/**
 * Health › Access (#7600): what agents could not reach and went on without, one row per missing thing however many
 * accounts hit it (gaps.ts `gapGroups`), each with where it is put right and Granted for whoever may grant it. A missing
 * thing any agent was stopped by is not here: it waits on each person with a report of it, on Work's Needs you
 * (work-data.ts `waitsOf`). No badge counts these rows.
 *
 * Pure: the server reads the open gaps (server.ts), so a spec can hand it any.
 */

import { gapGroups, stoppedKeys, type Gap } from "../gaps.js";
import type { Person } from "../home.js";
import type { AccessData } from "../../web/routes.js";
import { gapRowWords } from "./work-data.js";

/** `GET /health/access.json`: the groups no report of which stopped an agent, newest report first. */
export function accessData(gaps: readonly Gap[], reader: Pick<Person, "githubId" | "owner">, now: Date): AccessData {
  const stopped = stoppedKeys(gaps);
  return {
    rows: gapGroups(gaps)
      .filter((group) => !stopped.has(group.key))
      .map((group) => {
        const said = gapRowWords(group, reader, now);
        return { key: group.key, title: said.title, detail: said.detail, place: said.place, href: said.href, grant: said.grant };
      }),
    empty: "Every agent reached what it asked for.",
  };
}
