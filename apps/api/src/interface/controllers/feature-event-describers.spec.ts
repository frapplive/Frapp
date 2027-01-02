import type { FeatureEventName } from '#domain/constants/feature-events';
import { decoratedHandlers } from '#test/helpers/feature-event-handlers';
import type {
  FeatureEventInput,
  FeatureEventMetadata,
} from '../decorators/feature-event.decorator';

/**
 * Each production `@FeatureEvent` describer (#593), run on the inputs it will
 * see: the raw request and the handler's result. `feature-event.interceptor.spec.ts`
 * covers how an event is sent; this covers what each one says, including
 * when it says nothing (a deduplicated retry, a vote that clears).
 *
 * Every handler whose event has a describer, or a `chapterId` option, needs a
 * case here; the last test fails otherwise.
 */

type Case = readonly [
  label: string,
  input: Partial<FeatureEventInput>,
  expected: Record<string, unknown> | null,
];

/** `Controller.method` → event → cases. */
const CASES: Record<string, Partial<Record<FeatureEventName, Case[]>>> = {
  'MeetingController.start': {
    'meeting-started': [
      [
        'from an event on the calendar',
        { body: { event_id: 'e1' }, result: { meeting_type: 'exec' } },
        { meeting_type: 'exec', from_new_event: false },
      ],
      [
        'for a meeting that was not on the calendar',
        {
          body: { new_event: { name: 'Retreat' } },
          result: { meeting_type: 'other' },
        },
        { meeting_type: 'other', from_new_event: true },
      ],
    ],
  },
  'MeetingController.post': {
    'meeting-posted': [
      [
        'minutes with a decision and no action items',
        {
          result: {
            meeting_type: 'chapter',
            content: {
              decisions: [{ text: 'd', vote: null }],
              action_items: [],
            },
          },
        },
        {
          meeting_type: 'chapter',
          has_decisions: true,
          has_action_items: false,
        },
      ],
    ],
  },
  'BillingController.createCheckout': {
    'checkout-started': [
      ['the default', { body: {} }, { interval: 'month' }],
      ['the year', { body: { interval: 'year' } }, { interval: 'year' }],
    ],
  },
  'BillingController.createPortal': {
    'billing-portal-opened': [
      ['the front page', { body: {} }, { flow: 'home' }],
      ['one task', { body: { flow: 'update_card' } }, { flow: 'update_card' }],
    ],
  },
  'BillingController.setInterval': {
    'billing-interval-set': [
      ['the year', { body: { interval: 'year' } }, { interval: 'year' }],
    ],
  },
  'BillingController.cancel': {
    'plan-canceled': [
      [
        'a reason, never the words',
        {
          body: { reason: 'missing_something', comment: 'secret' },
          result: { subscription_status: 'active' },
        },
        { reason: 'missing_something', at_once: false },
      ],
      [
        'none, and at once',
        { body: {}, result: { subscription_status: 'canceled' } },
        { reason: 'none', at_once: true },
      ],
    ],
  },
  'BillingController.takeOffer': {
    'plan-offer-taken': [
      [
        'on the cancel screen',
        {
          body: {
            offer: 'half_off',
            while_canceling: true,
            reason: 'too_expensive',
          },
        },
        { offer: 'half_off', while_canceling: true, reason: 'too_expensive' },
      ],
      [
        'on its own',
        { body: { offer: 'summer_off' } },
        { offer: 'summer_off', while_canceling: false, reason: 'none' },
      ],
    ],
  },
  'BillingController.endSummerOff': {
    'summer-off-ended': [
      ['before it began', { body: {} }, { paid: false }],
      ['during it', { body: { pay_today: true } }, { paid: true }],
    ],
  },
  'AttendanceController.checkIn': {
    'attendance-checked-in': [
      [
        'a bare body',
        { body: undefined },
        { method: 'plain', has_location: false },
      ],
      [
        'a scanned token with a location',
        { body: { token: 't', lat: 42.7, lng: -73.7 } },
        { method: 'qr', has_location: true },
      ],
      [
        'a typed code',
        { body: { manualCode: '4KQ-88', lat: 42.7 } },
        { method: 'manual_code', has_location: false },
      ],
      [
        'both, since either admits it',
        { body: { token: 't', manualCode: '4KQ-88' } },
        { method: 'qr_or_manual_code', has_location: false },
      ],
      [
        'a null token beside a code',
        { body: { token: null, manualCode: '4KQ-88' } },
        { method: 'manual_code', has_location: false },
      ],
      // Implicit conversion makes a number the string the DTO wants, and an
      // all-digit code verifies.
      [
        'an all-digit code sent as a number',
        { body: { manualCode: 448812 } },
        { method: 'manual_code', has_location: false },
      ],
      [
        'a token beside a numeric code',
        { body: { token: 't', manualCode: 448812 } },
        { method: 'qr_or_manual_code', has_location: false },
      ],
      [
        'a blank token beside a code',
        { body: { token: ' ', manualCode: '4KQ-88' } },
        { method: 'manual_code', has_location: false },
      ],
    ],
  },
  'AttendanceController.updateStatus': {
    'attendance-marked': [
      [
        'an excused absence',
        { body: { status: 'EXCUSED', excuse_reason: 'Sick' } },
        { status: 'EXCUSED', has_excuse: true },
      ],
      [
        'a blank excuse',
        { body: { status: 'ABSENT', excuse_reason: '  ' } },
        { status: 'ABSENT', has_excuse: false },
      ],
    ],
  },
  'AttendanceController.markByHand': {
    'attendance-marked-by-hand': [
      [
        'three members present',
        { body: { status: 'PRESENT', user_ids: ['a', 'b', 'c'] } },
        { status: 'PRESENT', count: 3 },
      ],
    ],
  },
  'AttendanceController.setMark': {
    'attendance-mark-set': [
      [
        'a Late',
        { body: { status: 'LATE' } },
        { status: 'LATE', study_minutes_set: false },
      ],
      [
        'a Here with the study time picked by hand',
        { body: { status: 'PRESENT', study_minutes: 90 } },
        { status: 'PRESENT', study_minutes_set: true },
      ],
      [
        'a clear',
        { body: { status: null } },
        { status: 'CLEARED', study_minutes_set: false },
      ],
    ],
  },
  'AttendanceController.markAllHere': {
    'attendance-marked-all-here': [
      [
        'three marked of the ten sent',
        {
          body: { user_ids: Array(10).fill('a') },
          result: {
            marked: ['a', 'b', 'c'],
            already_marked: 6,
            not_invited: 1,
          },
        },
        { count: 3 },
      ],
    ],
  },
  'AttendanceController.rollCallCheckIn': {
    'attendance-roll-call': [['a tick', {}, { ticked: true }]],
  },
  'AttendanceController.undoRollCallCheckIn': {
    'attendance-roll-call': [['an untick', {}, { ticked: false }]],
  },
  'EventExcuseController.decide': {
    'event-excuse-decided': [
      [
        'an approval',
        { body: { decision: 'APPROVED' } },
        { decision: 'APPROVED' },
      ],
    ],
  },
  'BackworkController.confirmUpload': {
    'backwork-uploaded': [
      [
        'a tagged, redacted exam',
        { body: { assignment_type: 'Exam', is_redacted: true, tags: ['a'] } },
        { assignment_type: 'Exam', is_redacted: true, tag_count: 1 },
      ],
      [
        'nothing optional',
        { body: {} },
        { assignment_type: null, is_redacted: false, tag_count: 0 },
      ],
    ],
  },
  'BackworkController.confirmUploads': {
    'backwork-files-added': [
      [
        'one clean, one unsure and covered, one refused',
        {
          result: {
            results: [
              { resource: { is_redacted: false, draft_fields: {} } },
              {
                resource: {
                  is_redacted: true,
                  draft_fields: { unsure: ['semester'], pages_unchecked: true },
                },
              },
              { error: 'no' },
            ],
          },
        },
        {
          count: 2,
          refused_count: 1,
          redacted_count: 1,
          unsure_count: 1,
          pages_unchecked_count: 1,
        },
      ],
      [
        'no response',
        {},
        {
          count: 0,
          refused_count: 0,
          redacted_count: 0,
          unsure_count: 0,
          pages_unchecked_count: 0,
        },
      ],
    ],
  },
  'BackworkSortController.sort': {
    'backwork-files-sorted': [
      [
        'two asked, one answered as a guess',
        {
          body: { files: [{}, {}] },
          result: { status: 'ok', files: [{ unsure: ['semester'] }] },
        },
        { status: 'ok', count: 2, sorted_count: 1, unsure_count: 1 },
      ],
      [
        'no response',
        {},
        { status: null, count: 0, sorted_count: 0, unsure_count: 0 },
      ],
    ],
  },
  'BackworkSortController.findNames': {
    'backwork-names-looked-for': [
      [
        'two names on one page, a second page unsure',
        {
          body: { pages: [{}, {}] },
          result: {
            status: 'ok',
            pages: [
              { boxes: [{}, {}], sure: true },
              { boxes: [], sure: false },
            ],
          },
        },
        { status: 'ok', page_count: 2, name_count: 2, unsure_count: 1 },
      ],
      [
        'no response',
        {},
        { status: null, page_count: 0, name_count: 0, unsure_count: 0 },
      ],
    ],
  },
  'BackworkController.publishDrafts': {
    'backwork-drafts-published': [
      [
        'two filed, one refused',
        {
          result: {
            published: [{ id: 'a' }, { id: 'b' }],
            failed: [{ id: 'c', message: 'no' }],
          },
        },
        { count: 2, failed_count: 1 },
      ],
      ['no response', {}, { count: 0, failed_count: 0 }],
    ],
  },
  'BackworkController.deleteDrafts': {
    'backwork-drafts-deleted': [
      ['two gone', { result: { deleted_ids: ['a', 'b'] } }, { count: 2 }],
      ['no response', {}, { count: 0 }],
    ],
  },
  'ChapterConfigController.patchConfig': {
    'chapter-config-updated': [
      [
        'one setting',
        { body: { enabled_modules: { rush: false } } },
        { section: 'enabled_modules' },
      ],
      [
        'a cleared default role',
        { body: { default_invite_role_id: null } },
        { section: 'default_invite_role_id' },
      ],
      [
        'several settings',
        { body: { dues: {}, points: {} } },
        { section: 'multiple' },
      ],
      ['an empty save', { body: {} }, null],
    ],
  },
  'RbacController.update': {
    'role-updated': [
      [
        'a switch turned off',
        { body: { included_in_tasks: false } },
        {
          section: 'included_in_tasks',
          included_in_events: undefined,
          included_in_tasks: false,
          included_in_study_hours: undefined,
          included_in_points: undefined,
        },
      ],
      [
        'several settings, naming none of their values but the switches',
        {
          body: {
            name: 'Social chair',
            included_in_events: true,
            included_in_study_hours: false,
            included_in_points: 'no',
          },
        },
        {
          section: 'multiple',
          included_in_events: true,
          included_in_tasks: undefined,
          included_in_study_hours: false,
          included_in_points: undefined,
        },
      ],
      ['an empty save', { body: {} }, null],
    ],
  },
  'ChapterDocumentController.confirmUploads': {
    'documents-imported': [
      [
        'a batch with one refused, one typed and one filed in a folder',
        {
          result: {
            results: [
              { storage_path: 'a', error: 'Type list is full' },
              {
                storage_path: 'b',
                document: { document_type: 'Minutes', folder: ' ' },
              },
              {
                storage_path: 'c',
                document: { document_type: null, folder: 'Finance' },
              },
            ],
          },
        },
        { count: 2, typed_count: 1, filed_count: 1 },
      ],
      [
        'a result with no list, without throwing',
        { result: { results: 'nope' } },
        { count: 0, typed_count: 0, filed_count: 0 },
      ],
    ],
  },
  'ChapterDocumentController.confirmUpload': {
    'document-uploaded': [
      [
        'a category and a blank folder',
        { body: { document_type: 'Minutes', folder: ' ' } },
        { has_document_type: true, has_folder: false, to_event: false },
      ],
      [
        'a number the pipe will convert, without throwing',
        { body: { document_type: 5 } },
        { has_document_type: true, has_folder: false, to_event: false },
      ],
      [
        "an event's file",
        { body: { event_id: 'event-1' } },
        { has_document_type: false, has_folder: false, to_event: true },
      ],
    ],
  },
  'ChapterController.onboard': {
    'chapter-onboarded': [
      [
        'a directory chapter',
        {
          body: { directory_id: 'd1', brought_by: 'alpha-at-state' },
          result: { id: 'c9', org_archetype: 'ifc' },
          signInMethod: 'google',
        },
        {
          archetype: 'ifc',
          from_directory: true,
          from_link: true,
          sign_in_method: 'google',
        },
      ],
      [
        'an unknown stored archetype',
        { body: {}, result: { id: 'c9', org_archetype: 'toString' } },
        {
          archetype: null,
          from_directory: false,
          from_link: false,
          sign_in_method: null,
        },
      ],
      [
        'a second try at a chapter the first one made (#8873)',
        { body: {}, result: { id: 'c9', already_started: true } },
        null,
      ],
    ],
  },
  'ChatReportController.fileReport': {
    'message-reported': [
      [
        'a report',
        { result: { reason: 'spam', to: 'officers' } },
        { reason: 'spam', to: 'officers' },
      ],
    ],
  },
  'ChatReportController.reportConversation': {
    'conversation-reported': [
      [
        'someone already reported, without the note',
        {
          body: { channel_id: 'c-1', reason: 'spam', details: 'Every night' },
          result: { already_reported: true },
        },
        { reason: 'spam', again: true },
      ],
    ],
  },
  'ChatReportController.reportRequest': {
    'shared-request-reported': [
      [
        'a first report, without the note',
        {
          body: { request_id: 'r-1', reason: 'spam', details: 'Every night' },
          result: { already_reported: false },
        },
        { reason: 'spam', again: false },
      ],
    ],
  },
  'SharedConversationController.declineRequest': {
    'shared-request-declined': [
      ['declined alone, with no body', { body: {} }, { block: false }],
      ['declined and blocked', { body: { block: true } }, { block: true }],
    ],
  },
  'OtherChaptersController.search': {
    'outside-people-searched': [
      [
        'how many, without what was typed',
        { query: { q: 'jordan' }, result: { people: [{}, {}] } },
        { results: 2 },
      ],
    ],
  },
  'OtherChaptersController.setFindable': {
    'chat-findable-changed': [
      [
        'turned on, without where',
        { body: { on: true }, result: { findable: { schools: ['NS'] } } },
        { on: true },
      ],
      [
        'turned off',
        { body: { on: false }, result: { findable: null } },
        { on: false },
      ],
    ],
  },
  'ChatController.createChannel': {
    'channel-created': [
      [
        'a categorized channel',
        {
          result: { type: 'PUBLIC', is_read_only: true, category_id: 'cat' },
        },
        { type: 'PUBLIC', is_read_only: true, has_category: true },
      ],
    ],
  },
  'ChatOrderController.reorderChannels': {
    'channels-arranged': [
      [
        'a section of two',
        { body: { category_id: 'cat', channel_ids: ['a', 'b'] } },
        { count: 2 },
      ],
    ],
  },
  'ChatOrderController.reorderCategories': {
    'categories-arranged': [
      [
        'three categories',
        { body: { category_ids: ['a', 'b', 'c'] } },
        { count: 3 },
      ],
    ],
  },
  'MeetingController.send': {
    'minutes-sent-to-channel': [
      [
        'minutes sent with a note',
        {
          result: {
            payload: { content_is_label: false },
            deduplicated: false,
          },
        },
        { has_note: true },
      ],
      [
        'minutes sent with no note',
        {
          result: { payload: { content_is_label: true }, deduplicated: false },
        },
        { has_note: false },
      ],
      [
        'a retry that answered the message already sent',
        {
          result: { payload: { content_is_label: true }, deduplicated: true },
        },
        null,
      ],
    ],
  },
  'ChatController.forwardMessage': {
    'message-forwarded': [
      [
        'a forward with a comment',
        { result: { content: 'look at this', deduplicated: false } },
        { has_comment: true },
      ],
      [
        'a forward with only whitespace for a comment',
        { result: { content: '  ', deduplicated: false } },
        { has_comment: false },
      ],
      [
        'a retry that answered the forward already made',
        { result: { content: 'look at this', deduplicated: true } },
        null,
      ],
    ],
  },
  'ChatController.sendMessage': {
    'message-sent': [
      [
        'a reply with attachments',
        {
          body: { attachments: [{}, {}] },
          result: {
            deduplicated: false,
            message: { kind: null, reply_to_id: 'm0' },
          },
        },
        {
          kind: 'text',
          is_reply: true,
          attachment_count: 2,
          between: false,
          direct: false,
        },
      ],
      [
        'a message in a channel between chapters',
        {
          body: {},
          result: {
            deduplicated: false,
            message: { kind: 'text', from_chapter_id: 'ch-1' },
          },
        },
        {
          kind: 'text',
          is_reply: false,
          attachment_count: 0,
          between: true,
          direct: false,
        },
      ],
      [
        'a message to one person at another chapter',
        {
          body: {},
          result: {
            deduplicated: false,
            direct: true,
            message: { kind: 'text', from_chapter_id: 'ch-1' },
          },
        },
        {
          kind: 'text',
          is_reply: false,
          attachment_count: 0,
          between: true,
          direct: true,
        },
      ],
      [
        'a deduplicated retry',
        {
          body: {},
          result: { deduplicated: true, message: { kind: 'text' } },
        },
        null,
      ],
    ],
    'poll-created': [
      [
        'a poll, counting only options a vote can name',
        {
          body: {
            payload: {
              options: [{ id: 'a' }, { id: 'b' }, {}],
              closes_at: '2026-11-05T00:00:00Z',
            },
          },
          result: { deduplicated: false, message: { kind: 'poll' } },
        },
        {
          choice_mode: 'single',
          option_count: 2,
          has_expiry: true,
          between: false,
        },
      ],
      [
        "a poll posted with Doesn't close (#3896)",
        {
          body: {
            payload: { options: [{ id: 'a' }, { id: 'b' }], closes_at: null },
          },
          result: { deduplicated: false, message: { kind: 'poll' } },
        },
        {
          choice_mode: 'single',
          option_count: 2,
          has_expiry: false,
          between: false,
        },
      ],
      [
        'a multi-choice poll with no close time',
        {
          body: { payload: { options: 'x', choice_mode: 'multi' } },
          result: { deduplicated: false, message: { kind: 'poll' } },
        },
        {
          choice_mode: 'multi',
          option_count: 0,
          has_expiry: false,
          between: false,
        },
      ],
      [
        'a text message',
        {
          body: {},
          result: { deduplicated: false, message: { kind: 'text' } },
        },
        null,
      ],
      [
        'a retried poll',
        { body: {}, result: { deduplicated: true, message: { kind: 'poll' } } },
        null,
      ],
    ],
    'announcement-posted': [
      [
        'an announcement',
        { result: { deduplicated: false, message: { kind: 'announcement' } } },
        {},
      ],
      [
        'a text message',
        { result: { deduplicated: false, message: { kind: 'text' } } },
        null,
      ],
    ],
  },
  'ChatController.setMessageFlag': {
    'message-flagged': [
      [
        'an Important flag',
        { body: { flag: 'important' } },
        { flag: 'important' },
      ],
      ['a lighter flag', { body: { flag: 'funny' } }, { flag: 'funny' }],
    ],
  },
  'ChatController.recordMessageAction': {
    'message-reacted': [
      [
        'a reaction',
        {
          body: { action_type: 'reaction:👍' },
          result: { deduplicated: false },
        },
        {},
      ],
      [
        'a repeated reaction',
        {
          body: { action_type: 'reaction:👍' },
          result: { deduplicated: true },
        },
        null,
      ],
      [
        'a vote',
        { body: { action_type: 'vote' }, result: { deduplicated: false } },
        null,
      ],
    ],
    'poll-voted': [
      [
        'a first vote',
        {
          body: { action_type: 'vote', payload: { option_id: 'a' } },
          result: { deduplicated: false, updated: false },
        },
        { surface: 'card', selected_count: 1, is_revote: false },
      ],
      [
        'a changed multi-choice vote',
        {
          body: { action_type: 'vote', payload: { option_id: ['a', 'b', 3] } },
          result: { deduplicated: false, updated: true },
        },
        { surface: 'card', selected_count: 2, is_revote: true },
      ],
      [
        'clearing a vote',
        {
          body: { action_type: 'vote', payload: { option_id: [] } },
          result: { deduplicated: false, updated: true },
        },
        null,
      ],
      [
        'a deduplicated vote',
        {
          body: { action_type: 'vote', payload: { option_id: 'a' } },
          result: { deduplicated: true },
        },
        null,
      ],
      [
        'a reaction',
        { body: { action_type: 'reaction:👍' }, result: {} },
        null,
      ],
    ],
  },
  'EventController.addAgendaItem': {
    'event-agenda-item-added': [
      [
        'from a chat message',
        { body: { from_message: { channel_id: 'c1', message_id: 'm1' } } },
        { from_chat: true },
      ],
      ['typed on the agenda', { body: {} }, { from_chat: false }],
    ],
  },
  'EventController.create': {
    'event-created': [
      [
        'a recurring event with a card',
        {
          result: {
            is_mandatory: true,
            recurrence_rule: 'FREQ=WEEKLY',
            check_in_zone: null,
            point_value: 0,
            card_posted: true,
          },
        },
        {
          is_mandatory: true,
          is_recurring: true,
          has_check_in_zone: false,
          has_point_value: false,
          posted_to_chat: true,
        },
      ],
      [
        'a one-off with points and a zone',
        {
          result: {
            is_mandatory: false,
            recurrence_rule: null,
            check_in_zone: { type: 'circle' },
            point_value: 5,
          },
        },
        {
          is_mandatory: false,
          is_recurring: false,
          has_check_in_zone: true,
          has_point_value: true,
          posted_to_chat: false,
        },
      ],
    ],
  },
  'InviteController.create': {
    'invite-created': [['a link', {}, { invite_method: 'link', count: 1 }]],
  },
  'InviteController.createChapterLink': {
    'invite-created': [
      ['a chapter link', {}, { invite_method: 'chapter-link', count: 1 }],
    ],
  },
  'InviteController.createWithEmails': {
    'invite-created': [
      [
        'emails',
        { result: { invites: [{}, {}] } },
        { invite_method: 'email', count: 2 },
      ],
    ],
  },
  'InviteController.redeem': {
    'invite-redeemed': [
      [
        'a redeem after Sign in with Apple',
        { result: { chapterId: 'c7' }, signInMethod: 'apple' },
        { sign_in_method: 'apple' },
      ],
      [
        'a redeem with no session user',
        { result: { chapterId: 'c7' } },
        { sign_in_method: null },
      ],
    ],
    'rush-candidate-joined': [
      [
        'an invite sent from a prospect',
        { result: { chapterId: 'c7', prospectJoined: true } },
        { by_hand: false },
      ],
      [
        'any other invite',
        { result: { chapterId: 'c7', prospectJoined: false } },
        null,
      ],
    ],
  },
  'MemberController.updateOnboarding': {
    'member-onboarding-completed': [
      ['completed', { body: { has_completed_onboarding: true } }, {}],
      ['reset', { body: { has_completed_onboarding: false } }, null],
    ],
  },
  'PhotoAlbumController.addPhotos': {
    'album-photos-added': [
      [
        'two uploads and one chat photo',
        {
          body: {
            uploads: [{ storage_path: 'a' }, { storage_path: 'b' }],
            chat_attachment_ids: ['c'],
          },
        },
        { upload_count: 2, chat_count: 1, limited: false },
      ],
      [
        "a new album's first photos, from a locked channel",
        {
          body: { chat_attachment_ids: ['c'], limited_to_channel_id: 'chan' },
        },
        { upload_count: 0, chat_count: 1, limited: true },
      ],
      ['no body', {}, { upload_count: 0, chat_count: 0, limited: false }],
    ],
  },
  'PhotoAlbumController.setChannelAlbum': {
    'channel-album-set': [
      ['on', { body: { following: true } }, { following: true }],
      ['off', { body: { following: false } }, { following: false }],
    ],
  },
  'PointsController.adjust': {
    'points-adjusted': [
      [
        'a fine',
        { result: { category: 'FINE', amount: -5, card_posted: false } },
        { category: 'FINE', direction: 'deduct', posted_to_chat: false },
      ],
      [
        'an award with a card',
        { result: { category: 'MANUAL', amount: 10, card_posted: true } },
        { category: 'MANUAL', direction: 'award', posted_to_chat: true },
      ],
    ],
  },
  'PollController.vote': {
    'poll-voted': [
      [
        'two options',
        { body: { option_indexes: [0, 2] } },
        { surface: 'page', selected_count: 2 },
      ],
      ['clearing a vote', { body: { option_indexes: [] } }, null],
    ],
  },
  'ReportController.attendance': {
    'report-generated': [
      [
        'a CSV',
        { query: { format: 'csv' } },
        { report_kind: 'attendance', format: 'csv' },
      ],
      ['the default', {}, { report_kind: 'attendance', format: 'json' }],
    ],
  },
  'ReportController.points': {
    'report-generated': [
      [
        'a PDF',
        { query: { format: 'pdf' } },
        { report_kind: 'points', format: 'pdf' },
      ],
    ],
  },
  'ReportController.roster': {
    'report-generated': [
      ['the default', {}, { report_kind: 'roster', format: 'json' }],
    ],
  },
  'ReportController.service': {
    'report-generated': [
      [
        'an unknown format read as the default',
        { query: { format: ['csv'] } },
        { report_kind: 'service', format: 'json' },
      ],
    ],
  },
  'RushController.create': {
    'rush-candidate-added': [
      [
        'an existing user with a card',
        { body: { user_id: 'u1' }, result: { card_posted: true } },
        { is_existing_user: true, posted_to_chat: true },
      ],
      [
        'a new name, no card due',
        { body: {}, result: {} },
        { is_existing_user: false, posted_to_chat: false },
      ],
    ],
  },
  // Counts and the mode only: an answer, a result or a name is never sent.
  'RushBountyController.post': {
    'rush-bounty-posted': [
      [
        'a bounty with places and a last day',
        {
          result: {
            points: 80,
            seats: 3,
            per_member: null,
            needs_prospect: false,
            ends_on: '2027-02-01',
          },
        },
        {
          points: 80,
          has_seats: true,
          has_limit: false,
          needs_prospect: false,
          has_end: true,
        },
      ],
    ],
  },
  'RushBountyController.turnIn': {
    'rush-bounty-turned-in': [
      [
        'naming a prospect',
        { result: { candidate_id: 'c1' } },
        { names_prospect: true },
      ],
    ],
  },
  'RushBountyController.confirm': {
    'rush-bounty-confirmed': [
      ['a paid claim', { result: { points_paid: 150 } }, { points: 150 }],
    ],
  },
  'RushBidVoteController.start': {
    'rush-bid-vote-started': [
      [
        'in the room',
        { result: { mode: 'room', names: [{}, {}, {}] } },
        { mode: 'room', name_count: 3 },
      ],
    ],
  },
  'RushBidVoteController.enterResults': {
    'rush-bid-vote-results-entered': [
      [
        'two results',
        {
          body: { results: [{ passed: true }, { passed: false }] },
          result: { mode: 'outside', names: [{}, {}] },
        },
        { mode: 'outside', name_count: 2 },
      ],
    ],
  },
  'RushBidVoteController.cast': {
    'rush-bid-vote-ballot-cast': [
      [
        'an answer',
        { body: { answer: 'no' }, result: { voted: 12, mode: 'until' } },
        { mode: 'until' },
      ],
    ],
  },
  'RushBidVoteController.closeName': {
    'rush-bid-vote-closed': [
      [
        'one name in the room, after another',
        {
          result: {
            mode: 'room',
            names: [{ status: 'closed' }, { status: 'closed' }],
            settled_count: 1,
            short_count: 0,
          },
        },
        { mode: 'room', settled_count: 1, short_count: 0 },
      ],
      [
        'a name that had closed already',
        {
          result: {
            mode: 'room',
            names: [{ status: 'closed' }],
            settled_count: 0,
            short_count: 0,
          },
        },
        { mode: 'room', settled_count: 0, short_count: 0 },
      ],
    ],
  },
  'RushBidVoteController.close': {
    'rush-bid-vote-closed': [
      [
        'a day vote kept open another day, one name still short',
        {
          result: {
            mode: 'until',
            names: [
              { status: 'closed', result: 'passed' },
              { status: 'closed', result: 'not_passed' },
              { status: 'too_few' },
            ],
            settled_count: 1,
            short_count: 1,
          },
        },
        { mode: 'until', settled_count: 1, short_count: 1 },
      ],
    ],
  },
  'RushBidVoteController.extend': {
    'rush-bid-vote-extended': [
      [
        'the short names open again',
        {
          result: {
            mode: 'until',
            names: [{ status: 'closed' }, { status: 'open' }],
          },
        },
        { mode: 'until', name_count: 1 },
      ],
    ],
  },
  'RushBidVoteController.end': {
    'rush-bid-vote-ended': [
      [
        'with one name left without a result',
        {
          result: {
            mode: 'room',
            names: [{ status: 'closed' }, { status: 'ended' }],
          },
        },
        { mode: 'room', name_count: 2, settled_count: 1 },
      ],
    ],
  },
  'RushMarkController.joined': {
    'rush-candidate-joined': [['marked by a member', {}, { by_hand: true }]],
  },
  'SemesterRolloverController.rollover': {
    'semester-rolled-over': [
      [
        'promoting new members',
        { body: { promote_new_members: true } },
        { promote_new_members: true },
      ],
      ['the default', { body: {} }, { promote_new_members: false }],
    ],
  },
  'ServiceEntryController.create': {
    'service-hours-logged': [
      [
        'hours without proof',
        {
          result: { duration_minutes: 90, proof_path: null, card_posted: true },
        },
        { duration_minutes: 90, has_proof: false, posted_to_chat: true },
      ],
    ],
  },
  'ServiceEntryController.review': {
    'service-hours-reviewed': [
      [
        'approved with a comment',
        {
          body: { review_comment: ' Thanks ' },
          result: { status: 'APPROVED' },
        },
        { status: 'APPROVED', has_comment: true },
      ],
      [
        'rejected with a blank comment',
        { body: { review_comment: '  ' }, result: { status: 'REJECTED' } },
        { status: 'REJECTED', has_comment: false },
      ],
    ],
  },
  'StudySessionController.stop': {
    'study-session-stopped': [
      [
        'a stopped timer',
        { result: { status: 'COMPLETED', total_foreground_minutes: 42 } },
        { outcome: 'completed', duration_minutes: 42 },
      ],
    ],
  },
  'StudyHoursController.setRequirements': {
    'study-hours-set': [
      [
        'three hours a week for five members, one of whom had it already',
        {
          body: {
            user_ids: ['a', 'b', 'c', 'd', 'e'],
            minutes: 180,
            kind: 'weekly',
          },
          result: { changed: 4 },
        },
        // Counts, never who.
        { kind: 'weekly', minutes: 180, count: 4 },
      ],
    ],
  },
  'TaskController.requestExtension': {
    'task-extension-requested': [
      [
        'a day approved at once',
        {
          result: {
            extension: { auto_approved: true, needs_officer: null },
            now_blocked: false,
          },
        },
        { auto_approved: true, needs_officer: 'none', now_blocked: false },
      ],
      [
        'more than a day, to an officer',
        {
          result: {
            extension: { auto_approved: false, needs_officer: 'over_a_day' },
            now_blocked: false,
          },
        },
        {
          auto_approved: false,
          needs_officer: 'over_a_day',
          now_blocked: false,
        },
      ],
    ],
  },
  'TaskController.create': {
    'task-created': [
      [
        'a self-assigned task with a card',
        {
          result: {
            assignee_id: 'u1',
            created_by: 'u1',
            point_reward: null,
            proof_kind: 'none',
            photos: [],
            card_posted: true,
          },
        },
        {
          assigned_to_self: true,
          audience: 'person',
          followed: false,
          group_size: 1,
          has_due_time: false,
          has_point_reward: false,
          has_reference_photo: false,
          has_subtasks: false,
          proof_kind: 'none',
          posted_to_chat: true,
          repeats: false,
        },
      ],
      [
        'an assigned task with points',
        {
          body: { subtasks: ['Mop the floor'] },
          result: {
            assignee_id: 'u2',
            created_by: 'u1',
            point_reward: 5,
            due_at: '2026-11-14T22:00:00.000Z',
            photos: [{ storage_path: 'chapters/c1/tasks/p1/mess.jpg' }],
            proof_kind: 'photo',
            series_id: 's1',
          },
        },
        {
          assigned_to_self: false,
          audience: 'person',
          followed: false,
          group_size: 1,
          has_due_time: true,
          has_point_reward: true,
          has_reference_photo: true,
          has_subtasks: true,
          proof_kind: 'photo',
          posted_to_chat: false,
          repeats: true,
        },
      ],
      [
        'a task for everyone',
        {
          body: { audience: 'everyone' },
          result: {
            assignee_id: 'u1',
            created_by: 'u1',
            point_reward: null,
            proof_kind: 'none',
            photos: [],
            group: {
              id: 'g1',
              audience: 'everyone',
              total: 20,
              done: 0,
              confirmed: 0,
            },
          },
        },
        {
          assigned_to_self: false,
          audience: 'everyone',
          followed: false,
          group_size: 20,
          has_due_time: false,
          has_point_reward: false,
          has_reference_photo: false,
          has_subtasks: false,
          proof_kind: 'none',
          posted_to_chat: false,
          repeats: false,
        },
      ],
    ],
  },
  'OpenTaskController.create': {
    'open-task-created': [
      [
        'for a role, with points and a due time',
        {
          result: {
            scope: 'role',
            subtask_titles: ['Bring tape'],
            point_reward: 10,
            due_at: '2026-11-20T22:00:00.000Z',
            proof_kind: 'photo',
            eligible_count: 7,
          },
        },
        {
          scope: 'role',
          eligible_count: 7,
          has_due_time: true,
          has_point_reward: true,
          has_subtasks: true,
          proof_kind: 'photo',
        },
      ],
      [
        'for the chapter',
        {
          result: {
            scope: 'chapter',
            subtask_titles: [],
            point_reward: null,
            due_at: null,
            proof_kind: 'none',
            eligible_count: 30,
          },
        },
        {
          scope: 'chapter',
          eligible_count: 30,
          has_due_time: false,
          has_point_reward: false,
          has_subtasks: false,
          proof_kind: 'none',
        },
      ],
    ],
  },
  'OpenTaskController.claim': {
    'open-task-claimed': [
      ['claimed by a member', {}, { assigned_by_officer: false }],
    ],
  },
  'OpenTaskController.assign': {
    'open-task-claimed': [
      ['handed out by an officer', {}, { assigned_by_officer: true }],
    ],
  },
  'TaskController.updateStatus': {
    'task-status-changed': [
      [
        'in progress',
        { body: { status: 'IN_PROGRESS' } },
        {
          status: 'IN_PROGRESS',
          has_proof_photo: false,
          has_proof_link: false,
          has_completion_note: false,
        },
      ],
      [
        'done with proof',
        {
          body: {
            status: 'COMPLETED',
            proof_photo_paths: ['chapters/c1/tasks/p2/done.jpg'],
          },
        },
        {
          status: 'COMPLETED',
          has_proof_photo: true,
          has_proof_link: false,
          has_completion_note: false,
        },
      ],
      [
        'done again with a link and a reply',
        {
          body: {
            status: 'COMPLETED',
            proof_link: 'https://example.com',
            completion_note: 'Fixed',
          },
        },
        {
          status: 'COMPLETED',
          has_proof_photo: false,
          has_proof_link: true,
          has_completion_note: true,
        },
      ],
    ],
  },
  'TaskController.rejectCompletion': {
    'task-completion-rejected': [
      [
        'sent back',
        { body: { comment: 'Blurry' } },
        { asked_for_photo: false },
      ],
      [
        'sent back asking for a photo',
        { body: { comment: 'Blurry', require_photo: true } },
        { asked_for_photo: true },
      ],
    ],
  },
};

