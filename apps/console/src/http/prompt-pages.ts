/**
 * What every page that speaks of an account's saved prompt, or of what an
 * account needs of its person, shares (#6986, #6879): the control that
 * copies the prompt, the symbol and word for each flag, and the id of an
 * account's row on Starting agents. A leaf, importing no other page, so
 * Inbox (card-pages.ts) and Starting agents (start-pages.ts) both read it
 * without a cycle.
 */

import type { AccountFlagKind } from "../facts.js";
import { TASK_PROMPT, type AccountFlag } from "../starts.js";
import { escapeHtml, icon, status, type Symbol } from "./pages.js";

/** The id of an account's row on Starting agents, so a warning elsewhere can link to it. */
export const accountAnchor = (account: { githubId: number; label: string }) => `account-${account.githubId}-${account.label.replace(/[^A-Za-z0-9]+/g, "-")}`;


/** The one control that copies the saved prompt: on the prompt's heading, and on every row that says an account's prompt is out of date. */
export const copyPrompt = (extra = "") =>
  `<button class="ib cp${extra}" type="button" data-copy="${escapeHtml(TASK_PROMPT)}" aria-label="Copy the prompt" title="Copy the prompt">${icon("copy")}</button>`;

/** The one symbol and word for what an account needs (facts.ts `accountFlag`, starts.ts `accountNeeds`), on its Starting agents row (no longer in the Inbox, #7180). */
const FLAG_STATUS: Record<AccountFlagKind, [Symbol, string]> = {
  no_address: ["off", "No start address"],
  signed_out: ["wt", "Signed out"],
  start_refused: ["wt", "Start refused"],
  silent: ["wt", "Not picking up starts"],
  prompt: ["wt", "Out of date"],
};
export const flagStatus = (flag: Pick<AccountFlag, "kind">) => status(FLAG_STATUS[flag.kind][0], FLAG_STATUS[flag.kind][1]);
