/**
 * `list_errors`: the new errors from Sentry (src/sentry.ts) that Health
 * shows, so the chat that starts agents can see them without a paste. It
 * reads; filing stays a person's press on the row.
 */

import { newErrors, newTodayUnfiled, NEW_DAYS, type SentryError } from "./sentry.js";
import { errorHref } from "./http/error-pages.js";
import { tool, type Tool } from "./tool-kit.js";

/** One error as a tool gives it: the facts, the link to Sentry, and the issue that holds it. */
export const errorOf = (error: SentryError, publicUrl: string) => ({
  short_id: error.shortId,
  title: error.title,
  project: error.project,
  environment: error.environment,
  level: error.level,
  status: error.status,
  first_seen: error.firstSeen.toISOString(),
  last_seen: error.lastSeen.toISOString(),
  new_or_back: error.seenNewAt.toISOString(),
  events: error.events,
  people: error.users,
  sentry_url: error.webUrl,
  issue: error.githubIssue,
  ...(error.githubIssue !== null ? { console_url: `${publicUrl}/issues/${error.githubIssue}` } : { file_it_at: `${publicUrl}${errorHref(error.sentryId)}` }),
});

export const ERROR_TOOLS: Tool[] = [
  tool({
    name: "list_errors",
    title: "The new errors from Sentry",
    description:
      `The errors Sentry opened, or that came back, in the last ${NEW_DAYS} days in frapp-api, frapp-web and frapp-mobile (production and staging), still unresolved, newest first, leaving out a sign-in a person declined at Google or Apple (an info-level "AuthRefusal: … refused (access_denied)", which Beta Watch counts instead; read it with sentry_error or sentry_events): short id, title, project, environment, first and last seen, how many events and people, the link to Sentry, and the GitHub issue that holds it, if one does. "new_today" true lists only the ones new today that no issue holds yet. Read one error with its stack with sentry_error, and its breadcrumbs and device with sentry_event. Filing one is a person's press on its row on Health, which links an issue that already names the short id instead of filing another.`,
    writes: false,
    input: { new_today: { type: "boolean", description: "True for only the errors new today (Eastern) that no GitHub issue holds yet.", optional: true } },
    async run(context, args) {
      if (args.new_today) {
        const rows = await newTodayUnfiled(context.db, context.now);
        return { total: rows.length, errors: rows.map((error) => errorOf(error, context.publicUrl)) };
      }
      const { total, rows } = await newErrors(context.db, context.now);
      return { total, errors: rows.map((error) => errorOf(error, context.publicUrl)) };
    },
  }),
];
