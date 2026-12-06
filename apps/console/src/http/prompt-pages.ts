/**
 * What every page that speaks of an account's saved prompt shares (#6986):
 * the control that copies it, where the task is made, and the id of an
 * account's row on Starting agents. A leaf, importing no other page, so
 * Needs you (card-pages.ts) and Starting agents (start-pages.ts) both read it
 * without a cycle.
 */

import { TASK_PROMPT } from "../starts.js";
import { escapeHtml, icon } from "./pages.js";

/** The id of an account's row on Starting agents, so a warning elsewhere can link to it. */
export const accountAnchor = (account: { githubId: number; label: string }) => `account-${account.githubId}-${account.label.replace(/[^A-Za-z0-9]+/g, "-")}`;

/** Where a person makes the scheduled task, in their own Claude account. */
export const TASKS_URL = "https://claude.ai/code/routines";

/** The one control that copies the saved prompt: on the prompt's heading, and on every row that says an account's prompt is out of date. */
export const copyPrompt = (extra = "") =>
  `<button class="ib cp${extra}" type="button" data-copy="${escapeHtml(TASK_PROMPT)}" aria-label="Copy the prompt" title="Copy the prompt">${icon("copy")}</button>`;
