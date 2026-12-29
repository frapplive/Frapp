import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  CHAT_WRITER_FILES,
  CHAT_WRITER_IMPORTS,
} from '#test/helpers/chat-writers';

/**
 * A question asked from a chat composer is answered to the asker alone
 * (#4713, `spec/behavior/ai.md` § Asking from a channel): nothing is written
 * to the channel and nobody is notified, from any door.
 *
 * The one place an answer does reach a channel is outside everything this
 * spec reads: `../ask-post/ask-post.service.ts`, a separate request the asker
 * makes on an answer they already have, which calls no model (§ Posting an
 * answer to the channel).
 *
 * What asking runs is the route (`ask.controller.ts`), the answer lane (this
 * folder) and the request lane (`../act`), which only ever proposes a card.
 * Confirming a card is a different request, through the ordinary services.
 *
 * Two checks, both on the sources rather than on one question, so they also
 * fail the day someone wires a chat write into Ask for a different reason:
 *
 * 1. None of those files imports a module that writes a chat message or a
 *    notification.
 * 2. Every call they make on a service or a store they hold is on the list
 *    below. The first check alone is not enough: the lanes hold services
 *    (`TaskCreateService`, `PointsService`, `AiSuggestionService`) that can post
 *    or notify from their own methods, so a new call into one of those
 *    would add no import. A new call fails here until someone reads what it
 *    does and lists it.
 *
 * What this does not see: a call made through a local alias of a service,
 * and what a listed method does inside. The tool loop runs a tool through
 * such an alias (`tool.run`), so what keeps a tool from writing is the tool's
 * own file, which is read here like every other: an agent tool is a class
 * under `agent/`, and each call it makes on what it holds must be listed. The one listed method that can
 * notify is `suggestions.proposeBatch`, and `act.service.spec.ts` ("pushes
 * nobody") pins that Act calls it with nobody to notify.
 */
const SERVICES = join(__dirname, '..');
const CONTROLLERS = join(
  __dirname,
  '..',
  '..',
  '..',
  'interface',
  'controllers',
);

/** The modules that can create, edit or delete a chat message, or notify. */
const WRITERS = [
  ...CHAT_WRITER_IMPORTS,
  /chat\.repository\.interface'/,
  /chat-thread\.repository\.interface'/,
  /chat-push-dispatch\.repository\.interface'/,
  /\/system-message/,
  /\/notification\.service'/,
  /notification\.repository\.interface'/,
];

/**
 * Every `this.<held>.<method>(` call the route and the lanes make, as
 * `held.method`. Before adding one, read the method: it must not create,
 * edit or delete a chat message, and must not notify anyone.
 */
