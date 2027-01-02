/**
 * Server-side feature events (#593): the main action of each feature, recorded
 * by the API when the request that performs it succeeds, so PostHog sees web
 * and mobile usage from one place.
 *
 * Each entry names:
 *  - `feature`: the `MODULE_CATALOG` key (`@repo/org-archetypes`) the action
 *    belongs to, stamped on the event as the `feature` property so usage can be
 *    broken down by module;
 *  - `properties`: the **only** property keys the event may carry. This is an
 *    allowlist, checked at compile time on each `@FeatureEvent` describer and
 *    again at runtime by `FeatureEventInterceptor`. The shared
 *    `FORBIDDEN_ANALYTICS_PROPERTY_KEYS` denylist can't do this job alone: it
 *    doesn't know `title` or `details` hold content.
 *
 * A property describes the action's shape, never its content: no titles,
 * bodies, descriptions, free-text reasons or comments, names, emails,
 * coordinates, file or folder names, money amounts, or another member's id. A
 * string value comes from a closed set (a DTO `@IsIn`/`@IsEnum`, or a value
 * the server derives), never from free text.
 *
 * Names are domain-first past participles in kebab-case, like the rest of the
 * API's events. Each is used by at least one `@FeatureEvent` handler, and
 * `spec/behavior/observability.md` § Feature Events lists the same set; both
 * are checked by `feature-events.spec.ts`.
 */
