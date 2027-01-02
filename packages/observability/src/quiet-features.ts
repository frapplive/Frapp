import { asWord, type Row } from "./row";

/**
 * The quiet features: bid votes; reports, blocks and declined requests; event excuses; recruits,
 * rush and interest forms. No row about one says who, because it would show how
 * someone voted, whom they reported or why they were away. The API decides it
 * for every row, whatever a client sent; the apps ask too, so that such a row
 * takes no number in the visit's order and leaves no gap that points at someone.
 *
 * Tests fail on one nobody decided about: the API's `quiet-features.spec.ts` on
 * a route, a body or an event, and each app's `quiet-name-coverage.spec.ts` on
 * a screen, and on a sheet or a toast whose words sound like one of these.
 */

/** Their routes, as templates (`/v1/events/:id`), each with every route under it. */
export const QUIET_ROUTES = [
  "/v1/rush",
  "/v1/pnms",
  "/v1/interest-forms",
  "/v1/council/recruitment",
  // What a council shows its school: recruits among it.
  "/v1/council/school-shares",
  "/v1/school-pages",
  "/v1/chat/reports",
  "/v1/chat/blocks",
  // Between chapters: whom someone blocked, and what Frapp's team is sent.
  "/v1/blocks",
  "/v1/team/reports",
  // Saying no to someone's request, which can block them too.
  "/v1/shared-conversations/requests/:id/decline",
  "/v1/ai/reports",
  "/v1/suggestions/blocks",
  "/v1/suggestions/:id/reports",
  "/v1/suggestions/:id/block",
  "/v1/events/:eventId/excuses",
  // Marking a notification read never says whose it was, so that this one was a
  // quiet feature's can't show by its row being missing.
  "/v1/notifications/read",
  "/v1/notifications/:id/read",
];

type Body = Readonly<Record<string, unknown>>;
const excuses = (body: Body) =>
  body.status === "EXCUSED" || Boolean(body.excuse_reason);
const namesRecruit = (body: Body) => Boolean(body.rush_candidate_id);

/** The routes that also do other things, and which bodies are quiet there. */
const QUIET_BODIES: Readonly<Record<string, (body: Body) => boolean>> = {
  "/v1/events/:eventId/attendance/:userId": excuses,
  "/v1/events/:eventId/attendance/by-hand": excuses,
  "/v1/events/:eventId/attendance/marks/:userId": excuses,
  "/v1/invites": namesRecruit,
  "/v1/invites/email": namesRecruit,
};

/**
 * Whether a request uses a quiet feature: by its route's template, or by its
 * body on a route that also does other things.
 */
export function isQuietRequest(path: string, body?: unknown): boolean {
  // The contract writes `{id}` where the API's router writes `:id`.
  const template = path.replace(/\{(\w+)\}/g, ":$1");
  if (
    QUIET_ROUTES.some(
      (route) => template === route || template.startsWith(`${route}/`),
    )
  ) {
    return true;
  }
  if (typeof body !== "object" || body === null) return false;
  return QUIET_BODIES[template]?.(body as Body) ?? false;
}

const QUIET_EVENT =
  /(?:^|-)(?:bid|ballot|rush|recruit|pnm|interest|excuse|reported|request-declined|(?:un)?blocked|council-school)/;
const QUIET_VALUE = /^(?:excused|report)$/i;

/**
 * Whether a named event is a quiet feature's, by its own words or by one of
 * its values (`of: 'report'`): one can be sent from anywhere, not only from a
 * quiet route.
 */
export function isQuietEvent(
  name: string,
  facts: Readonly<Record<string, unknown>> = {},
): boolean {
  return (
    QUIET_EVENT.test(name) ||
    Object.values(facts).some(
      (value) => typeof value === "string" && QUIET_VALUE.test(value),
    )
  );
}

/** Officers' exports ("reports") are not members' reports. */
const QUIET_NAME =
  /(?:^|[^a-z])(?:bid|ballot|excuse|rush|recruit|pnm|interest|prospect|candidate|moderation|report(?!s(?:$|[^a-z]))|(?:un)?block|decline[^a-z]+(?:the[^a-z]+)?request)/i;

/**
 * Pages of theirs, and names on them, that don't say so. `team` is Frapp's own
 * list of reports and `channel-reports` one channel's, whose plural
 * {@link QUIET_NAME} skips. The last is a list that the phone's Settings opens
 * from Chat, which is Blocked members, or from Chapter chat, which is the
 * report queue (its channels go by the same name).
 */
const QUIET_PAGE =
  /^(?:(?:f|withdraw|school|team)(?:\/|$)|(?:channel-reports|council-form|school-page|school-section|withdraw-page)(?:$|[/:])|settings-page\/(?:chat|chapter-chat)\/(?:.+\/)?view(?:\/|$))/;

/**
 * Their sheets and toasts whose wording doesn't say so. The whole wording, in
 * either app: each app's test fails when another feature uses one too.
 */
const QUIET_WORDING: ReadonlySet<string> = new Set(
  [
    "Add a school address",
    "Change what they see",
    "Compare",
    "Couldn't make the QR code",
    "Couldn't share the link",
    "Delete this note?",
    "Delete this question?",
    "Edit dates",
    "Enter a result",
    "Follow-up",
    "In this vote",
    "Mute: failed",
    "New code",
    "New season",
    "Open until",
    "Replace the sign-up form?",
    "Same person?",
    "School section",
    "Start a vote",
    "Stop sharing with a school address",
    "Tags",
    "Time out: failed",
    "Who voted",
    "code-name-dialog: new code",
    "dialogs: question",
    "failed: title",
    "failed: toast line",
    "list: give failed",
    "log-contact-sheet: log title",
    "move-sheet: pick stage",
    "signups: add code failed",
  ].map(asWord),
);

/** Whether a sheet or a toast is quiet only by its wording, which says nothing of why. */
export const isQuietWording = (name: string): boolean =>
  QUIET_WORDING.has(asWord(name));

/** Whether a screen, a sheet or a toast is a quiet feature's, by its name. */
export function isQuietName(name: string): boolean {
  return QUIET_NAME.test(name) || QUIET_PAGE.test(name) || isQuietWording(name);
}

/**
 * The phone's menu of a message, where Report and Block are choices among
 * others. How it closed would say it was one of those: any other choice leaves
 * a row of its own.
 */
export const offersQuietChoice = (sheet: string): boolean =>
  asWord(sheet) === "Message-actions";

/**
 * What an app sends for its visit with a call that a quiet screen makes. Its
 * own row of the call is quiet, and the API's must be too, or it would say who
 * was there and when.
 */
export const QUIET_VISIT = "quiet";

/** The fact a pressed notification leaves, whose category can be a quiet feature's. */
export const NOTIFICATION_OPENED = "notification-opened";

/** Whether a row is about a quiet feature, by everything on it that has a name. */
export function isQuietRow({
  kind,
  name,
  screen,
  facts = {},
}: Pick<Row, "kind" | "name" | "screen"> & {
  facts?: Readonly<Record<string, unknown>>;
}): boolean {
  if (screen !== undefined && isQuietName(screen)) return true;
  switch (kind) {
    case "act":
      return isQuietRequest(name.slice(name.indexOf(" ") + 1));
    case "screen":
      return isQuietName(name);
    case "shown":
      return Object.values(facts).some(
        (value) => typeof value === "string" && isQuietName(value),
      );
    case "fact":
      return (
        isQuietEvent(name, facts) ||
        (name === NOTIFICATION_OPENED && isQuietName(String(facts.category)))
      );
    default:
      // A request says for itself (`isQuietRequest`), and a check by its screen.
      return false;
  }
}