const CALLS = new Set([
  // Reads of the chapter's records.
  // Who an event card can invite, by the chapter's own names (#5853).
  'audience.options',
  'audience.memberNames',
  'audience.resolve',
  // Who an event card's roles bring in, as people (#6359).
  'audience.profiles',
  'tiers.list',
  'attendance.getAttendance',
  'attendance.getAttendanceFor',
  'corpus.indexedAmong',
  'events.findByChapter',
  'events.findById',
  // The chapter's event types, for a proposed event's points (#5148).
  'eventTypes.list',
  'meetings.listPostedSince',
  'members.findByUserAndChapter',
  'members.findProfilesByChapter',
  'members.findRosterByChapter',
  'goals.goalsForUser',
  'points.getActiveSemesterSince',
  'points.getLeaderboard',
  'points.getUserSummary',
  'rbac.findByChapter',
  'rbac.getEffectivePermissions',
  'retrieval.retrieve',
  'taskReads.findById',
  'taskReads.list',
  'users.findDisplayIdentitiesByIds',
  // Consent, permission and the lanes' own plumbing.
  'act.availableActions',
  // A card from the tool loop: `ActService.proposePlanned`, which saves a
  // proposal for the asker alone (`act-agent-tools.ts`).
  'act.proposePlanned',
  'askService.ask',
  'askService.assertMayAsk',
  // What the member had open, looked up as them (`AskFromService`).
  'from.read',
  // What is open and closed to the asker: their channels, the roles page and
  // the roster (`AskChapterService`). Read only.
  'chapter.read',
  // How members changed this chapter's recent Ask cards: codes, and the
  // asker's own words (2026-12-01, `ask-edits-lessons.ts`). Read only.
  'edits.recentForAsk',
  'consent.check',
  'consent.getConsentState',
  'consent.onConsentWithdrawn',
  'conversation.converse',
  // Dictation's cleanup (#5276): one gateway call, the words handed back.
  'dictation.clean',
  // Photos attached to a question (#8327): the member's own private files,
  // read, signed, kept with a saved chat and deleted with it. None of these
  // touches a channel or notifies.
  'photos.load',
  'photos.uploadUrl',
  'photos.keep',
  'photos.links',
  'photos.removing',
  'photos.sweep',
  'storage.getSignedUploadUrl',
  'storage.downloadFile',
  'storage.getSignedDownloadUrls',
  'storage.listFolders',
  'storage.listObjects',
  'storage.deleteFiles',
  'store.keepPhotos',
  'store.photoPathsOf',
  'store.photoPathsStillKept',
  // The opening examples (in the route, `suggestions` is
  // `AskSuggestionsService`, which reads).
  'suggestions.suggest',
  'people.resolve',
  // The roles, groups and tiers a proposed task may say it is from (#5473).
  'taskAudience.followEntriesOf',
  'tools.filter',
  'proposeTools.filter',
  // The tool loop (epic #4898): which reads to offer, and the loop itself,
  // which runs only what it was offered (`agent/agent-loop.service.ts`).
  'agentTools.filter',
  'loop.run',
  // The turn's trace (#4902): names, sizes and counts, and no text.
  'trace.record',
  // The agent's chapter tools (#4901, `agent/tools-chapter/`): reads of
  // people, tasks, events, attendance, points, hours and dues, each through
  // the service its own page's route calls. The ones above that these tools
  // also make are not repeated.
  'attendance.getMyAttendance',
  'attendance.getMyAttendanceForEvents',
  'excuses.getMine',
  'excuses.pendingEventIdsOf',
  'groups.list',
  'service.findByChapterFiltered',
  'service.leaderboard',
  'standing.getStanding',
  // `find_backwork` (#5209): the backwork catalog, never a file or a link.
  'backwork.findByChapter',
  'backwork.getCourses',
  'backwork.getDepartments',
  'backwork.getProfessors',
  'search.searchBackwork',
  // The agent's conversation tools (#4900, `agent/tools-conversation/`):
  // reads of channels, messages, documents and minutes, as the asker.
  'catchUp.findFiles',
  'catchUp.readConversation',
  'catchUp.readStretch',
  'catchUp.readableAmong',
  'catchUp.withFiles',
  'channelReads.list',
  'channelReads.unreadCounts',
  'documents.findByChapter',
  'meetings.get',
  'meetings.list',
  'retrieval.describe',
  'retrieval.indexedAmong',
  'retrieval.readSource',
  'scope.authorRoles',
  'scope.findChannel',
  'scope.findMember',
  'scope.openChannels',
  'search.searchMessagesIn',
  // The trace of a turn and its thumbs (#4902, `observe/`): rows about the
  // turn with no text in them, and their removal. No message, no notice.
  'traces.deleteByUser',
  'traces.deleteExpired',
  'traces.deleteFeedback',
  'traces.deleteTrace',
  'traces.findFeedback',
  'traces.findForAsker',
  'traces.insertTrace',
  'traces.lastStartedAt',
  'traces.upsertFeedback',
  // The model.
  'gateway.generateObject',
  'gateway.streamAgentRound',
  // What asking writes: a proposal card for the asker (nobody is notified),
  // and the count.
  'analytics.track',
  'suggestions.proposeBatch',
  'suggestions.withdrawSource',
  // Ask History (#7363, `ask-history.service.ts`): the asker's own kept
  // chats, sealed, and their removal. No message, no notice.
  'history.save',
  'consent.chatAuthorsWhoSaidYes',
  'store.appendTurn',
  'store.createConversation',
  'store.deleteConversation',
  'store.deleteConversations',
  'store.deleteConversationsByUser',
  'store.deleteConversationsOpenedBefore',
  'store.deleteTurn',
  'store.findConversation',
  'store.findTurn',
  'store.findTurnsReadingAuthor',
  // The list's counts and what its cards made (#7369): reads only.
  'store.findSuggestionOutcomes',
  'store.tallyConversations',
  'store.listConversations',
  'store.listTurns',
  'store.listTurnsReadingChat',
  'store.markOpened',
  'store.rename',
  'store.replaceTurn',
  // Ask History's check on each open (#7425,
  // `ask-history-access.service.ts`): reads only, as the owner, to decide
  // whether a kept answer may still be shown.
  'access.check',
  'backwork.findByIds',
  'blocks.findBlockedUserIds',
  'channels.filterAccessibleChannelIds',
  'corpus.readableAmong',
  'events.findVisibleByIds',
  'meetings.readableAmong',
  'taskReads.findById',
  'taskAudiences.followEntriesOf',
  'taskAudiences.mayRead',
  'messages.locateMessages',
  // An answer's links (#8555, `ask-links.service.ts`): reads only, the
  // addresses in what the answer read and the preview cards the messages
  // already have. It fetches no page and saves nothing.
  'links.linksOf',
  'previews.findCards',
  'readToolNames.has',
  'toolsByName.get',
  // A chat hint (#6298, `act/chat-hint.service.ts`): it reads the member's
  // own message and their waiting card for it, and proposes through Ask's
  // own acting service. It posts nothing into the channel it read.
  'act.chatHintOffer',
  'act.draftChatHint',
  'act.proposeChatHint',
  'channelAccess.assertChannelAccess',
  'channelAccess.assertMessageAccess',
  'suggestions.findRequestKeyed',
  // Logging.
  'logger.debug',
  'logger.error',
  'logger.log',
  'logger.warn',
]);

