/**
 * The quiet features: bid votes; reports and blocks; event excuses; recruits,
 * rush and interest forms. Nothing the API records about one says who, because
 * it would show how someone voted, whom they reported or why they were away.
 * `quiet-features.spec.ts` fails on a new route, body or event of these
 * features that nobody decided about.
 */

/** Their routes, as templates (`/v1/events/:id`), each with every route under it. */
export const QUIET_ROUTES = [
  '/v1/rush',
  '/v1/pnms',
  '/v1/interest-forms',
  '/v1/council/recruitment',
  // What a council shows its school: recruits among it.
  '/v1/council/school-shares',
  '/v1/school-pages',
  '/v1/chat/reports',
  '/v1/chat/blocks',
  '/v1/ai/reports',
  '/v1/suggestions/blocks',
  '/v1/suggestions/:id/reports',
  '/v1/suggestions/:id/block',
  '/v1/events/:eventId/excuses',
];

type Body = Readonly<Record<string, unknown>>;
const excuses = (body: Body) =>
  body.status === 'EXCUSED' || Boolean(body.excuse_reason);
const namesRecruit = (body: Body) => Boolean(body.rush_candidate_id);

/** The routes that also do other things, and which bodies are quiet there. */
const QUIET_BODIES: Readonly<Record<string, (body: Body) => boolean>> = {
  '/v1/events/:eventId/attendance/:userId': excuses,
  '/v1/events/:eventId/attendance/by-hand': excuses,
  '/v1/events/:eventId/attendance/marks/:userId': excuses,
  '/v1/invites': namesRecruit,
  '/v1/invites/email': namesRecruit,
};

/**
 * Whether a request uses a quiet feature: by its route's template, or by its
 * body on a route that also does other things.
 */
export function isQuietRequest(path: string, body?: unknown): boolean {
  if (
    QUIET_ROUTES.some((route) => path === route || path.startsWith(`${route}/`))
  ) {
    return true;
  }
  if (typeof body !== 'object' || body === null) return false;
  return QUIET_BODIES[path]?.(body as Body) ?? false;
}

const QUIET_NAME =
  /(?:^|-)(?:bid|ballot|rush|recruit|pnm|interest|excuse|reported|(?:un)?blocked|council-school)/;
const QUIET_WORD = /^(?:excused|report)$/i;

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
    QUIET_NAME.test(name) ||
    Object.values(facts).some(
      (value) => typeof value === 'string' && QUIET_WORD.test(value),
    )
  );
}
