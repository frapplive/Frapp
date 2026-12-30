import {
  isQuietEvent,
  isQuietRequest,
  QUIET_ROUTES,
} from '@repo/observability';
import { FEATURE_EVENTS } from '#domain/constants/feature-events';
import { controllerRoutes } from '#test/helpers/controller-routes';

/** A quiet feature's words, in a path, a controller, a handler, a body or an event. */
const TELLING =
  /bid|ballot|vote|report|block|excuse|rush|recruit|pnm|interest|prospect/i;

/**
 * Routes whose rows may say who, although they hold a telling word or sit in a
 * controller beside a quiet one, with why.
 */
const NOT_QUIET_ROUTES: Record<string, string> = {
  'AttendanceController.reportCheckInScreen':
    'A screen says it is showing the check-in code.',
  'NotificationController.clearNotifications': 'Empties the whole list.',
  'NotificationController.getPreferences': 'Settings.',
  'NotificationController.getSettings': 'Settings.',
  'NotificationController.listNotifications': 'Reading the whole list.',
  'NotificationController.registerPushToken': 'A phone, not a notification.',
  'NotificationController.removePushToken': 'A phone, not a notification.',
  'NotificationController.updatePreference': 'Settings.',
  'NotificationController.updateSettings': 'Settings.',
  'PollController.vote': 'A chat poll, whose voters the chapter sees.',
  'ReportController.attendance': 'An officer exports the attendance.',
  'ReportController.points': 'An officer exports the points.',
  'ReportController.roster': 'An officer exports the roster.',
  'ReportController.service': 'An officer exports the service hours.',
  'SharedConversationController.acceptRequest':
    'Both people see it was accepted.',
  'SharedConversationController.list': 'Reading the whole list.',
  'SharedConversationController.openRequest': 'Reading a request.',
  'SharedConversationController.people': 'Reading who is in a conversation.',
  'SharedConversationController.sendRequest': 'Asking, never answering.',
  'SharedConversationController.start': 'Writing to someone.',
  'SharedConversationController.startGroup': 'Writing to people.',
  'SuggestionController.list': 'Reading the board.',
  'SuggestionController.matches': 'Reading the board.',
  'SuggestionController.read': 'Reading the board.',
  'SuggestionController.post': 'A suggestion, never a report or a block.',
  'SuggestionController.edit': 'A suggestion, never a report or a block.',
  'SuggestionController.delete': 'A suggestion, never a report or a block.',
  'SuggestionController.upvote': 'An upvote on a suggestion.',
  'SuggestionController.removeUpvote': 'An upvote on a suggestion.',
  'SuggestionController.comment': 'A comment on a suggestion.',
  'SuggestionController.deleteComment': 'A comment on a suggestion.',
  'TaskController.listBlockedFromExtensions':
    'Who may not ask for more time on a task; nobody blocked anybody.',
};

/** Bodies that hold a telling word, on routes that aren't quiet: what the word is there. */
const NOT_QUIET_BODIES: Record<string, string> = {
  'ChapterCouncilOfficersController.match':
    'An officer’s job, “Recruitment chair”, not a recruit.',
  'ChatController.sendMessage': 'The kind of card a channel’s members all see.',
  'ChatController.setMessageFlag': '“Interesting” is not an interest form.',
  'InviteDetailsController.funnelStep': '“Forbidden” is not a bid.',
  'MeetingController.update': 'The minutes’ vote counts and officer reports.',
};

/** Events that hold a telling word and may still say who, with why. */
const NOT_QUIET_EVENTS: Record<string, string> = {
  'attendance-marked':
    'Quiet when it excuses someone, by its status and its request’s body.',
  'poll-voted': 'A chat poll, whose voters the chapter sees.',
  'report-generated': 'An officer exports a list.',
  'task-extension-requested':
    'Who may not ask for more time on a task; nobody blocked anybody.',
};