export const FEATURE_EVENTS = {
  // Events and attendance
  'event-created': {
    feature: 'events',
    properties: [
      'is_mandatory',
      'is_recurring',
      'has_check_in_zone',
      'has_point_value',
      'posted_to_chat',
    ],
  },
  'attendance-checked-in': {
    feature: 'events',
    properties: ['method', 'has_location'],
  },
  'attendance-marked': {
    feature: 'events',
    properties: ['status', 'has_excuse'],
  },
  'attendance-marked-by-hand': {
    feature: 'events',
    properties: ['status', 'count'],
  },
  // The roll call (#6288): a tick, or an untick.
  'attendance-roll-call': {
    feature: 'events',
    properties: ['ticked'],
  },
  // Take attendance (#6449): one mark set or cleared, and "Mark all here".
  // `study_minutes_set`: the host picked the study time by hand (#8758).
  'attendance-mark-set': {
    feature: 'events',
    properties: ['status', 'study_minutes_set'],
  },
  'attendance-marked-all-here': {
    feature: 'events',
    properties: ['count'],
  },
  // An item added to a meeting's agenda by anyone invited (#7689): whether
  // it came from a chat message, never its words.
  'event-agenda-item-added': {
    feature: 'events',
    properties: ['from_chat'],
  },
  // Absence excuses (#3735): never the reason a member wrote.
  'event-excuse-sent': {
    feature: 'events',
    properties: [],
  },
  'event-excuse-edited': {
    feature: 'events',
    properties: [],
  },
  'event-excuse-decided': {
    feature: 'events',
    properties: ['decision'],
  },

  // Meetings (#4312): minutes written by hand. Only the type and which
  // sections hold something, never a word of the minutes.
  'meeting-started': {
    feature: 'meetings',
    properties: ['meeting_type', 'from_new_event'],
  },
  'meeting-posted': {
    feature: 'meetings',
    properties: ['meeting_type', 'has_decisions', 'has_action_items'],
  },
  // Minutes deleted, and brought back with Undo. No property: nothing about
  // the minutes.
  'meeting-deleted': { feature: 'meetings', properties: [] },
  'meeting-restored': { feature: 'meetings', properties: [] },
  // Posted minutes sent to a channel as a card (#7285).
  'minutes-sent-to-channel': { feature: 'meetings', properties: ['has_note'] },
  // An officer asks for minutes drafted from their notes (#4312). No
  // property: the AI call itself is counted by the gateway's own event.
  'meeting-draft-requested': {
    feature: 'meetings',
    properties: [],
  },
  // An officer's recording finished uploading and its transcription was
  // queued (#712). No property: nothing about the file, and the provider
  // call is counted by the gateway's own event.
  'meeting-recording-uploaded': {
    feature: 'meetings',
    properties: [],
  },
  // A minutes file was uploaded beside Frapp's minutes (#6313). No
  // property: nothing about the file.
  'meeting-minutes-file-uploaded': {
    feature: 'meetings',
    properties: [],
  },

  // Tasks
  'task-created': {
    feature: 'tasks',
    properties: [
      'assigned_to_self',
      // `person`, or the group it went to: `everyone` (#4295 step 3),
      // `people`, `role` or `group` (2026-11-18), or `tier` (#5473); and how
      // many copies it made.
      'audience',
      // Whether a tier, role or group follows it (#5473).
      'followed',
      'group_size',
      'has_due_time',
      'has_point_reward',
      'has_reference_photo',
      'has_subtasks',
      'posted_to_chat',
      'proof_kind',
      'repeats',
    ],
  },
  'task-status-changed': {
    feature: 'tasks',
    properties: [
      'status',
      'has_proof_photo',
      'has_proof_link',
      'has_completion_note',
    ],
  },
  'task-completion-confirmed': { feature: 'tasks', properties: [] },
  'task-completion-rejected': {
    feature: 'tasks',
    properties: ['asked_for_photo'],
  },
  // Asking for more time (#6096): asked, then approved or declined by an
  // officer (an automatic approval is `auto_approved` on the ask).
  'task-extension-requested': {
    feature: 'tasks',
    properties: ['auto_approved', 'needs_officer', 'now_blocked'],
  },
  'task-extension-approved': { feature: 'tasks', properties: [] },
  'task-extension-declined': { feature: 'tasks', properties: [] },
  // Tasks up for grabs (2026-11-18): posted, then claimed or handed out.
  'open-task-created': {
    feature: 'tasks',
    properties: [
      'scope',
      'eligible_count',
      'has_due_time',
      'has_point_reward',
      'has_subtasks',
      'proof_kind',
    ],
  },
  'open-task-claimed': {
    feature: 'tasks',
    properties: ['assigned_by_officer'],
  },

  // Polls (a poll is a chat message of kind `poll`)
  'poll-created': {
    feature: 'polls',
    properties: ['choice_mode', 'option_count', 'has_expiry', 'between'],
  },
  'poll-voted': {
    feature: 'polls',
    properties: ['surface', 'selected_count', 'is_revote'],
  },

  // Points
  'points-adjusted': {
    feature: 'points',
    properties: ['category', 'direction', 'posted_to_chat'],
  },

  // Service hours
  'service-hours-logged': {
    feature: 'hours',
    properties: ['duration_minutes', 'has_proof', 'posted_to_chat'],
  },
  'service-hours-reviewed': {
    feature: 'hours',
    properties: ['status', 'has_comment'],
  },

  // Study hours (#8758). The timer a member runs alone, and what a member
  // owes: `minutes` is the amount set, `count` how many members it changed.
  'study-session-started': { feature: 'hours', properties: [] },
  'study-session-stopped': {
    feature: 'hours',
    properties: ['outcome', 'duration_minutes'],
  },
  'study-session-removed': { feature: 'hours', properties: [] },
  'study-hours-set': {
    feature: 'hours',
    properties: ['kind', 'minutes', 'count'],
  },
  'study-hours-cleared': { feature: 'hours', properties: [] },

  // Chat
  'message-sent': {
    feature: 'chat',
    properties: ['kind', 'is_reply', 'attachment_count', 'between', 'direct'],
  },
  'announcement-posted': { feature: 'announcements', properties: [] },
  'message-forwarded': { feature: 'chat', properties: ['has_comment'] },
  'message-reacted': { feature: 'chat', properties: [] },
  'message-flagged': { feature: 'chat', properties: ['flag'] },
  'dm-opened': { feature: 'chat', properties: [] },
  'channel-created': {
    feature: 'chat',
    properties: ['type', 'is_read_only', 'has_category'],
  },
  // `count`: the channels in the section saved, and the chapter's categories.
  'channels-arranged': { feature: 'chat', properties: ['count'] },
  'categories-arranged': { feature: 'chat', properties: ['count'] },
  'message-reported': { feature: 'chat', properties: ['reason', 'to'] },
  // Between chapters. Who was blocked is never sent.
  'shared-person-blocked': { feature: 'chat', properties: [] },
  'shared-person-unblocked': { feature: 'chat', properties: [] },
  // How many were found. What was typed is never sent.
  'outside-people-searched': { feature: 'chat', properties: ['results'] },
  // Letting people at other chapters find them, or stopping. No school is sent.
  'chat-findable-changed': { feature: 'chat', properties: ['on'] },
  // `again` while their earlier report there is still open.
  'conversation-reported': { feature: 'chat', properties: ['reason', 'again'] },
  // What someone did with a request they were sent, under their own chapter:
  // whose it was is never sent.
  'shared-request-declined': { feature: 'chat', properties: ['block'] },
  'shared-request-reported': {
    feature: 'chat',
    properties: ['reason', 'again'],
  },

  // Documents and backwork
  'document-uploaded': {
    feature: 'documents',
    properties: ['has_document_type', 'has_folder', 'to_event'],
  },
  'document-viewed': { feature: 'documents', properties: [] },
  // A new version of an uploaded file (#6055): the same row, a new file.
  'document-version-uploaded': { feature: 'documents', properties: [] },
  // One per batch a folder import files (#2242): counts only, since types
  // and folders are chapter-chosen names.
  'documents-imported': {
    feature: 'documents',
    properties: ['count', 'typed_count', 'filed_count'],
  },
  'backwork-uploaded': {
    feature: 'backwork',
    properties: ['assignment_type', 'is_redacted', 'tag_count'],
  },
  'backwork-viewed': { feature: 'backwork', properties: [] },
  // Photos (#6263): counts only, never a title or a file.
  'album-created': { feature: 'chat', properties: [] },
  'album-photos-added': {
    feature: 'chat',
    // `limited`: the member was told only a locked channel's readers see the album.
    properties: ['upload_count', 'chat_count', 'limited'],
  },
  // A channel's "Keep a photo album" switch (#6438): on or off, nothing else.
  'channel-album-set': { feature: 'chat', properties: ['following'] },
  // The upload page (#9546), one event a request: counts only. `status` is
  // the closed list of how an AI call ended.
  'backwork-files-added': {
    feature: 'backwork',
    properties: [
      'count',
      'refused_count',
      'redacted_count',
      'unsure_count',
      'pages_unchecked_count',
    ],
  },
  'backwork-files-sorted': {
    feature: 'backwork',
    properties: ['status', 'count', 'sorted_count', 'unsure_count'],
  },
  'backwork-names-looked-for': {
    feature: 'backwork',
    properties: ['status', 'page_count', 'name_count', 'unsure_count'],
  },
  // One per publish call from the drafts (#5208): counts only.
  'backwork-drafts-published': {
    feature: 'backwork',
    properties: ['count', 'failed_count'],
  },
  // One per call that takes files off the upload page (#9572).
  'backwork-drafts-deleted': { feature: 'backwork', properties: ['count'] },

  // Recruitment
  'rush-candidate-added': {
    feature: 'rush',
    properties: ['is_existing_user', 'posted_to_chat'],
  },
  'rush-candidate-bid': { feature: 'rush', properties: [] },
  'rush-candidate-bid-undone': { feature: 'rush', properties: [] },
  'rush-candidate-said-no': { feature: 'rush', properties: [] },
  'rush-candidate-said-no-undone': { feature: 'rush', properties: [] },
  // `by_hand`: false when they joined Frapp with an invite sent from their
  // prospect, true when a member marked them.
  'rush-candidate-joined': { feature: 'rush', properties: ['by_hand'] },
  'rush-candidate-joined-undone': { feature: 'rush', properties: [] },
  // The chapter's vote on bids (#7674): its mode and counts of names. Never a
  // result, and never an answer: a ballot is secret.
  'rush-bid-vote-started': {
    feature: 'rush',
    properties: ['mode', 'name_count'],
  },
  'rush-bid-vote-results-entered': {
    feature: 'rush',
    properties: ['mode', 'name_count'],
  },
  'rush-bid-vote-ballot-cast': { feature: 'rush', properties: ['mode'] },
  'rush-bid-vote-closed': {
    feature: 'rush',
    properties: ['mode', 'settled_count', 'short_count'],
  },
  'rush-bid-vote-extended': {
    feature: 'rush',
    properties: ['mode', 'name_count'],
  },
  'rush-bid-vote-ended': {
    feature: 'rush',
    properties: ['mode', 'name_count', 'settled_count'],
  },
  // The bounty board (#9507): a bounty's shape and points, never its words,
  // the proof or a prospect.
  'rush-bounty-posted': {
    feature: 'rush',
    properties: [
      'points',
      'has_seats',
      'has_limit',
      'needs_prospect',
      'has_end',
    ],
  },
  'rush-bounty-changed': { feature: 'rush', properties: [] },
  'rush-bounty-ended': { feature: 'rush', properties: [] },
  'rush-bounty-taken': { feature: 'rush', properties: [] },
  'rush-bounty-turned-in': { feature: 'rush', properties: ['names_prospect'] },
  'rush-bounty-given-back': { feature: 'rush', properties: [] },
  'rush-bounty-confirmed': { feature: 'rush', properties: ['points'] },
  'rush-bounty-sent-back': { feature: 'rush', properties: [] },

  // Reports
  'report-generated': {
    feature: 'reports',
    properties: ['report_kind', 'format'],
  },

  // Members and chapter setup
  'invite-created': {
    feature: 'members',
    properties: ['invite_method', 'count'],
  },
  'invite-redeemed': { feature: 'members', properties: ['sign_in_method'] },
  'member-onboarding-completed': { feature: 'members', properties: [] },
  'profile-photo-updated': { feature: 'members', properties: [] },
  'role-updated': {
    feature: 'members',
    properties: [
      'section',
      'included_in_events',
      'included_in_tasks',
      'included_in_study_hours',
      'included_in_points',
    ],
  },
  'chapter-onboarded': {
    feature: 'chapter-settings',
    properties: ['archetype', 'from_directory', 'from_link', 'sign_in_method'],
  },
  'semester-rolled-over': {
    feature: 'chapter-settings',
    properties: ['promote_new_members'],
  },
  'chapter-config-updated': {
    feature: 'chapter-settings',
    properties: ['section'],
  },
  'checkout-started': { feature: 'billing', properties: ['interval'] },
  'billing-interval-set': { feature: 'billing', properties: ['interval'] },
  // `flow`: the task the portal opened on, or `home` for its own page.
  'billing-portal-opened': { feature: 'billing', properties: ['flow'] },
  'plan-canceled': { feature: 'billing', properties: ['reason', 'at_once'] },
  'plan-kept': { feature: 'billing', properties: [] },
  'plan-offer-taken': {
    feature: 'billing',
    properties: ['offer', 'while_canceling', 'reason'],
  },
  'summer-off-ended': { feature: 'billing', properties: ['paid'] },
} as const satisfies Record<string, FeatureEventDefinition>;

export interface FeatureEventDefinition {
  readonly feature: string;
  readonly properties: readonly string[];
}

export type FeatureEventName = keyof typeof FEATURE_EVENTS;

/** The property keys a feature event may carry. */
export type FeatureEventPropertyKey<N extends FeatureEventName> =
  (typeof FEATURE_EVENTS)[N]['properties'][number];

/** A feature event's properties: any subset of its allowlist, scalar values. */
export type FeatureEventProperties<N extends FeatureEventName> = {
  [K in FeatureEventPropertyKey<N>]?: string | number | boolean | null;
};