/** Every source under `dir`, its folders included: the agent's tools live in them. */
function sourcesIn(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? sourcesIn(join(dir, entry.name))
      : entry.name.endsWith('.ts') && !entry.name.includes('.spec.')
        ? [join(dir, entry.name)]
        : [],
  );
}

describe('Asking never posts to a channel or notifies (#4713)', () => {
  const sources = [
    ...sourcesIn(join(SERVICES, 'ask')),
    ...sourcesIn(join(SERVICES, 'act')),
    join(CONTROLLERS, 'ask.controller.ts'),
  ];
  const named = sources.map((path) => path.slice(path.lastIndexOf('/') + 1));

  it('names only chat services that exist', () => {
    expect(
      CHAT_WRITER_FILES.filter(
        (name) => !existsSync(join(SERVICES, `${name}.ts`)),
      ),
    ).toEqual([]);
  });

  it('has sources to read', () => {
    expect(named).toContain('ask.service.ts');
    expect(named).toContain('ask-conversation.service.ts');
    expect(named).toContain('agent-loop.service.ts');
    expect(named).toContain('agent-turn-trace.ts');
    expect(named).toContain('act.service.ts');
    expect(named).toContain('ask.controller.ts');
  });

  it.each(sources.map((path, index) => [named[index], path]))(
    '%s imports nothing that writes a chat message or a notification',
    (_name, path) => {
      const imports = readFileSync(path, 'utf8')
        .split('\n')
        .filter((line) => /\bfrom '/.test(line) || /^import '/.test(line));
      for (const writer of WRITERS) {
        expect(imports.filter((line) => writer.test(line))).toEqual([]);
      }
    },
  );

  it.each(sources.map((path, index) => [named[index], path]))(
    '%s calls only the listed methods on what it holds',
    (_name, path) => {
      const calls = [
        ...readFileSync(path, 'utf8').matchAll(
          /\bthis\s*\.\s*(\w+)\s*\.\s*(\w+)\s*\(/g,
        ),
      ].map((match) => `${match[1]}.${match[2]}`);
      expect(calls.filter((call) => !CALLS.has(call))).toEqual([]);
    },
  );

  it('lists no call the lanes no longer make', () => {
    const made = new Set(
      sources.flatMap((path) =>
        [
          ...readFileSync(path, 'utf8').matchAll(
            /\bthis\s*\.\s*(\w+)\s*\.\s*(\w+)\s*\(/g,
          ),
        ].map((match) => `${match[1]}.${match[2]}`),
      ),
    );
    const logging = (call: string) => call.startsWith('logger.');
    expect(
      [...CALLS].filter((call) => !made.has(call) && !logging(call)),
    ).toEqual([]);
  });
});