/** Every key and closed value a body may carry, however deep. */
function bodyWords(type: unknown, seen = new Set<unknown>()): string[] {
  if (typeof type !== 'function' || seen.has(type)) return [];
  seen.add(type);
  const prototype = type.prototype as object | undefined;
  if (!prototype) return bodyWords((type as () => unknown)(), seen);
  const keys = (Reflect.getMetadata(
    'swagger/apiModelPropertiesArray',
    prototype,
  ) ?? []) as string[];
  return keys.flatMap((marked) => {
    const key = marked.slice(1);
    const property = Reflect.getMetadata(
      'swagger/apiModelProperties',
      prototype,
      key,
    ) as { enum?: unknown; type?: unknown };
    return [
      key,
      ...(Array.isArray(property.enum) ? property.enum.map(String) : []),
      ...[property.type].flat().flatMap((nested) => bodyWords(nested, seen)),
    ];
  });
}

describe('quiet features', () => {
  const routes = controllerRoutes().map((route) => ({
    ...route,
    controller: route.key.split('.')[0],
    path: `/v1/${route.label.split(' ')[1]}`,
  }));
  const quiet = routes.filter((route) => isQuietRequest(route.path));
  const others = routes.filter((route) => !quiet.includes(route));

  it('holds every route of a quiet feature, or says why it is not one', () => {
    const controllers = new Set(quiet.map((route) => route.controller));
    const undecided = others.filter(
      (route) =>
        controllers.has(route.controller) ||
        TELLING.test(route.path) ||
        TELLING.test(route.key),
    );
    expect(undecided.map((route) => route.key).sort()).toEqual(
      Object.keys(NOT_QUIET_ROUTES).sort(),
    );
  });

  it('reads the body of every route that also excuses or invites a prospect', () => {
    const telling = others
      .filter(({ body }) => bodyWords(body).some((word) => TELLING.test(word)))
      .map(({ key }) => key);
    // Read there and nowhere else: these fields mean something else elsewhere.
    const read = others.filter(({ path }) =>
      isQuietRequest(path, { status: 'EXCUSED', rush_candidate_id: 'an-id' }),
    );
    const posted = read.filter(({ body }) => body).map(({ key }) => key);
    expect(posted.sort()).toEqual([
      'AttendanceController.markByHand',
      'AttendanceController.setMark',
      'AttendanceController.updateStatus',
      'InviteController.create',
      'InviteController.createWithEmails',
    ]);
    expect(telling.sort()).toEqual(
      [...posted, ...Object.keys(NOT_QUIET_BODIES)].sort(),
    );
    const mark = '/v1/events/:eventId/attendance/marks/:userId';
    expect(isQuietRequest(mark, { status: 'EXCUSED' })).toBe(true);
    expect(isQuietRequest(mark, { status: null })).toBe(false);
    expect(
      isQuietRequest(mark, { status: 'LATE', excuse_reason: 'a reason' }),
    ).toBe(true);
    expect(isQuietRequest('/v1/invites', { rush_candidate_id: 'an-id' })).toBe(
      true,
    );
    expect(isQuietRequest('/v1/invites', { role: 'Actives' })).toBe(false);
  });

  it('holds every named event of a quiet feature, or says why it is not one', () => {
    const undecided = Object.entries(FEATURE_EVENTS).filter(
      ([name, { feature, properties }]) =>
        !isQuietEvent(name) &&
        [name, feature, ...properties].some((word) => TELLING.test(word)),
    );
    expect(undecided.map(([name]) => name).sort()).toEqual(
      Object.keys(NOT_QUIET_EVENTS).sort(),
    );
  });

  it.each([
    ['ballot-opened', {}, true],
    ['message-reported', {}, true],
    ['suggestion-person-unblocked', {}, true],
    ['council-school-page-opened', {}, true],
    ['suggestion-emailed', { of: 'report' }, true],
    ['suggestion-emailed', { of: 'suggestion' }, false],
    ['attendance-marked', { status: 'EXCUSED' }, true],
    ['attendance-marked', { status: 'LATE' }, false],
    ['report-generated', { report_kind: 'points' }, false],
  ])('knows %s %j by its own words', (name, facts, expected) => {
    expect(isQuietEvent(name, facts)).toBe(expected);
  });

  it('lists only routes that exist, and matches whole path segments', () => {
    for (const path of QUIET_ROUTES) {
      expect([
        path,
        quiet.some((route) => `${route.path}/`.startsWith(`${path}/`)),
      ]).toEqual([path, true]);
    }
    expect(isQuietRequest('/v1/rush/bid-votes/:id')).toBe(true);
    expect(isQuietRequest('/v1/rushes')).toBe(false);
  });
});