/** The chapter a route without `ChapterGuard` takes from its result. */
const CHAPTER_CASES: Record<string, [Partial<FeatureEventInput>, string]> = {
  'ChapterController.onboard/chapter-onboarded': [
    { body: {}, result: { id: 'c9', org_archetype: 'ifc' } },
    'c9',
  ],
  'InviteController.redeem/invite-redeemed': [
    { result: { chapterId: 'c7' } },
    'c7',
  ],
  'InviteController.redeem/rush-candidate-joined': [
    { result: { chapterId: 'c7', prospectJoined: true } },
    'c7',
  ],
};

function fullInput(input: Partial<FeatureEventInput>): FeatureEventInput {
  return { body: {}, params: {}, query: {}, result: undefined, ...input };
}

describe('feature event describers (#593)', () => {
  let handlers: Map<string, readonly FeatureEventMetadata[]>;

  beforeAll(async () => {
    handlers = new Map(
      [...(await decoratedHandlers())].map(([key, h]) => [key, h.events]),
    );
  });

  function metadata(key: string, name: string): FeatureEventMetadata {
    const found = handlers.get(key)?.find((event) => event.name === name);
    if (!found) throw new Error(`${key} has no @FeatureEvent('${name}')`);
    return found;
  }

  const rows = Object.entries(CASES).flatMap(([key, events]) =>
    Object.entries(events).flatMap(([name, cases]) =>
      (cases ?? []).map(
        ([label, input, expected]) =>
          [key, name, label, input, expected] as const,
      ),
    ),
  );

  it.each(rows)('%s %s: %s', (key, name, _label, input, expected) => {
    const { describe: describer } = metadata(key, name);
    const described = describer ? describer(fullInput(input)) : {};
    expect(described).toEqual(expected);
  });

  it.each(Object.entries(CHAPTER_CASES))(
    '%s takes its chapter from the result',
    (keyAndName, [input, chapterId]) => {
      const [key, name] = keyAndName.split('/');
      expect(metadata(key, name).chapterId?.(fullInput(input))).toBe(chapterId);
    },
  );

  it('has a case for every describer and every chapter option', () => {
    const missing = [...handlers].flatMap(([key, events]) =>
      events.flatMap((event) => [
        ...(event.describe && !CASES[key]?.[event.name]?.length
          ? [`${key}/${event.name}: no describer case`]
          : []),
        ...(event.chapterId && !CHAPTER_CASES[`${key}/${event.name}`]
          ? [`${key}/${event.name}: no chapter case`]
          : []),
      ]),
    );
    expect(missing).toEqual([]);
  });
});
