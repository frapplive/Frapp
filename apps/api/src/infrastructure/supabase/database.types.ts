import type { SupabaseClient } from '@supabase/supabase-js';
import type { FrappLink, SuggestionCard } from '@repo/validation';
import type { PlanCancellation } from '#domain/repositories/plan-cancellation.repository.interface';
import type {
  ChapterReferral,
  PlanCredit,
} from '#domain/repositories/plan-credit.repository.interface';
import type {
  AcceptSharedRequestRead,
  ActivityCardReads,
  ActivityItemRead,
  ActivityItemSnooze,
  ActivityLayout,
  ActivityRecapPush,
  ActivityTaskReads,
  ActivityUnreadStart,
  AddPhotosOutcome,
  AiConnection,
  AiReport,
  AiRun,
  AiSuggestion,
  AiSuggestionChange,
  AskConversationRow,
  AskConversationTurnRow,
  AskFeedbackRow,
  AskPhotoRow,
  AskTraceRow,
  AskTraceStepRow,
  AttendanceMark,
  AttendanceMarkWrite,
  BackworkCourse,
  BackworkDepartment,
  BackworkDraftFields,
  BackworkProfessor,
  BackworkResource,
  BirthdayPost,
  CalendarFeed,
  ChannelPhotoAttachment,
  ChannelReadReceipt,
  Chapter,
  ChapterActivationMilestone,
  ChapterAiSettings,
  ChapterAuditLog,
  ChapterCouncilEmailOffRow,
  ChapterCouncilEvent,
  ChapterCouncilMatches,
  ChapterCouncilRoleRow,
  ChapterCustomField,
  ChapterDirectoryEntry,
  ChapterDirectoryRequest,
  ChapterDocument,
  ChapterDocumentFolder,
  ChapterDocumentFolderAccessResult,
  ChapterDocumentFolderInsideResult,
  ChapterDocumentStar,
  ChapterDocumentType,
  ChapterDriveAccess,
  ChapterDriveAccessAccount,
  ChapterDriveAccessFolder,
  ChapterDriveConnection,
  ChapterDriveLink,
  ChapterDuesConfig,
  ChapterGoalRow,
  ChapterGroup,
  ChapterGroupMembership,
  ChapterInterestForm,
  ChapterInterestFormLabel,
  ChapterPointsConfig,
  ChapterReleaseRing,
  ChapterServiceConfig,
  ChapterWorkflow,
  ChatChannel,
  ChatChannelCategory,
  ChatChannelReader,
  ChatChannelRow,
  ChatChannelSeatRow,
  ChatFindableSetting,
  ChatFormResponse,
  ChatForwardedMessage,
  ChatLinkMemberState,
  ChatLinkPreview,
  ChatLinkPreviewRow,
  ChatMemberBlock,
  ChatMessage,
  ChatMessageAction,
  ChatMessageAttachment,
  ChatMessageImportantSeen,
  ChatMessageLink,
  ChatMessageReminder,
  ChatMessageReportRow,
  ChatMute,
  ChatNotificationPreference,
  ChatPushDispatch,
  ChatReactionPush,
  ChatReportReason,
  ChatScheduledMessage,
  ChatSharedSeatRow,
  ChatSharedStop,
  ChatSidebarPin,
  ChatSidebarPreferences,
  ChatThreadFollow,
  ClaimedCouncilReviewMail,
  ClaimedCouncilSchoolMail,
  ClaimedSuggestionMail,
  ClassMemberOrder,
  ContactEmailCode,
  ContactEmails,
  CorpusCandidate,
  CorpusSource,
  CouncilChapterInviteRow,
  CouncilChapterRow,
  CouncilCheckInResult,
  CouncilEvent,
  CouncilEventChapterRow,
  CouncilEventCheckInRow,
  CouncilEventCount,
  CouncilEventGoing,
  CouncilEventPerson,
  CouncilInvitePick,
  CouncilJobRole,
  CouncilOfficerRow,
  CouncilPnmAccessLogRow,
  CouncilRecruitmentSeason,
  CouncilReview,
  CouncilReviewFacts,
  CouncilRoleHolder,
  CouncilSchoolShareRow,
  DecideCouncilReviewResult,
  DeletedMinutes,
  DiscordAuthorLink,
  DiscordOAuthState,
  DocumentFolderCount,
  Event,
  EventAgendaSuggestion,
  EventAgendaSuggestionRun,
  EventAttendance,
  EventCheckInScreen,
  EventExcuse,
  EventType,
  FinancialInvoice,
  FinancialTransaction,
  FollowedThreadUnread,
  FrappReport,
  GifFavorite,
  GoogleCalendarConnection,
  GoogleCalendarOAuthState,
  ImportantMessageRow,
  InterestFormSubmission,
  InterestFormVerification,
  Invite,
  InviteShare,
  JoinRequest,
  LakeChapterWeek,
  LakeState,
  ListedChatChannel,
  Meeting,
  MeetingActionItemMessageLink,
  MeetingActionItemTaskLink,
  MeetingDateReminder,
  MeetingDraft,
  MeetingLiveRecording,
  MeetingMinutesFile,
  MeetingMinutesRequest,
  MeetingNextAgendaItem,
  MeetingNoMinutes,
  MeetingNote,
  MeetingRecording,
  MeetingSummary,
  MeetingTemplate,
  Member,
  MemberAppSeen,
  MemberCustomFieldValueRow,
  MemberNudge,
  MemberNudgeSettings,
  MemberThreadRow,
  MessageReaction,
  NewFrappPreview,
  Notification,
  NotificationPreference,
  OpenCouncilReviewResult,
  OpenJoinRequest,
  OpenTask,
  OutsideChapterRow,
  OutsidePersonCardRow,
  OutsidePersonRow,
  PhotoAlbum,
  PhotoAlbumPhoto,
  PhotoAlbumSummary,
  PledgeClass,
  PledgeClassAssignment,
  Pnm,
  PnmCouncilRegistration,
  PnmDuplicateDismissal,
  PnmInterest,
  PnmMerge,
  PointTransaction,
  PollVote,
  PredictionAnswer,
  PredictionMarket,
  PredictionQuestion,
  PredictionStake,
  PushReceiptTicket,
  PushToken,
  ReceivedSharedRequestRow,
  ReleaseRingParts,
  ReportSharedPersonRead,
  ReportSharedRequestRead,
  RestoreMinutesOutcome,
  Role,
  RoleEmail,
  RoleTier,
  ScheduledNotificationDispatch,
  School,
  SchoolChapter,
  SchoolCouncil,
  SchoolEmailDomain,
  SchoolEmailVerification,
  SchoolMember,
  SchoolSearchRow,
  SchoolSlug,
  SemesterArchive,
  SendSharedRequestRead,
  SentSharedRequestRow,
  ServiceEntry,
  ServiceLeaderboardRow,
  SharedConversationPeopleRead,
  SharedConversationRow,
  SharedDmRow,
  SharedFinderState,
  SharedGroupRow,
  SharedReportAbout,
  StartSharedDmRead,
  StartSharedGroupRead,
  StripeWebhookEvent,
  StudyHourRequirement,
  StudyHoursEntry,
  StudyHoursTotals,
  StudyRequirementKind,
  StudySession,
  SuggestionAudience,
  SuggestionBlockRow,
  SuggestionCommentRow,
  SuggestionListResult,
  SuggestionReadResult,
  SuggestionReportRow,
  SuggestionRow,
  SuggestionUpvoteRow,
  Task,
  TaskExtensionRequest,
  TaskGroup,
  TaskPhoto,
  TaskReadDetails,
  TaskReminder,
  TaskSeries,
  TaskSubtask,
  TenantSlug,
  User,
  UserAiConsent,
  UserBlock,
  UserDisplayIdentity,
  UserReleaseRing,
  UserSettings,
  VisibleAlbumPhoto,
  WaitlistSignup,
} from '#domain/entities';
import type {
  RushCandidateContact,
  RushCandidateNote,
  RushCandidateRating,
  RushCandidateTag,
  RushSettingsRow,
  RushStage,
  RushTag,
} from '#domain/entities/rush-pipeline.entity';
import type {
  RushBidVote,
  RushBidVoteBallot,
  RushBidVoteName,
  RushBidVoteNameReading,
  RushBidVoteVoter,
} from '#domain/entities/rush-bid-vote.entity';
import type {
  RushBounty,
  RushBountyClaim,
  RushBountySeason,
  RushPointEntry,
} from '#domain/entities/rush-bounty.entity';
import type { RushCandidateTableRow } from '#domain/entities/rush-candidate.entity';
import type { ActivityMemberReads } from '#domain/repositories/activity-item-read.repository.interface';
import type { ActivityEventReads } from '#domain/repositories/event.repository.interface';
import type { ActivityMinutesReadRows } from '#domain/repositories/meeting.repository.interface';
import type { StripeWebhookClaimOutcome } from '#domain/repositories/stripe-webhook-event.repository.interface';

/**
 * @public Nothing imports it, but the exported `Database` type names it, and
 * the API compiles with declarations on, so it has to stay exported.
 */
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

/**
 * Flatten an interface into an anonymous mapped type so it satisfies
 * postgrest-js's `Record<string, unknown>` constraint (interfaces have no
 * implicit index signature; a mapped type does). Same trick as `Row`.
 *
 * Insert/Update used to be a bare `Record<string, unknown>`, which is why
 * every `.insert()` / `.update()` needed `as never` — `Partial<Entity>` is an
 * interface and is not assignable to that index signature. Mapping the
 * entity's keys keeps GenericSchema bound *and* lets `TablesInsert<'tasks'>`
 * type-check at the write boundary.
 */
type TableRow<Row> = { [K in keyof Row]: Row[K] };
type TableInsert<Row> = { [K in keyof Row]?: Row[K] };
type TableUpdate<Row> = { [K in keyof Row]?: Row[K] };

type TableDefinition<Row> = {
  Row: TableRow<Row>;
  Insert: TableInsert<Row>;
  Update: TableUpdate<Row>;
  Relationships: {
    foreignKeyName: string;
    columns: string[];
    isOneToOne?: boolean;
    referencedRelation: string;
    referencedColumns: string[];
  }[];
};

/** One billing reminder a chapter's officers were sent. */
export type BillingReminderRow = {
  chapter_id: string;
  kind: string;
  due_on: string;
  claimed_at: string;
};

/** `20261224071727` (#8877): who brought whom in. */
export type ChapterReferralRow = ChapterReferral & {
  from_chapter_id: string;
};

export type PlanCreditRow = PlanCredit & {
  claimed_at: string | null;
  told_at: string | null;
};

/** What an officer said on the cancel screen. */
export type PlanCancellationRow = PlanCancellation & {
  created_at: string;
  emailed_at: string | null;
};

export interface Database {
  public: {
    Tables: {
      activity_item_reads: TableDefinition<ActivityItemRead>;
      activity_item_snoozes: TableDefinition<ActivityItemSnooze>;
      activity_layouts: TableDefinition<ActivityLayout>;
      activity_recap_pushes: TableDefinition<ActivityRecapPush>;
      activity_unread_starts: TableDefinition<ActivityUnreadStart>;
      ai_ask_conversation_turns: TableDefinition<AskConversationTurnRow>;
      ai_ask_conversations: TableDefinition<AskConversationRow>;
      ai_ask_feedback: TableDefinition<AskFeedbackRow>;
      ai_ask_photos: TableDefinition<AskPhotoRow>;
      ai_ask_trace_steps: TableDefinition<AskTraceStepRow>;
      ai_ask_traces: TableDefinition<AskTraceRow>;
      ai_connections: TableDefinition<AiConnection>;
      ai_reports: TableDefinition<AiReport>;
      ai_runs: TableDefinition<AiRun>;
      ai_suggestion_changes: TableDefinition<AiSuggestionChange>;
      ai_suggestions: TableDefinition<AiSuggestion>;
      backwork_courses: TableDefinition<BackworkCourse>;
      backwork_departments: TableDefinition<BackworkDepartment>;
      backwork_professors: TableDefinition<BackworkProfessor>;
      backwork_resources: TableDefinition<BackworkResource>;
      /** `20261224011701` (#8877): the billing reminders already sent. */
      billing_reminders: TableDefinition<BillingReminderRow>;
      birthday_posts: TableDefinition<BirthdayPost>;
      calendar_feeds: TableDefinition<CalendarFeed>;
      channel_read_receipts: TableDefinition<ChannelReadReceipt>;
      chapter_activation_milestones: TableDefinition<ChapterActivationMilestone>;
      chapter_ai_settings: TableDefinition<ChapterAiSettings>;
      chapter_audit_log: TableDefinition<ChapterAuditLog>;
      chapter_council_email_off: TableDefinition<ChapterCouncilEmailOffRow>;
      chapter_council_roles: TableDefinition<ChapterCouncilRoleRow>;
      chapter_custom_fields: TableDefinition<ChapterCustomField>;
      chapter_directory: TableDefinition<ChapterDirectoryEntry>;
      chapter_directory_requests: TableDefinition<ChapterDirectoryRequest>;
      chapter_document_folders: TableDefinition<ChapterDocumentFolder>;
      chapter_document_stars: TableDefinition<ChapterDocumentStar>;
      chapter_document_types: TableDefinition<ChapterDocumentType>;
      chapter_documents: TableDefinition<ChapterDocument>;
      chapter_drive_access: TableDefinition<ChapterDriveAccess>;
      chapter_drive_access_accounts: TableDefinition<ChapterDriveAccessAccount>;
      chapter_drive_access_folders: TableDefinition<ChapterDriveAccessFolder>;
      chapter_drive_connections: TableDefinition<ChapterDriveConnection>;
      chapter_drive_links: TableDefinition<ChapterDriveLink>;
      chapter_dues_config: TableDefinition<ChapterDuesConfig>;
      chapter_goals: TableDefinition<ChapterGoalRow>;
      chapter_groups: TableDefinition<ChapterGroup>;
      chapter_interest_form_labels: TableDefinition<ChapterInterestFormLabel>;
      chapter_interest_forms: TableDefinition<ChapterInterestForm>;
      chapter_pledge_classes: TableDefinition<PledgeClass>;
      chapter_points_config: TableDefinition<ChapterPointsConfig>;
      /** `20261224071727` (#8877): which chapter brought which in. */
      chapter_referrals: TableDefinition<ChapterReferralRow>;
      chapter_release_rings: TableDefinition<ChapterReleaseRing>;
      chapter_service_config: TableDefinition<ChapterServiceConfig>;
      chapter_workflows: TableDefinition<ChapterWorkflow>;
      chapters: TableDefinition<Chapter>;
      chat_channel_categories: TableDefinition<ChatChannelCategory>;
      chat_channel_seats: TableDefinition<ChatChannelSeatRow>;
      chat_channels: TableDefinition<ChatChannelRow>;
      // `chat_findable_members` is left out on purpose. Its row counts only for
      // someone who may still be found, so it is read and written only through
      // `chat_findable_setting` and `set_chat_findable`.
      chat_form_responses: TableDefinition<ChatFormResponse>;
      chat_link_member_states: TableDefinition<ChatLinkMemberState>;
      chat_link_previews: TableDefinition<ChatLinkPreviewRow>;
      chat_member_blocks: TableDefinition<ChatMemberBlock>;
      chat_message_actions: TableDefinition<ChatMessageAction>;
      chat_message_attachments: TableDefinition<ChatMessageAttachment>;
      chat_message_important_seen: TableDefinition<ChatMessageImportantSeen>;
      chat_message_links: TableDefinition<ChatMessageLink>;
      chat_message_reminders: TableDefinition<ChatMessageReminder>;
      chat_message_reports: TableDefinition<ChatMessageReportRow>;
      // `chat_message_requests` is left out on purpose. It holds whether a
      // request was declined, which its sender may never learn, so it is read
      // and written only through the functions below.
      chat_messages: TableDefinition<ChatMessage>;
      chat_mutes: TableDefinition<ChatMute>;
      chat_notification_preferences: TableDefinition<ChatNotificationPreference>;
      chat_push_dispatches: TableDefinition<ChatPushDispatch>;
      chat_reaction_pushes: TableDefinition<ChatReactionPush>;
      chat_scheduled_messages: TableDefinition<ChatScheduledMessage>;
      chat_shared_stops: TableDefinition<ChatSharedStop>;
      chat_sidebar_pins: TableDefinition<ChatSidebarPin>;
      chat_sidebar_preferences: TableDefinition<ChatSidebarPreferences>;
      chat_thread_follows: TableDefinition<ChatThreadFollow>;
      contact_email_codes: TableDefinition<ContactEmailCode>;
      corpus_sources: TableDefinition<CorpusSource>;
      council_chapter_invites: TableDefinition<CouncilChapterInviteRow>;
      council_chapters: TableDefinition<CouncilChapterRow>;
      council_event_chapters: TableDefinition<CouncilEventChapterRow>;
      council_event_check_ins: TableDefinition<CouncilEventCheckInRow>;
      council_event_going: TableDefinition<CouncilEventGoing>;
      council_events: TableDefinition<CouncilEvent>;
      council_invite_picks: TableDefinition<CouncilInvitePick>;
      council_pnm_access_log: TableDefinition<CouncilPnmAccessLogRow>;
      council_recruitment_seasons: TableDefinition<CouncilRecruitmentSeason>;
      council_reviews: TableDefinition<CouncilReview>;
      council_school_shares: TableDefinition<CouncilSchoolShareRow>;
      deleted_minutes: TableDefinition<DeletedMinutes>;
      discord_author_links: TableDefinition<DiscordAuthorLink>;
      discord_oauth_states: TableDefinition<DiscordOAuthState>;
      event_agenda_suggestion_runs: TableDefinition<EventAgendaSuggestionRun>;
      event_agenda_suggestions: TableDefinition<EventAgendaSuggestion>;
      event_attendance: TableDefinition<EventAttendance>;
      event_check_in_screens: TableDefinition<EventCheckInScreen>;
      event_excuses: TableDefinition<EventExcuse>;
      event_types: TableDefinition<EventType>;
      events: TableDefinition<Event>;
      financial_invoices: TableDefinition<FinancialInvoice>;
      financial_transactions: TableDefinition<FinancialTransaction>;
      gif_favorites: TableDefinition<GifFavorite>;
      google_calendar_connections: TableDefinition<GoogleCalendarConnection>;
      google_calendar_oauth_states: TableDefinition<GoogleCalendarOAuthState>;
      interest_form_submissions: TableDefinition<InterestFormSubmission>;
      interest_form_verifications: TableDefinition<InterestFormVerification>;
      invite_shares: TableDefinition<InviteShare>;
      invites: TableDefinition<Invite>;
      join_requests: TableDefinition<JoinRequest>;
      meeting_action_item_messages: TableDefinition<MeetingActionItemMessageLink>;
      meeting_action_item_tasks: TableDefinition<MeetingActionItemTaskLink>;
      meeting_date_reminders: TableDefinition<MeetingDateReminder>;
      meeting_drafts: TableDefinition<MeetingDraft>;
      meeting_live_recordings: TableDefinition<MeetingLiveRecording>;
      meeting_minutes_files: TableDefinition<MeetingMinutesFile>;
      meeting_minutes_requests: TableDefinition<MeetingMinutesRequest>;
      meeting_next_agenda_items: TableDefinition<MeetingNextAgendaItem>;
      meeting_no_minutes: TableDefinition<MeetingNoMinutes>;
      meeting_notes: TableDefinition<MeetingNote>;
      meeting_recordings: TableDefinition<MeetingRecording>;
      meeting_templates: TableDefinition<MeetingTemplate>;
      meetings: TableDefinition<Meeting>;
      member_app_seen: TableDefinition<MemberAppSeen>;
      member_custom_field_values: TableDefinition<MemberCustomFieldValueRow>;
      member_nudge_settings: TableDefinition<MemberNudgeSettings>;
      member_nudges: TableDefinition<MemberNudge>;
      members: TableDefinition<Member>;
      message_reactions: TableDefinition<MessageReaction>;
      new_frapp_preview: TableDefinition<NewFrappPreview>;
      notification_preferences: TableDefinition<NotificationPreference>;
      notifications: TableDefinition<Notification>;
      open_tasks: TableDefinition<OpenTask>;
      photo_album_photos: TableDefinition<PhotoAlbumPhoto>;
      photo_albums: TableDefinition<PhotoAlbum>;
      /** `20261224035629` (#8877): what officers said when canceling. */
      plan_cancellations: TableDefinition<PlanCancellationRow>;
      /** `20261224071727` (#8877): free months given, and why. */
      plan_credits: TableDefinition<PlanCreditRow>;
      pnm_council_registrations: TableDefinition<PnmCouncilRegistration>;
      pnm_duplicate_dismissals: TableDefinition<PnmDuplicateDismissal>;
      pnm_interests: TableDefinition<PnmInterest>;
      pnm_merges: TableDefinition<PnmMerge>;
      pnms: TableDefinition<Pnm>;
      point_transactions: TableDefinition<PointTransaction>;
      poll_votes: TableDefinition<PollVote>;
      prediction_answers: TableDefinition<PredictionAnswer>;
      prediction_markets: TableDefinition<PredictionMarket>;
      prediction_questions: TableDefinition<PredictionQuestion>;
      prediction_stakes: TableDefinition<PredictionStake>;
      /** `20261216064157` (#1517): accepted pushes awaiting their receipt. */
      push_receipt_tickets: TableDefinition<PushReceiptTicket>;
      push_tokens: TableDefinition<PushToken>;
      role_emails: TableDefinition<RoleEmail>;
      role_tiers: TableDefinition<RoleTier>;
      roles: TableDefinition<Role>;
      rush_bid_vote_ballots: TableDefinition<RushBidVoteBallot>;
      rush_bid_vote_names: TableDefinition<RushBidVoteName>;
      rush_bid_vote_voters: TableDefinition<RushBidVoteVoter>;
      rush_bid_votes: TableDefinition<RushBidVote>;
      rush_bounties: TableDefinition<RushBounty>;
      rush_bounty_claims: TableDefinition<RushBountyClaim>;
      rush_bounty_seasons: TableDefinition<RushBountySeason>;
      rush_candidate_contacts: TableDefinition<RushCandidateContact>;
      rush_candidate_notes: TableDefinition<RushCandidateNote>;
      rush_candidate_ratings: TableDefinition<RushCandidateRating>;
      rush_candidate_tags: TableDefinition<RushCandidateTag>;
      rush_candidates: TableDefinition<RushCandidateTableRow>;
      rush_point_entries: TableDefinition<RushPointEntry>;
      rush_settings: TableDefinition<RushSettingsRow>;
      rush_stages: TableDefinition<RushStage>;
      rush_tags: TableDefinition<RushTag>;
      scheduled_notification_dispatches: TableDefinition<ScheduledNotificationDispatch>;
      school_chapters: TableDefinition<SchoolChapter>;
      school_email_domains: TableDefinition<SchoolEmailDomain>;
      school_email_verifications: TableDefinition<SchoolEmailVerification>;
      school_members: TableDefinition<SchoolMember>;
      school_slugs: TableDefinition<SchoolSlug>;
      schools: TableDefinition<School>;
      semester_archives: TableDefinition<SemesterArchive>;
      service_entries: TableDefinition<ServiceEntry>;
      stripe_webhook_events: TableDefinition<StripeWebhookEvent>;
      study_hour_requirements: TableDefinition<StudyHourRequirement>;
      study_sessions: TableDefinition<StudySession>;
      suggestion_blocks: TableDefinition<SuggestionBlockRow>;
      suggestion_comments: TableDefinition<SuggestionCommentRow>;
      suggestion_reports: TableDefinition<SuggestionReportRow>;
      suggestion_upvotes: TableDefinition<SuggestionUpvoteRow>;
      suggestions: TableDefinition<SuggestionRow>;
      task_extension_requests: TableDefinition<TaskExtensionRequest>;
      task_groups: TableDefinition<TaskGroup>;
      task_photos: TableDefinition<TaskPhoto>;
      task_reminders: TableDefinition<TaskReminder>;
      task_series: TableDefinition<TaskSeries>;
      task_subtasks: TableDefinition<TaskSubtask>;
      tasks: TableDefinition<Task>;
      tenant_slugs: TableDefinition<TenantSlug>;
      user_ai_consents: TableDefinition<UserAiConsent>;
      user_blocks: TableDefinition<UserBlock>;
      user_release_rings: TableDefinition<UserReleaseRing>;
      user_settings: TableDefinition<UserSettings>;
      users: TableDefinition<User>;
      waitlist_signups: TableDefinition<WaitlistSignup>;
    };
    Views: {
      /** `20261113040007` (#4076), `20261130163446`: one row per (group, member). */
      chapter_group_memberships: {
        Row: TableRow<ChapterGroupMembership>;
        Relationships: [];
      };
    };
    Functions: {
      /**
       * `20261224180051` (#9071). A founder's own council invites, as links
       * that wait on the new chapter's answer.
       */
      accept_council_chapter_invites: {
        Args: { p_chapter_id: string; p_email: string };
        Returns: CouncilChapterRow[];
      };
      /**
       * `20261230021227`. After a message between chapters is stored: whether it
       * accepted what the other person had asked.
       */
      accept_request_by_writing: {
        Args: { p_user_id: string; p_channel_id: string };
        Returns: boolean;
      };
      /** `20261230021227`. Makes a request the conversation it asked for. */
      accept_shared_request: {
        Args: { p_user_id: string; p_chapter_id: string; p_id: string };
        Returns: AcceptSharedRequestRead | null;
      };
      /**
       * `20261128174419` (#6061 step 2). Activity's poll, sign-up and form
       * cards, the caller's votes and answers on them and every claim on the
       * sign-ups, in one round trip; service role only.
       */
      activity_card_reads: {
        Args: {
          p_chapter_id: string;
          p_user_id: string;
          p_limit: number;
          p_polls: boolean;
          p_cards: boolean;
        };
        Returns: ActivityCardReads;
      };
      /**
       * `20261129193915` (#6061 step 2). Activity's event lists (invited,
       * made, ended) and the caller's attendance on them, in one round trip;
       * service role only.
       */
      activity_event_reads: {
        Args: {
          p_chapter_id: string;
          p_user_id: string;
          p_invited_ends_after: string | null;
          p_invited_starts_before: string | null;
          p_made_ends_after: string | null;
          p_made_limit: number;
          p_ended_ends_after: string | null;
          p_ended_starts_before: string | null;
        };
        Returns: ActivityEventReads;
      };
      /**
       * `20261129003217` (#6061 step 2). The caller's own Activity rows (due
       * and waiting reminders, snoozes, unread start) in one round trip;
       * service role only.
       */
      activity_member_reads: {
        Args: {
          p_chapter_id: string;
          p_user_id: string;
          p_now: string;
          p_snoozes_ended_after: string;
          p_reminder_limit: number;
        };
        Returns: ActivityMemberReads;
      };
      /**
       * `20261130231253` (#6061 step 2). Activity's Minutes reads (which
       * ended meetings have minutes or are marked "No minutes", the caller's
       * drafts and their facts, the caller's note rows) in one round trip;
       * service role only.
       */
      activity_minutes_reads: {
        Args: {
          p_chapter_id: string;
          p_user_id: string;
          p_ended_event_ids: string[];
          p_draft_limit: number;
          p_live_since: string;
          p_notes: boolean;
        };
        Returns: ActivityMinutesReadRows;
      };
      /**
       * `20261128043840` (#6061). Every task list Activity draws for one
       * member, in one round trip; service role only.
       */
      activity_task_reads: {
        Args: {
          p_chapter_id: string;
          p_user_id: string;
          p_can_manage: boolean;
          p_week_start: string;
          p_limit: number;
        };
        Returns: ActivityTaskReads;
      };
      /**
       * `20261226003208`. Adds photos to an album in order; its maker's first
       * ones from a locked channel limit it to that channel. Writes nothing
       * unless it returns 'added'; raises 23505 for a photo already filed.
       * Service role only.
       */
      add_photo_album_photos: {
        Args: {
          p_chapter_id: string;
          p_album_id: string;
          p_user_id: string;
          p_photos: Json;
          p_max: number;
          p_locked_channel_id: string | null;
          p_told: boolean;
          p_told_channel_id: string | null;
        };
        Returns: AddPhotosOutcome;
      };
      /**
       * `20260928170000` (#1302). Atomically appends `p_user_id` to a PRIVATE
       * channel's `member_ids` unless already listed. Empty result set means
       * the row didn't match (wrong id/chapter, or not PRIVATE).
       */
      add_private_channel_member: {
        Args: {
          p_channel_id: string;
          p_chapter_id: string;
          p_user_id: string;
        };
        Returns: ChatChannel[];
      };
      /**
       * `20261124035159` (#5905) — new members' copies of an existing group
       * task, made from one of its copies with its checklist; a member who
       * already has a copy is skipped. Returns the copies made.
       */
      add_task_group_copies: {
        Args: {
          p_chapter_id: string;
          p_group_id: string;
          p_template_id: string;
          p_assignee_ids: string[];
        };
        Returns: Task[];
      };
      advance_recruitment_seasons: {
        Args: { p_now: string };
        Returns: string[];
      };
      /**
       * `20261112165020` (#714) — a chapter's AI usage in `[p_from, p_to)`, one
       * row per task, provider and model. Bigint columns may arrive as strings.
       */
      ai_chapter_usage: {
        Args: { p_chapter_id: string; p_from: string; p_to: string };
        Returns: {
          task: string;
          provider: string;
          model: string;
          calls: number | string;
          input_tokens: number | string;
          output_tokens: number | string;
          cached_input_tokens: number | string;
          /** `20261112190000` (#712); absent before that migration. */
          audio_seconds?: number | string;
          cost_micro_usd: number | string;
          estimated_cost_micro_usd: number | string;
          unsettled_calls: number | string;
        }[];
      };
      /**
       * `20261228201858` (#8890) — whether a chapter's hold is still unspent.
       */
      ai_spend_hold_open: {
        Args: { p_reservation_id: string; p_chapter_id: string };
        Returns: boolean;
      };
      /**
       * `20261228201858` (#8890) — the cap `reserve_ai_spend` would refuse a
       * hold of this size for now, or null when it fits. Reads only.
       */
      ai_spend_refusal: {
        Args: {
          p_chapter_id: string;
          p_user_id: string | null;
          p_provider: string;
          p_cost_micro_usd: number;
          p_chapter_cap_micro_usd: number | null;
          p_member_cap_micro_usd: number | null;
          p_platform_cap_micro_usd: number | null;
          p_now: string;
        };
        Returns: string | null;
      };
      /** `20260803140000` — `returns setof users`. */
      anonymize_user: {
        Args: { p_user_id: string; p_rescan_cards?: boolean };
        Returns: User[];
      };
      /** `20260803120000` — `returns setof financial_invoices`. */
      apply_invoice_payment: {
        Args: {
          p_invoice_id: string;
          p_chapter_id: string;
          p_payment_intent_id: string | null;
          p_charge_id: string | null;
        };
        Returns: FinancialInvoice[];
      };
      /**
       * `20260909180000` (#1979) — `returns table (applied chapters,
       * previous_subscription_status text)`. Empty when the event is older
       * than `last_stripe_webhook_at` (lost CAS / stale). Replaced
       * `20260909050000`'s `setof chapters`.
       */
      apply_subscription_webhook: {
        Args: {
          p_chapter_id: string;
          p_event_at: string;
          p_patch: Record<
            string,
            string | string[] | boolean | null | undefined
          >;
        };
        Returns: {
          applied: { [K in keyof Chapter]: Chapter[K] };
          previous_subscription_status: Chapter['subscription_status'];
        }[];
      };
      /** `20260603120000` — `returns setof service_entries`. */
      approve_service_entry: {
        Args: {
          p_entry_id: string;
          p_chapter_id: string;
          p_reviewer_id: string;
          p_review_comment: string | null;
          p_points: number;
        };
        Returns: ServiceEntry[];
      };
      /** `20261224123530` (#8757) — true when the ask is new. */
      ask_to_join: {
        Args: { p_chapter_id: string; p_user_id: string };
        Returns: boolean;
      };
      /** `20261110170000` (#3939) — `p_assignments` is `jsonb`; `returns setof members`. */
      assign_member_pledge_classes: {
        Args: { p_chapter_id: string; p_assignments: PledgeClassAssignment[] };
        Returns: Member[];
      };
      /**
       * `20261207030845` (#5237). Puts an AI fill on one of the uploader's
       * drafts: only keys still empty take a value, `ai_filled` gains them,
       * `ai_fill` is set. Merged in SQL; service role only.
       */
      backwork_apply_ai_fill: {
        Args: {
          p_chapter_id: string;
          p_uploader_id: string;
          p_id: string;
          p_fields: BackworkDraftFields;
          p_outcome: string;
          p_course_read?: {
            department_code: string | null;
            course_number: string | null;
          } | null;
        };
        Returns: BackworkResource[];
      };
      backwork_course_write: {
        Args: {
          p_chapter_id: string;
          p_department_id: string;
          p_course_number: string;
          p_set_name: boolean;
          p_name: string | null;
          p_may_rename: boolean;
          p_add: string[];
          p_remove: string[];
          p_clamp?: boolean;
        };
        Returns: BackworkCourse;
      };
      /**
       * `20261207030845` (#5237). Sets and clears keys on the uploader's
       * drafts among `p_ids` and takes them off `ai_filled`. Merged in SQL;
       * service role only.
       */
      backwork_edit_draft_fields: {
        Args: {
          p_chapter_id: string;
          p_uploader_id: string;
          p_ids: string[];
          p_set: BackworkDraftFields;
          p_clear: string[];
        };
        Returns: BackworkResource[];
      };
      /**
       * `20261207030845` (#5237). The pages check that added boxes: points
       * the draft at its new redacted file and removes `pages_unchecked` and
       * `ai_fill`, keeping every other key. Service role only.
       */
      backwork_replace_draft_file: {
        Args: {
          p_chapter_id: string;
          p_uploader_id: string;
          p_id: string;
          p_storage_path: string;
          p_file_hash: string;
          p_unseen?: boolean;
        };
        Returns: BackworkResource[];
      };
      /**
       * `20261223155246` (#7674). The chapter's votes on bids: every write to
       * the four `rush_bid_vote*` tables, each answering what it did or why it
       * did nothing (`RushBidVoteOutcome`), plus the two reads that need the
       * voter lists. Service role only.
       */
      cast_rush_bid_vote: {
        Args: {
          p_chapter_id: string;
          p_name_id: string;
          p_user_id: string;
          p_answer: string;
        };
        Returns: Json;
      };
      /**
       * `20261129223009` (#6263). A channel's image attachments, newest
       * first, for Photos' "Add from a channel"; only a channel open to the
       * whole chapter answers. Service role only.
       */
      channel_photo_attachments: {
        Args: {
          p_chapter_id: string;
          p_channel_id: string;
          p_before: string | null;
          p_before_id: string | null;
          p_limit: number;
          p_hidden_user_ids: string[];
        };
        Returns: ChannelPhotoAttachment[];
      };
      /**
       * `20261224024051` (#8909) — `returns jsonb`. A chapter's events from
       * the approved councils it joined, as one member reads them.
       */
      chapter_council_events: {
        Args: {
          p_chapter_id: string;
          p_user_id: string;
          p_event_id?: string | null;
          p_since?: string | null;
        };
        Returns: ChapterCouncilEvent[];
      };
      /** `20261224093712` (#8921). A chapter's answers to each job, and its roles. */
      chapter_council_matches: {
        Args: { p_chapter_id: string; p_labels: string[] };
        Returns: ChapterCouncilMatches;
      };
      /** `20270102015027` (#6598) — each member's own Google account. */
      chapter_google_accounts: {
        Args: { p_chapter_id: string };
        Returns: { user_id: string; email: string }[];
      };
      /** `20261224180051` (#8873). Whether anybody ever got into the chapter. */
      chapter_was_used: {
        Args: { p_chapter_id: string };
        Returns: boolean;
      };
      /**
       * `20261224075748` (#8969). What each chapter's people did, week by
       * week from the Monday of `p_from`, without `p_team`'s accounts.
       * Service role only.
       */
      chapter_weeks: {
        Args: { p_from: string; p_team: string[] };
        Returns: LakeChapterWeek[];
      };
      /**
       * `20261220233710` (#8451). Strips `user:<p_user_id>` from every channel's
       * `who_can_see` and `who_can_post` in the chapter, falling back to the
       * chapter's top tier when a list would otherwise empty. Returns the ids
       * of the channels it changed.
       */
      chat_access_strip_user: {
        Args: {
          p_chapter_id: string;
          p_user_id: string;
        };
        Returns: string[];
      };
      /**
       * `20261229211933` (#9340). Everyone who may read a channel of any type, the
       * chapter each speaks for in it, and from when (null is all of it).
       * `p_user_id` asks about one person. Left out or null it is everyone,
       * so never pass an id that may be missing.
       */
      chat_channel_people: {
        Args: { p_channel_id: string; p_user_id?: string };
        Returns: ChatChannelReader[];
      };
      /**
       * `20261230091859`. Who everyone in one is told is in it: `chat_channel_people`, and
       * in a group between chapters someone who never reads it too. Never send
       * anything to these people.
       */
      chat_channel_shown_people: {
        Args: { p_channel_id: string };
        Returns: ChatChannelReader[];
      };
      /** `20261112170000` (#4314) — who the chapter's chat index holds or left out. */
      chat_corpus_authors: {
        Args: { p_chapter_id: string };
        Returns: { user_id: string; indexed: boolean }[];
      };
      /** `20261112170000` (#4314) — chapters that hold chat windows. */
      chat_corpus_chapters: {
        Args: Record<string, never>;
        Returns: string[];
      };
      /** `20261112170000` (#4314) — each chat window's channel, DMs refused. */
      chat_corpus_window_channels: {
        Args: { p_chapter_id: string; p_window_ids: string[] };
        Returns: { window_id: string; channel_id: string }[];
      };
      /**
       * `20261230062534`. Whether people at other chapters can find someone, for
       * their own app: one row, whoever they are.
       */
      chat_findable_setting: {
        Args: { p_user_id: string; p_chapter_id: string };
        Returns: ChatFindableSetting[];
      };
      /**
       * `20261130215144` (#4806). Stores a link preview read's card on the
       * message and ends its row, only while the row still waits for that
       * URL under that claim. One row: whether it was stored, and the image
       * an earlier read stored that this one replaced. Service role only.
       */
      chat_link_preview_finish: {
        Args: {
          p_message_id: string;
          p_url: string;
          p_attempts: number;
          p_preview: ChatLinkPreview | null;
          p_image_path: string | null;
        };
        Returns: { stored: boolean; replaced_image_path: string | null }[];
      };
      /**
       * `20261130215144` (#4806). The sender's "Remove preview": clears the
       * card and marks the row `gone`, within the chapter. True when a card
       * was cleared. Service role only.
       */
      chat_link_preview_remove: {
        Args: { p_chapter_id: string; p_message_id: string };
        Returns: boolean;
      };
      /**
       * `20261127184653` (#6123). The chat messages created at or after
       * `p_since` that no instance has claimed in `chat_push_dispatches`,
       * oldest first, at most `p_limit` (capped at 500). Imported, posted-answer
       * and deleted rows are left out. Service role only: it reads across
       * chapters, for the push worker's catch-up.
       */
      chat_push_unclaimed_messages: {
        Args: { p_since: string; p_limit: number };
        Returns: ChatMessage[];
      };
      /**
       * `20261229211933` (#9340). One person's seats between chapters that speak for
       * `p_chapter_id`, among these channels or in all of them. No row is a
       * 404. `since` null is all of it, which only the council's side has.
       * Since `20261229214206` (#9341) it answers for a `SHARED_DM` too, and since
       * `20261230091859` for a `SHARED_GROUP`, all of which is theirs to read.
       */
      chat_shared_seats: {
        Args: {
          p_user_id: string;
          p_chapter_id: string;
          p_channel_ids?: string[] | null;
        };
        Returns: ChatSharedSeatRow[];
      };
      /** `20260603140000` — `returns setof event_attendance`. */
      check_in_event: {
        Args: {
          p_event_id: string;
          p_user_id: string;
          p_chapter_id: string;
          p_check_in_time: string;
          p_point_value: number;
          p_event_name: string;
        };
        Returns: EventAttendance[];
      };
      /**
       * `20261112165000` (#4310) — leases the oldest claimable run, or returns
       * no row; `returns setof ai_runs`.
       */
      claim_ai_run: {
        Args: {
          p_worker_id: string;
          p_now: string;
          p_lease_seconds: number;
          p_kinds: string[];
        };
        Returns: AiRun[];
      };
      /**
       * `20270102015027` (#6598) — chapters whose Drive access has something to
       * read or change, each leased; `returns setof chapter_drive_access`.
       */
      claim_chapter_drive_access: {
        Args: { p_now: string; p_limit: number; p_lease_seconds: number };
        Returns: ChapterDriveAccess[];
      };
      /**
       * `20261117224309` (#5434) — linked Google Drive files to check next,
       * each leased; `returns setof chapter_drive_links`.
       */
      claim_chapter_drive_links: {
        Args: { p_now: string; p_limit: number; p_lease_seconds: number };
        Returns: ChapterDriveLink[];
      };
      /**
       * `20270102002850`: Google Drive folders to sync or clean up next, each
       * leased under a token of its own; `returns setof
       * chapter_drive_connections`.
       */
      claim_chapter_drive_syncs: {
        Args: { p_now: string; p_limit: number; p_lease_seconds: number };
        Returns: ChapterDriveConnection[];
      };
      /**
       * `20261112165050` (#720) — sources that need indexing, each with its
       * next attempt pushed out; `returns setof corpus_sources`.
       */
      claim_corpus_sources: {
        Args: { p_fingerprint: string; p_now: string; p_limit: number };
        Returns: CorpusSource[];
      };
      /** `20261224180051` (#9071). Chapter invites whose email is due, each claimed for one try. */
      claim_council_chapter_invites: {
        Args: { p_limit: number; p_invite_id?: string };
        Returns: CouncilChapterInviteRow[];
      };
      /** `20261224062312` (#8916). Link notices that are due, each claimed for one try. */
      claim_council_link_notices: {
        Args: { p_limit: number; p_link_id?: string };
        Returns: CouncilChapterRow[];
      };
      /**
       * `20261222210842` (#8756). Council review emails that are due, each
       * claimed for one try.
       */
      claim_council_review_mail: {
        Args: { p_limit: number; p_council_id?: string };
        Returns: ClaimedCouncilReviewMail[];
      };
      claim_council_school_mail: {
        Args: { p_limit: number; p_share_id?: string };
        Returns: ClaimedCouncilSchoolMail[];
      };
      /**
       * `20261113040008` (#3322) — Google Calendar connections to sync or
       * clean up next, each leased; `returns setof google_calendar_connections`.
       */
      claim_google_calendar_syncs: {
        Args: { p_now: string; p_limit: number; p_lease_seconds: number };
        Returns: GoogleCalendarConnection[];
      };
      /**
       * `20261118043407` — claim a task up for grabs for one member: the task
       * and its checklist, and the posting marked claimed, under its row lock.
       * Raises P0002 (no such posting) or FR409 (already claimed).
       */
      claim_open_task: {
        Args: {
          p_chapter_id: string;
          p_open_task_id: string;
          p_assignee_id: string;
          p_created_by: string | null;
        };
        Returns: Task[];
      };
      /**
       * `20260901183000` — `returns boolean`. `true` on a successful claim,
       * `false` when the chapter's `needs_president` flag was already clear
       * (race lost to another claimant).
       */
      claim_presidency: {
        Args: {
          p_chapter_id: string;
          p_claiming_member_id: string;
          p_eligible_role_id: string;
          p_president_role_id: string;
        };
        Returns: boolean;
      };
      /**
       * `20261221085559` (#5985). Owed push-up emails that are due, each
       * claimed for one try: `ClaimedPushUpEmail[]` as jsonb.
       */
      claim_push_up_emails: {
        Args: { p_limit: number };
        Returns: Json;
      };
      /**
       * `20261229211933` (#9340). The reports to Frapp whose email is due, once a try.
       * With `p_id`, the first try of the one just filed. `20261230021227`
       * added `about`.
       */
      claim_shared_report_mail: {
        Args: { p_limit: number; p_id?: string };
        Returns: {
          id: string;
          attempts: number;
          reason: ChatReportReason;
          reporter_chapter_id: string | null;
          about: SharedReportAbout | null;
        }[];
      };
      claim_signup_slots: {
        Args: {
          p_message_id: string;
          p_user_id: string;
          p_slot_ids: string[];
          p_note?: string | null;
        };
        Returns: Json;
      };
      /**
       * `20260805150000`. `claim_outcome` is `text` in SQL, narrowed here to
       * the three literals the function body can actually return.
       */
      claim_stripe_webhook_event: {
        Args: {
          p_event_id: string;
          p_event_type: string;
          p_stale_seconds: number;
        };
        Returns: {
          claim_outcome: StripeWebhookClaimOutcome;
          claim_attempts: number;
        }[];
      };
      /** `20261223174453` (#8869). New suggestions and reports to email Frapp's team about, each once a try. */
      claim_suggestion_mail: {
        Args: { p_limit: number; p_id?: string };
        Returns: ClaimedSuggestionMail[];
      };
      /**
       * `20261222155801`. Marks read the chat notifications a channel read, or
       * with `p_thread_root_id` a thread read, covers.
       */
      clear_chat_channel_notifications: {
        Args: {
          p_chapter_id: string;
          p_user_id: string;
          p_channel_id: string;
          p_read_through: string;
          p_thread_root_id?: string | null;
        };
        Returns: undefined;
      };
      /** `20261223155246`: see `cast_rush_bid_vote`. */
      close_rush_bid_vote: {
        Args: {
          p_chapter_id: string;
          p_vote_id: string | null;
          p_name_id: string | null;
        };
        Returns: Json;
      };
      /**
       * `20261224022932` (#8944). Checks a code against the account's open one
       * and adds its address to `users.contact_emails` on a match. Answers
       * `{ ok, reason, contact_email, contact_emails }`.
       */
      confirm_contact_email_code: {
        Args: {
          p_user_id: string;
          p_code_id: string;
          p_code_hash: string;
          p_max_attempts: number;
          p_max_emails: number;
        };
        Returns: Json;
      };
      /**
       * `20261125005308` (#5977). Checks a code typed on an interest form and,
       * on a match, stores the hash of the proof the submission spends.
       */
      confirm_interest_form_code: {
        Args: {
          p_form_id: string;
          p_verification_id: string;
          p_code_hash: string;
          p_proof_hash: string;
          p_proof_ttl_seconds: number;
          p_max_attempts: number;
        };
        Returns: Json;
      };
      /**
       * `20270102015027` (#6598). Checks a role's typed code and, on a match,
       * makes its address the role's. Answers `{ ok, reason, email }`.
       */
      confirm_role_email_code: {
        Args: {
          p_user_id: string;
          p_role_id: string;
          p_code_id: string;
          p_code_hash: string;
          p_max_attempts: number;
          p_mailbox: string;
        };
        Returns: Json;
      };
      /**
       * `20270101233330` (#9507). Moves a turned-in bounty claim to confirmed
       * and writes its rush points entry in one transaction. Empty when the
       * claim isn't turned in or the decider is its member. Service role only.
       */
      confirm_rush_bounty_claim: {
        Args: {
          p_claim_id: string;
          p_chapter_id: string;
          p_decided_by: string;
        };
        Returns: RushBountyClaim[];
      };
      /**
       * `20261124182353` (#5929). Checks a school-email code against the
       * account's open verification and writes the `school_members` row on a
       * match. Answers `{ ok, reason, attempts_left, member_id }`.
       */
      confirm_school_email_verification: {
        Args: {
          p_user_id: string;
          p_school_id: string;
          p_verification_id: string;
          p_code_hash: string;
          p_max_attempts: number;
        };
        Returns: Json;
      };
      /** `20260602210000` — `returns setof tasks`. */
      confirm_task_completion: {
        Args: { p_task_id: string; p_chapter_id: string };
        Returns: Task[];
      };
      /**
       * `20261207201429` (#4484). An officer's name or graduation year
       * correction: locks the live `users` row, refuses when the person is
       * in a chapter other than `p_chapter_id` or no longer in it, else
       * writes the fields whose `p_set_*` flag is true.
       * `written | other_chapter | not_member | missing`.
       */
      correct_single_chapter_user_profile: {
        Args: {
          p_user_id: string;
          p_chapter_id: string;
          p_set_display_name: boolean;
          p_display_name: string | null;
          p_set_graduation_year: boolean;
          p_graduation_year: number | null;
        };
        Returns: 'written' | 'other_chapter' | 'not_member' | 'missing';
      };
      /**
       * `20261224024051` (#8909) — `returns jsonb`. One person onto a council
       * event's sheet, once, while check-in is open.
       */
      council_event_check_in: {
        Args: {
          p_event_id: string;
          p_chapter_id: string;
          p_user_id: string | null;
          p_name: string | null;
          p_role: string | null;
        };
        Returns: CouncilCheckInResult;
      };
      /** `20261224024051` (#8909). What each chapter had to send, and sent. */
      council_event_counts: {
        Args: { p_event_ids: string[]; p_chapter_id?: string | null };
        Returns: CouncilEventCount[];
      };
      /** `20261224024051` (#8909) — `returns jsonb`. The sign-in sheet. */
      council_event_sheet: {
        Args: { p_event_id: string; p_chapter_id?: string | null };
        Returns: CouncilEventPerson[];
      };
      /** `20261223045600` (#8802). The listed chapters an address already picked. */
      council_interest_form_picks: {
        Args: { p_council_id: string; p_email: string };
        Returns: string[];
      };
      /** `20261223045600` (#8802). What a council's form and its settings read. */
      council_interest_form_state: {
        Args: { p_council_id: string };
        Returns: Json;
      };
      /** `20261224093712` (#8921). Which of these chapters' roles do each job. */
      council_job_roles: {
        Args: { p_chapter_ids: string[]; p_labels: string[] };
        Returns: CouncilJobRole[];
      };
      council_master_list: {
        Args: {
          p_council_id: string;
          p_term: string | null;
          p_actor_user_id: string;
        };
        Returns: Json;
      };
      /** `20261224093712` (#8921). Whether someone does one of these jobs. */
      council_officer_self: {
        Args: { p_chapter_id: string; p_user_id: string; p_labels: string[] };
        Returns: { officer: boolean; email_shared: boolean }[];
      };
      /** `20261224093712` (#8921). Who does each job in an approved council's chapters. */
      council_officers: {
        Args: { p_council_id: string; p_labels: string[] };
        Returns: CouncilOfficerRow[];
      };
      council_review_facts: {
        Args: { p_council_id: string };
        Returns: CouncilReviewFacts | null;
      };
      /** `20261224024051` (#8909). Who in a chapter fills each of these roles. */
      council_role_holders: {
        Args: { p_chapter_id: string; p_labels: string[] };
        Returns: CouncilRoleHolder[];
      };
      council_school_list: {
        Args: {
          p_council_id: string;
          p_actor_user_id: string;
          p_fields: string[];
        };
        Returns: Json;
      };
      /**
       * `20261202161540` (#6449) — `returns jsonb`. Makes a folder inside
       * another, named under it and starting with its three lists, under the
       * parent's lock.
       */
      create_document_folder_inside: {
        Args: {
          p_chapter_id: string;
          p_parent_id: string;
          p_name: string;
          p_sort_order: number | null;
          p_name_max: number;
        };
        Returns: ChapterDocumentFolderInsideResult;
      };
      /**
       * `20270102002850`: the folder a Google Drive folder is mirrored by, made
       * inside another with its three lists, under the parent's lock;
       * `returns setof chapter_document_folders`, none when the parent is gone.
       */
      create_drive_folder_inside: {
        Args: {
          p_chapter_id: string;
          p_parent_id: string;
          p_name: string;
          p_sort_order: number;
          p_drive_folder_id: string;
        };
        Returns: ChapterDocumentFolder[];
      };
      /** `20261117172019` — `p_invites` is `jsonb`; `returns jsonb`. */
      create_emailed_invites: {
        Args: {
          p_chapter_id: string;
          p_created_by: string;
          p_invites: {
            token: string;
            role: string;
            /** Since `20261210215141` (#7613). */
            role_id: string | null;
            /** Since `20261223083347` (#8315); `{}` when left out. */
            extra_role_ids?: string[];
            expires_at: string;
            email: string;
            /** Since `20261223054924`. */
            rush_candidate_id: string | null;
          }[];
          p_since: string;
          p_chapter_limit: number;
          p_inviter_limit: number;
        };
        Returns:
          | { outcome: 'ok'; invites: Invite[] }
          | { outcome: 'over'; chapter: string[]; inviter: string[] };
      };
      /**
       * `20261117172708` (#4295 step 3) — a task for everyone: its group, a
       * copy per member and each copy's checklist in one transaction.
       * Returns the copies. `p_followed_by` since `20261119162318` (#5473);
       * `p_attachments` since `20261124034200`.
       */
      create_task_group: {
        Args: {
          p_chapter_id: string;
          p_created_by: string;
          p_audience: string;
          p_target_id: string | null;
          p_target_name: string | null;
          p_assignee_ids: string[];
          p_title: string;
          p_description: string | null;
          p_due_date: string | null;
          p_due_at: string | null;
          p_point_reward: number | null;
          p_proof_kind: string;
          p_subtask_titles: string[];
          p_followed_by: string | null;
          p_attachments?: FrappLink[];
          /** Since `20261126033214` (#6096). */
          p_fixed_deadline?: boolean;
        };
        Returns: Task[];
      };
      /**
       * `20261116044044` (#5119) — a repeating task's series and its first
       * copy in one transaction. Returns the first copy. `p_attachments`
       * since `20261124034200`.
       */
      create_task_series: {
        Args: {
          p_chapter_id: string;
          p_created_by: string;
          p_title: string;
          p_description: string | null;
          p_assignee_id: string;
          p_point_reward: number | null;
          p_proof_kind: string;
          p_subtask_titles: string[];
          p_due_time: string | null;
          p_recurrence_rule: string;
          p_first_due_date: string;
          p_first_due_at: string | null;
          p_latest_due_at: string;
          p_next_due_date: string;
          p_attachments?: FrappLink[];
          /** Since `20261126033214` (#6096). */
          p_fixed_deadline?: boolean;
          /** Since `20261207202524` (#3984): the key goes on the first copy. */
          p_client_message_id?: string | null;
        };
        Returns: Task[];
      };
      decide_council_review: {
        Args: { p_link_hash: string; p_actor: string; p_decision: string };
        Returns: DecideCouncilReviewResult;
      };
      /**
       * `20261113040003` (#3735) — move a PENDING excuse to a decision and
       * write the attendance it implies in the same transaction. Empty when
       * the excuse was no longer pending.
       */
      decide_event_excuse: {
        Args: {
          p_excuse_id: string;
          p_chapter_id: string;
          p_decision: 'APPROVED' | 'DECLINED';
          p_decided_by: string;
          p_mark_absent: boolean;
        };
        Returns: EventExcuse[];
      };
      /**
       * `20261230021227`. Declines a request, and blocks who sent it when asked.
       * False is one that isn't there.
       */
      decline_shared_request: {
        Args: {
          p_user_id: string;
          p_chapter_id: string;
          p_id: string;
          p_block: boolean;
        };
        Returns: boolean;
      };
      /**
       * `20261113053718` (#3642). Clears a document type from its documents
       * (by `document_type_key`) and deletes it, in one transaction; false
       * when the chapter has no such type.
       */
      delete_chapter_document_type: {
        Args: { p_chapter_id: string; p_type_id: string };
        Returns: boolean;
      };
      /**
       * `20261116185618` (#3642 piece 1). Moves a folder's documents to the
       * top level, carrying a restricted folder's list onto them, and deletes
       * it; false when the folder isn't in the chapter.
       */
      delete_document_folder: {
        Args: { p_chapter_id: string; p_folder_id: string };
        Returns: boolean;
      };
      /**
       * `20261230192623`. Deletes a conversation between chapters nobody has been
       * in for a year. True once it is gone, and its files are left to delete.
       */
      delete_ended_shared_conversation: {
        Args: { p_channel_id: string };
        Returns: boolean;
      };
      /**
       * `20261229031225`. Deletes minutes with everything that goes with
       * them, held for `restore_minutes`; false when there were none.
       */
      delete_minutes: {
        Args: {
          p_chapter_id: string;
          p_meeting_id: string;
          p_deleted_by: string;
        };
        Returns: boolean;
      };
      /** `20261124223705` (#5974) — deletes a PNM and its cascade; returns the count. */
      delete_pnm: {
        Args: { p_pnm_id: string };
        Returns: number;
      };
      /**
       * `20261113040010` (#4620) — delete the upcoming occurrences a series
       * edit rebuilt, carrying each matched pair's excuses (and an approved
       * one's EXCUSED attendance) to the new meeting in the same transaction.
       * Returns the pending and approved excuses no new meeting took.
       */
      delete_replaced_occurrences: {
        Args: {
          p_chapter_id: string;
          p_old_ids: string[];
          p_from_ids: string[];
          p_to_ids: string[];
        };
        Returns: EventExcuse[];
      };
      /**
       * `20261113164050` (#4547). Deletes a non-system role, takes it off
       * every holder and gives Everyone to a holder left with no
       * member-access role, in one transaction. Null when the chapter has no
       * such role; raises `insufficient_privilege` for a system role.
       */
      delete_role: {
        Args: { p_chapter_id: string; p_role_id: string };
        Returns: {
          role: Role;
          stripped_member_ids: string[];
          given_everyone_member_ids: string[];
        } | null;
      };
      /**
       * `20261124182353` (#5929). Deletes the user's open school-email code
       * whose email didn't go out.
       */
      discard_school_email_verification: {
        Args: { p_user_id: string; p_verification_id: string };
        Returns: undefined;
      };
      /** `20261223155246`: see `cast_rush_bid_vote`. */
      end_rush_bid_vote: {
        Args: { p_chapter_id: string; p_vote_id: string };
        Returns: Json;
      };
      /** `20261222211308` (#8758). Takes a member off the study list; false when they weren't on it. */
      end_study_hour_requirement: {
        Args: { p_chapter_id: string; p_user_id: string; p_week: string };
        Returns: boolean;
      };
      /**
       * `20261112165000` (#4310) — the run for (chapter, kind, dedupe key),
       * new or existing; `returns setof ai_runs`.
       */
      enqueue_ai_run: {
        Args: {
          p_chapter_id: string;
          p_kind: string;
          p_dedupe_key: string;
          p_requested_by: string | null;
          p_acting_user_id: string | null;
          p_input_ref: AiRun['input_ref'];
          p_max_attempts: number;
        };
        Returns: AiRun[];
      };
      /** `20261112165020` (#714) — expires unsettled holds; returns the count. */
      expire_ai_spend_holds: {
        Args: { p_older_than: string };
        Returns: number;
      };
      /** `20261223155246`: see `cast_rush_bid_vote`. */
      extend_rush_bid_vote: {
        Args: { p_chapter_id: string; p_vote_id: string };
        Returns: Json;
      };
      /**
       * `20261125000245` (#5949). Files a meeting's posted minutes as a
       * `chapter_documents` row, or follows its name when filed already;
       * `null` when the minutes aren't the chapter's or aren't posted.
       */
      file_minutes_document: {
        Args: { p_chapter_id: string; p_meeting_id: string };
        Returns: string | null;
      };
      /**
       * `20261125000245` (#5949). Files up to `p_limit` posted minutes that
       * have no row yet, in every chapter; returns how many it filed.
       */
      file_unfiled_minutes: {
        Args: { p_limit: number };
        Returns: number;
      };
      /**
       * `20261229214206` (#9341). The chapters and councils where someone may write
       * to somebody now, or only `p_chapter`.
       */
      find_chapters_between: {
        Args: {
          p_viewer: string;
          p_viewer_chapter: string;
          p_chapter?: string | null;
        };
        Returns: OutsideChapterRow[];
      };
      /**
       * `20261230192623`. Notes which conversations between chapters have nobody
       * left in them, and answers those to delete, or whose files still are.
       */
      find_ended_shared_conversations: {
        Args: { p_limit: number };
        Returns: string[];
      };
      /**
       * `20261229214206` (#9341). Who someone may write to at other chapters: by a
       * name or a job, in one chapter, or both. Nothing without a chapter or a
       * word of two letters. 500 rows at most, whatever `p_limit` says.
       * `20261230021227` added who they have to ask, and `reach`.
       * `20261230062534` added members who can be found, who find people by name,
       * and `20261230091859` added `can_group`.
       */
      find_people_between_chapters: {
        Args: {
          p_viewer: string;
          p_viewer_chapter: string;
          p_query?: string | null;
          p_chapter?: string | null;
          p_limit?: number;
        };
        Returns: OutsidePersonRow[];
      };
      /** `20261112165050` (#720) — marks a source indexed or skipped. */
      finish_corpus_source: {
        Args: {
          p_source_id: string;
          p_revision: number;
          p_fingerprint: string;
          p_title: string | null;
          p_source_at: string | null;
          p_decays: boolean;
          p_chunk_count: number;
          p_skip_reason: string | null;
          /** `20261112170000` (#4314): what a chat window left out, and whose. */
          p_left_out_count?: number;
          p_left_out_author_ids?: string[] | null;
        };
        Returns: boolean;
      };
      /**
       * `20261230192623`. The files of a deleted one are gone, so
       * `find_ended_shared_conversations` stops answering it.
       */
      forget_ended_shared_conversation: {
        Args: { p_channel_id: string };
        Returns: undefined;
      };
      /**
       * `20261229211933` (#9340). Reports to Frapp, newest first, or the one named by
       * `p_id` in any state. Leaves out what is about the reviewer and what is
       * on a message they reported. `20261229214206` added `channel_type` and
       * `messages`.
       */
      frapp_reports: {
        Args: {
          p_reviewer: string;
          p_open?: boolean;
          p_id?: string;
          p_before?: string;
          p_limit?: number;
        };
        Returns: FrappReport[];
      };
      /**
       * `20261106210000`. Each channel's latest message that is not deleted
       * and not from a member the caller blocked, for Chat home's previews.
       * Rows for every channel in the chapter: the service filters by access.
       * `payload` is set only on an audit line; `content` is cut to 500.
       */
      get_channel_latest_messages: {
        Args: { p_chapter_id: string; p_user_id: string };
        Returns: {
          channel_id: string;
          message_id: string;
          sender_id: string | null;
          author_name: string | null;
          content: string;
          kind: string;
          payload: Record<string, unknown> | null;
          attachment_count: number;
          created_at: string;
          forwarded_from: ChatForwardedMessage | null;
          /** `20261114153147`: the latest message is a GIF (#4657). */
          has_gif: boolean;
          /** `20261118173407`: `sent` or `read` on the caller's own DM message (#5519). */
          read_status: string | null;
        }[];
      };
      /**
       * `20260816190000` (C1 of #937). Unread and mention tallies for every
       * channel in a chapter, for one viewer, in one round trip.
       *
       * Returns a row per channel in the chapter — including channels the
       * viewer cannot access and including channels with nothing unread (as
       * zero). Callers MUST filter to accessible channels; the service does
       * this with the same predicate the rest of chat uses, rather than a
       * second copy of the access rules in SQL.
       *
       * `p_user_id` is `users.id`, not `supabase_auth_id`.
       */
      get_channel_unread_counts: {
        /** `p_channel_id` (`20261204054340`, #6081): one channel; omitted, all. */
        Args: {
          p_chapter_id: string;
          p_user_id: string;
          p_channel_id?: string;
        };
        Returns: {
          channel_id: string;
          unread_count: number;
          mention_count: number;
          /** `20261126001026` (#6052): the cursor counted from; null if never opened. */
          last_read_at: string | null;
          /** `20261204054340` (#6660): the first counted message's time; null if none. */
          first_unread_at: string | null;
        }[];
      };
      /**
       * `20261110220000` (#3785). The caller's followed and muted threads in
       * one channel, with how many replies are new to them (0 when muted).
       * The service authorizes the channel first.
       */
      get_followed_thread_unread: {
        Args: { p_channel_id: string; p_user_id: string };
        Returns: FollowedThreadUnread[];
      };
      /**
       * `20260925200000` (#2303). The chapter's 1:1 DMs `p_user_id` has hidden
       * and that no newer, non-deleted message from a sender they have not
       * blocked has resurfaced.
       */
      get_hidden_channel_ids: {
        Args: { p_chapter_id: string; p_user_id: string };
        Returns: { channel_id: string }[];
      };
      /**
       * `20261114003341` (#4960). The distinct channels in a chapter holding
       * the caller's followed or muted threads.
       */
      get_member_thread_channel_ids: {
        Args: { p_chapter_id: string; p_user_id: string };
        Returns: { channel_id: string }[];
      };
      /**
       * `20261114003341` (#4960). The caller's followed and muted threads
       * across `p_channel_ids` (already authorized by the service), newest
       * activity first, with each one's new-reply count.
       */
      get_member_threads: {
        Args: {
          p_chapter_id: string;
          p_user_id: string;
          p_channel_ids: string[];
          p_limit: number;
        };
        Returns: MemberThreadRow[];
      };
      /**
       * `20260906120001` — per-member point totals for one chapter, summed in
       * Postgres. Bounds carry the same semantics as `get_points_report`:
       * `p_since` exclusive, `p_until` inclusive, either null unbounded. Rows
       * come back ordered by total descending, then `user_id` ascending.
       */
      get_points_leaderboard: {
        Args: {
          p_chapter_id: string;
          p_since?: string | null;
          p_until?: string | null;
        };
        Returns: {
          user_id: string;
          /** `bigint` in SQL; PostgREST serializes it as a JSON number. */
          total: number;
        }[];
      };
      /**
       * `20250226120000`, re-signed by `20260604140000` and again by
       * `20260902010001`: each parameter-list change drops the prior
       * signature, so this is the only one. `p_since` is an exclusive lower
       * bound and `p_until` an inclusive upper bound on `created_at`; either
       * null is unbounded on that side.
       */
      get_points_report: {
        Args: {
          p_chapter_id: string;
          p_user_id?: string | null;
          p_since?: string | null;
          p_until?: string | null;
        };
        Returns: {
          member_name: string;
          /** `bigint` in SQL; PostgREST serializes it as a JSON number. */
          total_points: number;
          breakdown_by_category: Record<string, number>;
        }[];
      };
      get_poll_user_votes_for_messages: {
        Args: { p_message_ids: string[]; p_user_id: string };
        Returns: {
          message_id: string;
          option_index: number;
        }[];
      };
      get_poll_vote_option_totals: {
        Args: { p_message_ids: string[] };
        Returns: {
          message_id: string;
          option_index: number;
          vote_count: number;
        }[];
      };
      /**
       * `20261112151000` (#3583). The caller's `users.id`, the chapter's
       * subscription state and module toggles, the caller's membership row
       * in it and the roles that row names, in one round trip, for the
       * chapter guards' prefetch. Service role only. Each part is `null`
       * (`roles` is `[]`) when its row does not exist.
       */
      get_request_context: {
        Args: { p_auth_id: string; p_chapter_id: string };
        Returns: Json;
      };
      /**
       * `20260809124500` — ranked APPROVED service time per member. Date
       * bounds are inclusive and compare against `date`, not `created_at`;
       * both are nullable for an all-time ranking.
       */
      get_service_leaderboard: {
        Args: {
          p_chapter_id: string;
          p_start_date?: string | null;
          p_end_date?: string | null;
        };
        Returns: ServiceLeaderboardRow[];
      };
      /**
       * `20260925200000` (#2303). Hides a 1:1 DM from `p_user_id`'s own list:
       * upserts their read receipt with `hidden_at` and `last_read_at` at the
       * database's `now()`. Empty result set means the row didn't match (wrong
       * id/chapter, or not a DM).
       */
      hide_direct_message: {
        Args: {
          p_channel_id: string;
          p_chapter_id: string;
          p_user_id: string;
        };
        Returns: ChannelReadReceipt[];
      };
      /**
       * `20261224123531` (#8757). Makes the user a member of the school by an
       * address already proved. Answers `{ ok, reason, member_id }`. Service
       * role only.
       */
      hold_school_address: {
        Args: {
          p_user_id: string;
          p_school_id: string;
          p_email: string;
          p_via: SchoolMember['verified_via'];
        };
        Returns: Json;
      };
      /**
       * `20261224075748` (#8969). How each chapter stands tonight, without
       * `p_team`'s accounts, and every deleted account. Service role only.
       */
      lake_state: {
        Args: { p_team: string[] };
        Returns: LakeState;
      };
      leave_group_dm: {
        Args: {
          p_channel_id: string;
          p_chapter_id: string;
          p_user_id: string;
        };
        Returns: ChatChannel[];
      };
      /** `20261230091859`. Ends a place in a `SHARED_GROUP`. False is a 404. */
      leave_shared_group: {
        Args: {
          p_channel_id: string;
          p_chapter_id: string;
          p_user_id: string;
        };
        Returns: boolean;
      };
      /**
       * `20260929230000` (#2878). Links a member's Discord account in one
       * chapter and attaches that author's imported rows in the chapter's
       * channels to them. Raises `23505` when the account is linked to another
       * member of the chapter and `42501` when the user is not a member.
       */
      link_discord_author: {
        Args: {
          p_chapter_id: string;
          p_user_id: string;
          p_discord_user_id: string;
          p_discord_username: string | null;
        };
        Returns: {
          discord_user_id: string;
          discord_username: string | null;
          linked_at: string;
          messages_linked: number;
        }[];
      };
      /**
       * `20261221091358` (#5985). Folds a form-created candidate into the
       * hand-added namesake its submission offered: `LinkInterestFormNamesakeResult`.
       */
      link_interest_form_namesake: {
        Args: { p_chapter_id: string; p_candidate_id: string };
        Returns: Json;
      };
      /**
       * `20261216064227` (#6564). The signed-in devices: record a request
       * from an Auth session, list the member's live sessions, sign one or
       * all others out, and whether a session is still live. Each takes the
       * member's `users.id` and touches only their own sessions; service
       * role only.
       */
      list_member_devices: {
        Args: { p_user_id: string };
        Returns: {
          session_id: string;
          app: string | null;
          platform: string | null;
          label: string | null;
          user_agent: string | null;
          signed_in_at: string | null;
          last_seen_at: string | null;
        }[];
      };
      /** `20261229201531` (#9419); service role only. */
      live_ai_connections: {
        Args: { p_user_id: string };
        Returns: Database['public']['Tables']['ai_connections']['Row'][];
      };
      /**
       * `20261222155801`. Stamps the member's read receipt and clears the chat
       * notifications the read covers, with the counts it replaced when asked.
       * Only a failed receipt is an error; the other two come back as text.
       * Checks no access: the service authorizes the channel first.
       */
      mark_channel_read: {
        Args: {
          p_chapter_id: string;
          p_user_id: string;
          p_channel_id: string;
          p_read_at: string;
          p_with_previous?: boolean;
        };
        Returns: {
          receipt: ChannelReadReceipt;
          previous: {
            channel_id: string;
            unread_count: number;
            mention_count: number;
            last_read_at: string | null;
            first_unread_at: string | null;
          } | null;
          previous_error: string | null;
          clear_error: string | null;
        };
      };
      /**
       * `20261202135954` (#6449). "Mark all here": `set_event_attendance_mark`
       * as PRESENT for each listed member who has no mark yet, in one
       * transaction; the ids marked now.
       */
      mark_event_attendance_here: {
        Args: {
          p_event_id: string;
          p_user_ids: string[];
          p_chapter_id: string;
          p_marked_by: string;
          p_point_value: number;
          p_event_name: string;
          p_check_in_time: string | null;
          /** `20261222211308`: the study time each mark gives, or null. */
          p_study_minutes: number | null;
        };
        Returns: string[];
      };
      /**
       * `20261224093712` (#8921). Matches a council's job to the chapter's roles, or
       * says it has none; neither clears the answer.
       */
      match_chapter_council_role: {
        Args: {
          p_chapter_id: string;
          p_label: string;
          p_role_ids: string[];
          p_none: boolean;
          p_set_by: string;
        };
        Returns: undefined;
      };
      /**
       * `20261112165050` (#720) — retrieval candidates for one chapter, for a
       * member of it only.
       */
      match_corpus_chunks: {
        Args: {
          p_chapter_id: string;
          p_user_id: string;
          p_query: string;
          p_embedding: string;
          p_embedding_model: string;
          p_limit: number;
          /** `20261113204057` (#4900): each narrows, null narrows nothing. */
          p_source_types?: string[];
          p_channel_ids?: string[] | null;
          p_author_id?: string;
          p_since?: string;
          p_until?: string;
        };
        Returns: CorpusCandidate[];
      };
      /**
       * `20261116044044` (#5119) — the sweep's next copy, compare-and-set on
       * the series' `next_due_date` and `latest_due_at`. Empty when another write got there first.
       */
      materialize_task_series_copy: {
        Args: {
          p_series_id: string;
          p_expected_next: string;
          p_expected_latest_due_at: string;
          p_occurrence_date: string;
          p_due_at: string | null;
          p_latest_due_at: string;
          p_next_due_date: string | null;
          p_end: boolean;
        };
        Returns: Task[];
      };
      /**
       * `20261229031225`. Of these stored recordings, the ones a recording or
       * minutes held for Undo still name.
       */
      meeting_audio_still_named: {
        Args: { p_paths: string[] };
        Returns: string[];
      };
      /** `20261216064227` (#6564), signed-in devices; service role only. */
      member_session_alive: {
        Args: { p_session_id: string };
        Returns: boolean;
      };
      /**
       * `20261223034859` (#8788) — `returns jsonb`. A council's Recruitment
       * page in one trip, each person's read logged first. A null term is
       * the current season.
       */
      /**
       * `20261223034859` (#8788) — `returns setof uuid`. Seasons open and
       * close on their dates; the councils whose season just opened.
       */
      /** `20261124223705` (#5974) — `returns jsonb`: `PnmMergeResult`. */
      merge_pnms: {
        Args: {
          p_council_id: string;
          p_survivor: string;
          p_loser: string;
          p_actor: string;
        };
        Returns: Json;
      };
      /**
       * `20261229211933` (#9340). Everyone this person blocked, in any chapter or
       * between them, one row a person, newest first.
       */
      my_blocks: {
        Args: { p_user: string };
        Returns: {
          user_id: string;
          name: string;
          avatar_url: string | null;
          chapter_name: string | null;
          created_at: string;
        }[];
      };
      /**
       * `20261230091859`. Names a `SHARED_GROUP`. False is a 404, before somebody of another
       * chapter has written too.
       */
      name_shared_group: {
        Args: {
          p_channel_id: string;
          p_chapter_id: string;
          p_user_id: string;
          p_name: string;
        };
        Returns: boolean;
      };
      /**
       * `20261222210842` (#8756) — `returns jsonb`. What a council review
       * link is about, refused to someone in the council.
       */
      open_council_review_link: {
        Args: { p_link_hash: string; p_actor: string };
        Returns: OpenCouncilReviewResult;
      };
      /** `20261224123530` (#8757) — `returns jsonb`. */
      open_join_requests: {
        Args: { p_chapter_id: string };
        Returns: OpenJoinRequest[];
      };
      /** `20261223155246`: see `cast_rush_bid_vote`. */
      open_rush_bid_vote_name: {
        Args: { p_chapter_id: string; p_name_id: string };
        Returns: Json;
      };
      /** `20261230021227`. Marks a request opened. False is one that isn't there. */
      open_shared_request: {
        Args: { p_user_id: string; p_chapter_id: string; p_id: string };
        Returns: boolean;
      };
      /** `20261116135639` (#5133) — pays a settled market, or re-pays a paid one whose winner changed. */
      pay_prediction_market: {
        Args: {
          p_chapter_id: string;
          p_market_id: string;
          p_answer_id: string | null;
          p_unquestioned_only?: boolean;
        };
        Returns: PredictionMarket;
      };
      /**
       * `20261229214206` (#9341). One person's card, or no row, which is the same
       * 404 as someone who isn't there. `20261230021227` added `reach`, and
       * `20261230091859` added `can_group`.
       */
      person_between_chapters: {
        Args: {
          p_viewer: string;
          p_viewer_chapter: string;
          p_person: string;
          p_chapter: string;
        };
        Returns: OutsidePersonCardRow[];
      };
      /**
       * `20261226003208`. The channels that decide what a reader sees of the
       * chapter's albums, or of one. Service role only.
       */
      photo_album_channel_ids: {
        Args: { p_chapter_id: string; p_album_id: string | null };
        Returns: string[];
      };
      /**
       * `20261226003208`. A page of `visible_photo_album_photos` for one
       * album: newest first when a channel keeps it, else in the order added.
       * Service role only.
       */
      photo_album_page: {
        Args: {
          p_chapter_id: string;
          p_album_id: string;
          p_hidden_user_ids: string[];
          p_readable_channel_ids: string[];
          p_after: string | null;
          p_after_id: string | null;
          p_limit: number;
        };
        Returns: VisibleAlbumPhoto[];
      };
      /**
       * `20261129223009` (#6263), since `20261226003208` for one album too.
       * Every album the reader sees, with its photo count, cover, days and
       * people. An album tied to a locked channel shows only when that channel
       * is in `p_readable_channel_ids`. Service role only.
       */
      photo_album_summaries: {
        Args: {
          p_chapter_id: string;
          p_hidden_user_ids: string[];
          p_readable_channel_ids: string[];
          p_album_id: string | null;
        };
        Returns: PhotoAlbumSummary[];
      };
      /** `20261116135639` (#5133) — one stake, locked on the staker then the market. */
      place_prediction_stake: {
        Args: {
          p_chapter_id: string;
          p_market_id: string;
          p_answer_id: string;
          p_user_id: string;
          p_amount: number;
          p_client_message_id: string;
          p_since: string | null;
          p_max_stake: number;
        };
        Returns: PredictionStake;
      };
      /** `20261224022932` (#8944). `p_email` null is the sign-in email. */
      prefer_contact_email: {
        Args: { p_user_id: string; p_email: string | null };
        Returns: ContactEmails[];
      };
      /** `20261125005308` (#5977). What the withdraw link's page shows. */
      preview_interest_form_withdrawal: {
        Args: { p_token_hash: string };
        Returns: Json;
      };
      /** `20261124223705` (#5974) — the PNM retention sweep; returns the count. */
      purge_expired_pnms: {
        Args: { p_now: string };
        Returns: number;
      };
      /**
       * `20261125005308` (#5977). A chapter's form PNMs join its council's
       * master list once the link is accepted and a season is open.
       */
      push_up_chapter_form_interests: {
        /** `p_owe_email` since `20261221085559` (#5985). */
        Args: { p_chapter_id: string; p_owe_email?: boolean };
        Returns: Json;
      };
      /**
       * `20261222165646`, the strip's rows since `20261225030919` (#8804). What
       * `read_chapter_people` answers, plus the channel, its newest `p_limit`
       * messages, the reactions, files and link images on them, the messages
       * its photo background rests on, and the newest `p_important_limit`
       * flagged Important since `p_important_since` with which of them the
       * caller has seen. Null for a caller who is no member of the chapter; only
       * `user_id` and a null `channel` for a channel that isn't the chapter's.
       * Rows only: the service decides who may see the channel.
       */
      read_channel_open: {
        Args: {
          p_auth_id: string;
          p_chapter_id: string;
          p_channel_id: string;
          p_limit: number;
          p_important_since: string;
          p_important_limit: number;
        };
        Returns:
          | ({
              user_id: string;
              channel: ChatChannel;
              messages: ChatMessage[];
              background_lines: ChatMessage[];
              important: ImportantMessageRow[];
              important_seen: { message_id: string }[];
              blocked_user_ids: string[];
              actions: ChatMessageAction[];
              attachments: (ChatMessageAttachment & {
                sender_id: string | null;
              })[];
              link_images: {
                message_id: string;
                image_path: string;
                sender_id: string | null;
              }[];
            } & Database['public']['Functions']['read_chapter_people']['Returns'])
          | { user_id: string; channel: null }
          | null;
      };
      /**
       * `20261222165646`. The chapter, its members with the names and pictures
       * they show, and the roles, tiers and groups that decide what each may
       * see.
       */
      read_chapter_people: {
        Args: { p_chapter_id: string };
        Returns: {
          chapter: Chapter;
          members: Member[];
          identities: UserDisplayIdentity[];
          roles: Role[];
          tiers: RoleTier[];
          groups: ChapterGroup[];
          memberships: ChapterGroupMembership[];
        };
      };
      /**
       * `20261112170000` (#4314), `kind` since `20261116171551` — a chat window's readable messages, oldest
       * conversation first; one row with a null `message_id` when it holds
       * none, no row when it is gone or its channel is a DM.
       */
      read_chat_corpus_window: {
        Args: { p_chapter_id: string; p_window_id: string };
        Returns: {
          channel_id: string;
          channel_name: string;
          day: string;
          message_id: string | null;
          sender_id: string | null;
          sender_name: string | null;
          content: string | null;
          created_at: string | null;
          thread_root_id: string | null;
          conversation_at: string | null;
          /** `20261116171551` (#4915): the message's `chat_messages.kind`. */
          kind: string | null;
        }[];
      };
      /**
       * `20261113204057` (#4900) — one indexed source's passages in order,
       * for a member of the chapter; never a chat window.
       */
      read_corpus_source_chunks: {
        Args: {
          p_chapter_id: string;
          p_user_id: string;
          p_source_type: string;
          p_source_id: string;
          p_offset: number;
          p_limit: number;
        };
        Returns: {
          chunk_id: string;
          chunk_index: number;
          heading: string | null;
          content: string;
          page_start: number | null;
          page_end: number | null;
          title: string;
          source_at: string | null;
          chunk_count: number;
        }[];
      };
      /**
       * `20261222173333` (#8721). The rows behind the first-screen sections
       * named by `p_parts`, each part's keys present only when asked for. Null
       * for a caller who is no member of the chapter. Rows only: the services
       * decide who may see what.
       */
      read_first_screen: {
        Args: {
          p_auth_id: string;
          p_chapter_id: string;
          p_parts: string[];
          p_files: number;
          p_notices: number;
        };
        Returns:
          | ({ user_id: string } & Partial<
              Database['public']['Functions']['read_chapter_people']['Returns']
            > & {
                user?: User;
                settings?: UserSettings | null;
                new_frapp_preview?: NewFrappPreview | null;
                release_ring?: ReleaseRingParts | null;
                own_memberships?: Member[];
                own_chapters?: Chapter[];
                slugs?: TenantSlug[];
                channels?: ListedChatChannel[];
                hidden_channel_ids?: string[];
                categories?: ChatChannelCategory[];
                levels?: ChatNotificationPreference[];
                sidebar?: ChatSidebarPreferences | null;
                pins?: string[];
                unread?: Database['public']['Functions']['get_channel_unread_counts']['Returns'];
                blocked_user_ids?: string[];
                events?: Event[];
                files?: Partial<ChapterDocument>[];
                restricted_folders?: Partial<ChapterDocumentFolder>[];
                notices?: Notification[];
                chat_notices?: Notification[];
              })
          | null;
      };
      /**
       * `20261223031801` (#7606). The files a Resources list needs, and the
       * folders, minutes, events and groups that decide who sees each; null
       * for a caller outside the chapter. Every row, with no access rule
       * applied.
       */
      read_resources: {
        Args: {
          p_auth_id: string;
          p_chapter_id: string;
          p_every_file: boolean;
        };
        Returns: {
          user_id: string;
          chapter: Chapter;
          memberships: ChapterGroupMembership[];
          folders: ChapterDocumentFolder[];
          files: ChapterDocument[];
          minutes: MeetingSummary[];
          events: Event[];
        } | null;
      };
      /**
       * `20261229025539` (#7680). What Resources opens with; `counts` are of
       * the files that follow their folder. Null as in `read_resources`.
       */
      read_resources_summary: {
        Args: { p_auth_id: string; p_chapter_id: string };
        Returns:
          | (NonNullable<
              Database['public']['Functions']['read_resources']['Returns']
            > & {
              counts: DocumentFolderCount[];
            })
          | null;
      };
      /** `20261224071727` (#8877). */
      record_chapter_referral: {
        Args: { p_new_chapter: string; p_slug: string };
        Returns: boolean;
      };
      /**
       * `20261205014255` (#6611). Records a member's use of an app today, or
       * answers false when the row already says so; service role only.
       */
      record_member_app_seen: {
        Args: {
          p_user_id: string;
          p_app: string;
          p_platform: string | null;
          p_version: string | null;
          p_build: number | null;
        };
        Returns: boolean;
      };
      /** `20261216064227` (#6564), signed-in devices; service role only. */
      record_member_device: {
        Args: {
          p_user_id: string;
          p_session_id: string;
          p_app: string;
          p_platform: string | null;
          p_label: string | null;
        };
        Returns: boolean;
      };
      /** `20261124223705` (#5974) — `returns jsonb` `{ ok, reason, pnm_id, interest_id, registration_id }`. */
      record_pnm_interest: {
        Args: {
          p_pnm_id: string;
          p_chapter_id: string;
          p_source: string;
          p_source_label: string | null;
          p_council_id: string | null;
          p_term: string | null;
        };
        Returns: Json;
      };
      /** `20261223155246`: see `cast_rush_bid_vote`. */
      record_rush_bid_vote_results: {
        Args: { p_chapter_id: string; p_actor_id: string; p_results: Json };
        Returns: Json;
      };
      /**
       * `20261215045123` (#8003). Records one nudge (a reminder with no chat
       * message), or answers false when the task was nudged within the window
       * already, by anyone.
       */
      record_task_nudge: {
        Args: {
          p_chapter_id: string;
          p_task_id: string;
          p_sender_id: string;
          p_assignee_id: string;
          p_window_seconds: number;
        };
        Returns: boolean;
      };
      /**
       * `20261201185031` (#6485). Records one chat reminder about a task, or
       * answers false when it isn't counted: the sender reminded about it
       * within the window already, or this message already counted.
       */
      record_task_reminder: {
        Args: {
          p_chapter_id: string;
          p_task_id: string;
          p_group_id: string | null;
          p_sender_id: string;
          p_assignee_id: string;
          p_message_id: string;
          p_window_seconds: number;
        };
        Returns: boolean;
      };
      /** `20261229191819` (#9416); service role only. */
      release_app_sign_in_request: {
        Args: { p_user_id: string; p_request_id: string };
        Returns: boolean;
      };
      /**
       * `20261119181810` (#5471). Undoes a minutes reminder the API could not
       * send: takes back the caller's ask, un-counts the asks it spoke for and
       * clears the meeting's cooldown.
       */
      release_meeting_minutes_ping: {
        Args: { p_meeting_id: string; p_chapter_id: string; p_user_id: string };
        Returns: undefined;
      };
      /**
       * `20260928170000` (#1302). Atomically removes `p_user_id` from a
       * PRIVATE channel's `member_ids`. Empty result set means the row didn't
       * match (wrong id/chapter, not PRIVATE) or the removal would have left
       * no current chapter member listed, which it refuses.
       */
      /**
       * `20261118043407` — give a claimed task back: the task goes and its
       * posting opens again. Raises P0002 (not claimed from a posting), 42501
       * (not the assignee) or FR409 (already done).
       */
      release_open_task: {
        Args: {
          p_chapter_id: string;
          p_task_id: string;
          p_user_id: string;
        };
        Returns: OpenTask[];
      };
      /** `20261222134832` (#7336), always one row; service role only. */
      release_ring_of: {
        Args: { p_user_id: string };
        Returns: ReleaseRingParts[];
      };
      /** `20261224022932` (#8944). A preferred one leaves the sign-in email. */
      remove_contact_email: {
        Args: { p_user_id: string; p_email: string };
        Returns: ContactEmails[];
      };
      remove_private_channel_member: {
        Args: {
          p_channel_id: string;
          p_chapter_id: string;
          p_user_id: string;
        };
        Returns: ChatChannel[];
      };
      /**
       * `20260928170000` (#1302). Removes `p_user_id` from every PRIVATE
       * channel's `member_ids` in the chapter, for `MemberService.remove`.
       * Returns the ids of the channels it changed.
       */
      remove_user_from_private_channels: {
        Args: {
          p_chapter_id: string;
          p_user_id: string;
        };
        Returns: string[];
      };
      /**
       * `20261113053718` (#3642). Renames a document type and every document
       * of it (by `document_type_key`) in one transaction; no row when the
       * chapter has no such type, unique_violation when the name is taken.
       */
      rename_chapter_document_type: {
        Args: { p_chapter_id: string; p_type_id: string; p_name: string };
        Returns: ChapterDocumentType[];
      };
      /**
       * `20261116185618` (#3642 piece 1). Renames a folder and re-files its
       * documents in one transaction; no row when the folder isn't there.
       */
      rename_document_folder: {
        Args: { p_chapter_id: string; p_folder_id: string; p_name: string };
        Returns: ChapterDocumentFolder[];
      };
      /** `20261110170000` (#3939) — `returns setof chapter_pledge_classes`. */
      reorder_chapter_pledge_classes: {
        Args: { p_chapter_id: string; p_ids: string[] };
        Returns: PledgeClass[];
      };
      /**
       * `20261111190000`. The chapter's category order in array order; any
       * category not listed keeps its relative order after them. Returns
       * every category of the chapter in its new order.
       */
      reorder_chat_categories: {
        Args: {
          p_chapter_id: string;
          p_category_ids: string[];
        };
        Returns: ChatChannelCategory[];
      };
      /**
       * `20261111190000`. Files the listed channels under one section
       * (`p_category_id` null is the default Channels section) in array
       * order, and renumbers the rest of that section after them. Skips DMs,
       * group DMs and the audit log. Returns the listed rows.
       */
      reorder_chat_channels: {
        Args: {
          p_chapter_id: string;
          p_category_id: string | null;
          p_channel_ids: string[];
        };
        Returns: ChatChannel[];
      };
      /**
       * `20261112001000` (#4071) — `returns setof role_tiers`. Raises
       * `check_violation` when `p_ids` is not exactly the chapter's tiers or
       * its order no longer starts with `p_fixed_ids`; since `20261113164050`
       * (#4548), `invalid_parameter_value` when the order puts a New Member or
       * Alumni tier above the Everyone tier.
       */
      reorder_role_tiers: {
        Args: { p_chapter_id: string; p_ids: string[]; p_fixed_ids: string[] };
        Returns: RoleTier[];
      };
      /**
       * `20261130200544` (#4596) — `returns setof roles`. Sets each named
       * role's `display_order` in one statement; raises `check_violation`
       * when a role is named twice, isn't the chapter's or isn't in the list,
       * or a list role's order, tier or self-assignable flag changed since
       * the API read it.
       */
      reorder_roles: {
        Args: {
          p_chapter_id: string;
          p_ids: string[];
          p_orders: number[];
          p_list_ids: string[];
          p_list_orders: number[];
          p_list_tier_ids: (string | null)[];
          p_list_self_assignable: boolean[];
        };
        Returns: Role[];
      };
      /** `20261125005308` (#5977). Replaces a chapter's live interest form in one transaction. */
      replace_interest_form: {
        Args: { p_chapter_id: string; p_slug: string; p_actor: string };
        Returns: ChapterInterestForm;
      };
      /**
       * `20261230021227`. Opens a report on everyone who had 5 of their last 10
       * requests declined or blocked, once until they send more. How many.
       */
      report_declined_requests: {
        Args: Record<string, never>;
        Returns: number;
      };
      /**
       * `20261229214206` (#9341). Reports one person in a `SHARED_DM` to Frapp with
       * their last 10 messages. Pressed again it answers the open report.
       */
      report_shared_person: {
        Args: {
          p_reporter: string;
          p_chapter_id: string;
          p_channel_id: string;
          p_person: string;
          p_reason: string;
          p_details: string | null;
        };
        Returns: ReportSharedPersonRead | null;
      };
      /** `20261230021227`. Reports a request to Frapp, and declines it. */
      report_shared_request: {
        Args: {
          p_reporter: string;
          p_chapter_id: string;
          p_id: string;
          p_reason: string;
          p_details: string | null;
        };
        Returns: ReportSharedRequestRead | null;
      };
      /**
       * `20261119181810` (#5471). Records a member's ask for unposted minutes
       * and decides, under a lock on the meeting, whether it pings: one ask
       * per member per meeting, one ping per meeting per cooldown.
       */
      request_meeting_minutes: {
        Args: {
          p_meeting_id: string;
          p_chapter_id: string;
          p_user_id: string;
          p_cooldown_seconds: number;
        };
        Returns: { requested: boolean; ping: boolean; asked: number }[];
      };
      /**
       * `20261112170000` (#4314) — reads again every chat window that holds or
       * left out one of `p_user_ids`; returns how many.
       */
      requeue_chat_corpus_by_authors: {
        Args: { p_user_ids: string[]; p_chapter_id: string | null };
        Returns: number;
      };
      /**
       * `20261112165020` (#714) — holds an AI call's worst-case cost against
       * the platform, chapter and member caps. One row: the hold's id, or the
       * cap it would cross. Amounts are bigint micro-USD.
       */
      reserve_ai_spend: {
        Args: {
          p_chapter_id: string;
          p_user_id: string | null;
          p_run_id: string | null;
          p_task: string;
          p_family: string;
          p_provider: string;
          p_model: string;
          p_prompt_version: string;
          p_reserved_cost_micro_usd: number;
          p_chapter_cap_micro_usd: number | null;
          p_member_cap_micro_usd: number | null;
          p_platform_cap_micro_usd: number | null;
          p_now: string;
        };
        Returns: {
          reservation_id: string | null;
          refused: string | null;
          platform_spent_before: number | string;
          platform_spent_after: number | string;
        }[];
      };
      /**
       * `20261229031225`. Undo for `delete_minutes`; service role only, like
       * it.
       */
      restore_minutes: {
        Args: {
          p_chapter_id: string;
          p_meeting_id: string;
          p_restored_by: string;
          p_deleted_since: string;
        };
        Returns: RestoreMinutesOutcome;
      };
      /**
       * `20261130021214` (#6288) — a roll-call tick: the PRESENT row and the
       * event's points, or no row when the member already has one.
       */
      roll_call_check_in: {
        Args: {
          p_event_id: string;
          p_user_id: string;
          p_chapter_id: string;
          p_check_in_time: string | null;
          p_point_value: number;
          p_event_name: string;
          p_checked_in_by: string;
        };
        Returns: EventAttendance[];
      };
      /**
       * `20260829000000` — `returns semester_archives`. Archives the period and
       * swaps New Member → Member across the chapter in one transaction. Returns
       * the single created archive row (a composite, not `setof`), so this is the
       * row type rather than an array. Only reached when promotion is requested;
       * a plain rollover still goes through `semester_archives.insert`.
       */
      rollover_semester: {
        Args: {
          p_chapter_id: string;
          p_label: string;
          p_start_date: string;
          p_end_date: string;
          p_new_member_role_id: string;
          p_member_role_id: string;
        };
        Returns: SemesterArchive;
      };
      /** `20261223155246`: who votes under the chapter's settings today. */
      rush_bid_vote_members: {
        Args: { p_chapter_id: string };
        Returns: string[];
      };
      /** `20261223155246`: one member's reading of a vote's names. */
      rush_bid_vote_names_for: {
        Args: { p_chapter_id: string; p_vote_id: string; p_user_id: string };
        Returns: RushBidVoteNameReading[];
      };
      /** `20261113040011`. Raises `form_card_missing` or `form_closed`. */
      save_chat_form_response: {
        Args: {
          p_message_id: string;
          p_user_id: string;
          p_answers: Json;
        };
        Returns: ChatFormResponse;
      };
      /**
       * `20261207034842` (#6061). Which every-minute jobs have anything due,
       * by name (`ScheduledWorkKey`). Read-only; service role only.
       */
      scheduled_work_due: {
        Args: {
          p_now: string;
          p_link_title_since: string;
          p_link_title_retry_before: string;
          p_google_calendar_states_before: string;
          p_corpus_fingerprint: string;
        };
        Returns: string[];
      };
      /** `20261224123530` (#8757) — `returns jsonb`. */
      school_councils: {
        Args: { p_school_id: string; p_user_id: string };
        Returns: SchoolCouncil[];
      };
      /**
       * `20261224030340` (#8915). The schools an address proves: its closest
       * verified domain, several when they share it; suspended schools
       * included. Service role only.
       */
      school_ids_for_email: {
        Args: { p_email: string };
        Returns: string[];
      };
      /**
       * `20261224030340` (#8915). The schools an email domain proves; none for
       * a graduate's host. Suspended schools included. Service role only.
       */
      schools_for_email_domain: {
        Args: { p_domain: string };
        Returns: string[];
      };
      /**
       * `20261106190000` (#585). Backwork search over title, course,
       * department, professor and tags, with trigram typo tolerance, ranked
       * word matches first. One chapter only; at most 50 rows.
       */
      search_backwork_resources: {
        Args: { p_chapter_id: string; p_query: string; p_limit?: number };
        Returns: BackworkResource[];
      };
      /**
       * `20261107043000`. Onboarding chapter search: word prefixes over
       * organization, letters, chapter, school and aliases, with trigram typo
       * tolerance. Global reference data, no chapter scope; at most 50 rows.
       */
      search_chapter_directory: {
        Args: {
          p_query: string;
          p_university?: string | null;
          p_limit?: number;
        };
        Returns: ChapterDirectoryEntry[];
      };
      /**
       * `20261112131300` (#3965). Chat search with a filter and no text: each
       * handed channel's newest matches through an index, merged, newest
       * first. Reads only the channel ids it is handed (the caller decides
       * access); `p_has` is `file | image | link | poll`; at most 100 rows.
       */
      search_chat_messages_filtered: {
        Args: {
          p_channel_ids: string[];
          p_sender_id: string | null;
          p_after: string | null;
          p_before: string | null;
          p_has: string[];
          p_limit: number;
        };
        Returns: ChatMessage[];
      };
      /**
       * `20261207062626` (#3604). Chat search with text: one full-text match
       * (`websearch`, `english`) over the channel ids it is handed (the
       * caller decides access), with the same optional sender, date bounds
       * and `p_has` as `search_chat_messages_filtered`; newest first, at most
       * 100 rows.
       */
      search_chat_messages_text: {
        Args: {
          p_channel_ids: string[];
          p_query: string;
          p_sender_id: string | null;
          p_after: string | null;
          p_before: string | null;
          p_has: string[];
          p_limit: number;
        };
        Returns: ChatMessage[];
      };
      /**
       * `20261225015515` (#9019). Event search: a word of the name starts with
       * each word typed, or the full-text query matches the name or
       * description. Name matches first, then soonest ahead. One chapter only;
       * at most 50 rows, the caller decides which of them may be seen.
       */
      search_events: {
        Args: {
          p_chapter_id: string;
          p_query: string;
          p_limit?: number;
          p_offset?: number;
        };
        Returns: Event[];
      };
      /**
       * `20261225015515` (#9019). Member search by display name, matched as
       * `search_events` matches a name. One chapter only; at most 50 rows.
       */
      search_members: {
        Args: { p_chapter_id: string; p_query: string; p_limit?: number };
        Returns: Member[];
      };
      /**
       * `20261124182353` (#5929). Schools by name, short name or alias for
       * the onboarding step, best match first; suspended schools left out.
       * Global reference data, no tenant scope; at most 50 rows.
       */
      search_schools: {
        Args: { p_query: string; p_limit: number };
        Returns: SchoolSearchRow[];
      };
      /**
       * `20261114171856` (#4958) — adds (`p_join`: a marked role, never for
       * someone a role of theirs leaves out of events, `20261224065903`) or
       * removes (any unkeyed role outside the tiers) a role on a
       * member, under the role-then-member locks `delete_role` takes. One
       * row: `ok` with the written `role_ids`, `not_assignable`, `left_out` or
       * `no_member`.
       */
      self_assign_role: {
        Args: {
          p_chapter_id: string;
          p_member_id: string;
          p_role_id: string;
          p_join: boolean;
        };
        Returns: {
          outcome: 'ok' | 'not_assignable' | 'left_out' | 'no_member';
          role_ids: string[] | null;
        }[];
      };
      /**
       * `20261230021227`. The first message to someone out of reach, or the
       * conversation to send it in. The words are stored only as a request.
       */
      send_shared_request: {
        Args: {
          p_user_id: string;
          p_chapter_id: string;
          p_target: string;
          p_target_chapter: string;
          p_words: string;
          p_client_message_id: string;
          p_starts_per_day: number;
          p_min_hours: number;
          p_per_day: number;
          p_per_week: number;
          p_per_chapter: number;
        };
        Returns: SendSharedRequestRead;
      };
      /**
       * `20261201193755` (#6438). Turns a channel's "Keep a photo album" on
       * (reusing or making its album, then adding the channel's photos once)
       * or off; returns the album's id, or null turning off a channel with
       * none. Raises 42501 for a DM, a group DM or the audit log.
       * Service role only.
       */
      set_channel_photo_album: {
        Args: {
          p_chapter_id: string;
          p_channel_id: string;
          p_follow: boolean;
          p_title: string;
          p_user_id: string;
        };
        Returns: string | null;
      };
      /** `20261224024051` (#8909). Chooses or clears who fills a role a council asks for. */
      set_chapter_council_role: {
        Args: {
          p_chapter_id: string;
          p_label: string;
          p_user_id: string | null;
          p_set_by: string;
        };
        Returns: undefined;
      };
      /**
       * `20261111233000` (#3722). Sets a category's who-can-see and
       * who-can-post lists, and the same lists on every channel in it that
       * matched the category before, in one transaction. Returns the ids of
       * the channels that followed.
       */
      set_chat_category_access: {
        Args: {
          p_chapter_id: string;
          p_category_id: string;
          p_who_can_see: string[] | null;
          p_who_can_post: string[] | null;
        };
        Returns: string[];
      };
      /**
       * `20260901180000` (#348). Atomically removes `p_user_id` from a
       * GROUP_DM's `member_ids` and archives the row once <= 1 member
       * remains — `array_remove` referencing the table's own column directly
       * (not an app-computed value) is what makes concurrent leaves
       * serialize correctly instead of losing an update. Empty result set
       * means the row didn't match (wrong id/chapter, or not a GROUP_DM).
       */
      /**
       * `20261106010000`. Makes one channel the chapter's default and unsets
       * the old one in the same transaction. Empty when the channel is not
       * in the chapter or is a DM.
       */
      set_chat_channel_default: {
        Args: {
          p_channel_id: string;
          p_chapter_id: string;
        };
        Returns: ChatChannel[];
      };
      /**
       * `20261230062534`. Turns that on or off, and answers what it now is. No row
       * for someone who can't turn it on.
       */
      set_chat_findable: {
        Args: { p_user_id: string; p_chapter_id: string; p_findable: boolean };
        Returns: ChatFindableSetting[];
      };
      /**
       * `20260929213000` (#2877). Folds or unfolds one sidebar section for one
       * member in one chapter, creating the row on first use.
       */
      set_chat_sidebar_section_collapsed: {
        Args: {
          p_user_id: string;
          p_chapter_id: string;
          p_section_key: string;
          p_collapsed: boolean;
        };
        Returns: ChatSidebarPreferences[];
      };
      /** `20261124223705` (#5974) — `returns jsonb`: `CouncilChapterStatusResult`. */
      set_council_chapter_status: {
        Args: {
          p_council_id: string;
          p_chapter_id: string;
          p_side: string;
          p_status: string;
          p_actor: string;
          p_link_id: string | null;
        };
        Returns: Json;
      };
      /**
       * `20261202161540` (#6449) — `returns jsonb`. Saves a folder's three
       * lists under its lock, only while they are still the expected ones,
       * and on those of `p_inside_ids` that are inside it and held the same.
       */
      set_document_folder_access: {
        Args: {
          p_chapter_id: string;
          p_folder_id: string;
          p_expected_who_can_see: string[] | null;
          p_expected_can_edit: string[];
          p_expected_can_manage: string[];
          p_who_can_see: string[] | null;
          p_can_edit: string[];
          p_can_manage: string[];
          p_inside_ids: string[];
        };
        Returns: ChapterDocumentFolderAccessResult;
      };
      /**
       * `20261202135954` (#6449) — `returns jsonb`: `AttendanceMarkWrite`.
       * Sets or clears (`p_status` null) one organizer's mark with the points
       * and the excuse it implies, in one transaction.
       */
      set_event_attendance_mark: {
        Args: {
          p_event_id: string;
          p_user_id: string;
          p_chapter_id: string;
          p_status: AttendanceMark | null;
          p_marked_by: string;
          p_point_value: number;
          p_event_name: string;
          p_check_in_time: string | null;
          p_only_unmarked: boolean;
          p_absent_when_cleared: boolean;
          p_keep_others_absent: boolean;
          /** `20261222211308`: the study time a Here gives, or null. */
          p_study_minutes: number | null;
        };
        Returns: AttendanceMarkWrite;
      };
      /**
       * `20261113184311` (#4830). Writes a member's `role_ids` only if the row
       * still holds `p_expected` and every newly given id names a live role;
       * returns the row, or none when it wrote nothing.
       */
      /**
       * `20261210234930` (#6529). Writes one or two classes' fraternal order,
       * all or none; FR409 for a stale list. Service role only.
       */
      set_fraternal_order: {
        Args: { p_chapter_id: string; p_classes: ClassMemberOrder[] };
        Returns: Member[];
      };
      set_member_role_ids: {
        Args: {
          p_chapter_id: string;
          p_member_id: string;
          p_expected: string[];
          p_role_ids: string[];
        };
        Returns: Member[];
      };
      /** `20261124223705` (#5974) — `returns jsonb` `{ ok, reason, link }`. */
      set_school_chapter_status: {
        Args: {
          p_link_id: string;
          p_chapter_id: string;
          p_status: string;
          p_actor: string;
        };
        Returns: Json;
      };
      /**
       * `20261222211308` (#8758). Sets the same study hours for each member
       * named; returns the ids whose hours changed.
       */
      set_study_hour_requirements: {
        Args: {
          p_chapter_id: string;
          p_user_ids: string[];
          p_minutes: number;
          p_kind: StudyRequirementKind;
          p_due_on: string | null;
          p_week: string;
          p_today: string;
          p_set_by: string;
        };
        Returns: string[];
      };
      /**
       * `20261112165020` (#714) — settles a hold with the call's real counts
       * and cost, or records a call made with no hold. Returns `settled`,
       * `inserted` or `missing`.
       */
      settle_ai_spend: {
        Args: {
          p_reservation_id: string | null;
          p_chapter_id: string;
          p_user_id: string | null;
          p_run_id: string | null;
          p_task: string;
          p_family: string;
          p_provider: string;
          p_model: string;
          p_prompt_version: string;
          p_outcome: string;
          p_error_kind: string | null;
          p_input_tokens: number;
          p_output_tokens: number;
          p_cached_input_tokens: number;
          p_cost_micro_usd: number;
          p_bill_reservation: boolean;
          p_latency_ms: number;
          p_now: string;
          /** `20261112190000` (#712): seconds of audio, transcription only. */
          p_audio_seconds?: number;
        };
        Returns: string;
      };
      settle_chapter_referrals: {
        Args: {
          p_members: number;
          p_weeks: number;
          p_months: number;
          p_yearly: number;
        };
        Returns: number;
      };
      /** `20261223155246`: see `cast_rush_bid_vote`. Null settles every chapter's. */
      settle_due_rush_bid_votes: {
        Args: { p_chapter_id: string | null };
        Returns: Json;
      };
      /**
       * `20261229211933` (#9340). Everyone this person blocked, between chapters or
       * inside any: the mask for a conversation between chapters.
       */
      shared_blocked_user_ids: {
        Args: { p_user_id: string };
        Returns: string[];
      };
      /** `20261229211933` (#9340). The other way round: who of these blocked the sender. */
      shared_blockers_among: {
        Args: { p_blocked_user_id: string; p_candidates: string[] };
        Returns: string[];
      };
      /**
       * `20261229211933` (#9340). Who is in a conversation between chapters, and whose
       * words the viewer can still see (`here` false). Null for a viewer who
       * isn't in it. `branding` never goes out raw: `tenantView`. `20261229214206`
       * added `chapter_name`, `class_year` and `bio`.
       */
      shared_conversation_people: {
        Args: { p_channel_id: string; p_viewer_id: string };
        Returns: SharedConversationPeopleRead | null;
      };
      /**
       * `20261229211933` (#9340). The council channels in one chapter's or council's
       * Chat for one person, unread and last words included. Nothing for a
       * chapter they have no seat for.
       */
      shared_conversations: {
        Args: { p_chapter_id: string; p_user_id: string };
        Returns: SharedConversationRow[];
      };
      /**
       * `20261229214206` (#9341). Someone's conversations with one person at another
       * chapter, in one chapter's or council's Chat, the latest 500.
       * `20261230021227` added `request_id`.
       */
      shared_dms: {
        Args: { p_chapter_id: string; p_user_id: string };
        Returns: SharedDmRow[];
      };
      /**
       * `20261229214206` (#9341). Whether New message offers other chapters, told
       * from this person alone.
       */
      shared_finder_state: {
        Args: { p_chapter_id: string; p_user_id: string };
        Returns: SharedFinderState;
      };
      /**
       * `20261230091859`. Who in someone's own chapter or council they can put in a group
       * with other chapters. Nobody for someone who can't start one.
       */
      shared_group_own_people: {
        Args: { p_viewer: string; p_chapter_id: string };
        Returns: { user_id: string }[];
      };
      /**
       * `20261230091859`. Someone's groups with other chapters, in one chapter's or
       * council's Chat, the latest 500.
       */
      shared_groups: {
        Args: { p_chapter_id: string; p_user_id: string };
        Returns: SharedGroupRow[];
      };
      /** `20261230021227`. The requests that wait for someone in one chapter, or the one named. */
      shared_requests_received: {
        Args: { p_chapter_id: string; p_user_id: string; p_id?: string };
        Returns: ReceivedSharedRequestRow[];
      };
      /**
       * `20261230021227`. The ones someone sent from one chapter that aren't
       * conversations, or the one named. Waiting, declined and blocked are alike.
       */
      shared_requests_sent: {
        Args: { p_chapter_id: string; p_user_id: string; p_id?: string };
        Returns: SentSharedRequestRow[];
      };
      /** `20261216064227` (#6564), signed-in devices; service role only. */
      sign_out_member_device: {
        Args: { p_user_id: string; p_session_id: string };
        Returns: boolean;
      };
      /** `20261216064227` (#6564), signed-in devices; service role only. */
      sign_out_other_member_devices: {
        Args: { p_user_id: string; p_keep_session_id: string };
        Returns: number;
      };
      /** `20261223155246`: see `cast_rush_bid_vote`. */
      skip_rush_bid_vote_name: {
        Args: { p_chapter_id: string; p_name_id: string };
        Returns: Json;
      };
      /**
       * `20261224022932` (#8944). Counts the ceilings and stores a new code
       * for `users.contact_emails`. Answers
       * `{ ok, reason, id, expires_at, retry_after_seconds }`.
       */
      start_contact_email_code: {
        Args: {
          p_user_id: string;
          p_email: string;
          p_code_salt: string;
          p_code_hash: string;
          p_ip_hash: string | null;
          p_ttl_seconds: number;
          p_window_seconds: number;
          p_max_per_address: number;
          p_max_per_ip: number;
          p_max_per_account: number;
          p_cooldown_seconds: number;
          /** `20270102015027` (#6598): the role a code is for. */
          p_role_id?: string | null;
        };
        Returns: Json;
      };
      /** `20261125005308` (#5977). Records an interest form's code under its ceilings. */
      start_interest_form_code: {
        Args: {
          p_form_id: string;
          p_email: string;
          p_code_salt: string;
          p_code_hash: string;
          p_ip_hash: string | null;
          p_ttl_seconds: number;
          p_window_seconds: number;
          p_max_per_address: number;
          p_max_per_ip: number;
          p_cooldown_seconds: number;
        };
        Returns: Json;
      };
      /** `20261223155246`: see `cast_rush_bid_vote`. */
      start_rush_bid_vote: {
        Args: {
          p_chapter_id: string;
          p_actor_id: string;
          p_mode: string;
          p_closes_at: string | null;
        };
        Returns: Json;
      };
      /**
       * `20261124182353` (#5929). Opens a school-email code, counting the
       * address, IP and account ceilings under advisory locks. Answers
       * `{ ok, reason, id, expires_at, retry_after_seconds }`.
       */
      start_school_email_verification: {
        Args: {
          p_user_id: string;
          p_school_id: string;
          p_email: string;
          p_code_salt: string;
          p_code_hash: string;
          p_ip_hash: string | null;
          p_ttl_seconds: number;
          p_window_seconds: number;
          p_max_per_address: number;
          p_max_per_ip: number;
          p_max_per_account: number;
          p_cooldown_seconds: number;
        };
        Returns: Json;
      };
      /**
       * `20261229214206` (#9341). Opens the one conversation for a pair, or says why
       * not. One the caller already has is never refused. `20261230021227` added
       * `accepted` and `ask_first`: writing to someone who asked accepts it.
       */
      start_shared_dm: {
        Args: {
          p_user_id: string;
          p_chapter_id: string;
          p_target: string;
          p_target_chapter: string;
          p_daily_limit: number;
          p_min_hours: number;
        };
        Returns: StartSharedDmRead;
      };
      /**
       * `20261230091859`. Makes a group of these people, `p_people[i]` speaking for
       * `p_chapters[i]`, or says why not. Answers the one the caller already made
       * of them until another chapter has written in it.
       */
      start_shared_group: {
        Args: {
          p_user_id: string;
          p_chapter_id: string;
          p_people: string[];
          p_chapters: string[];
          p_name: string;
          p_most: number;
          p_daily_limit: number;
          p_min_hours: number;
        };
        Returns: StartSharedGroupRead;
      };
      /** `20261222211308` (#8758). Every study session that counts, newest first, as one value. */
      study_hours_entries: {
        Args: {
          p_chapter_id: string;
          p_from: string | null;
          p_to: string | null;
          p_user_ids: string[] | null;
          p_timer_cap: number;
          p_time_zone: string;
        };
        Returns: StudyHoursEntry[];
      };
      /** `20261222211308` (#8758). Each member's sessions and minutes, and how many were hosted. */
      study_hours_totals: {
        Args: {
          p_chapter_id: string;
          p_from: string | null;
          p_to: string | null;
          p_timer_cap: number;
          p_time_zone: string;
        };
        Returns: StudyHoursTotals;
      };
      /** `20261223045600` (#8802). A council form's submission, in one transaction. */
      submit_council_interest_form: {
        Args: {
          p_form_id: string;
          p_verification_id: string;
          p_proof_hash: string;
          p_first_name: string;
          p_last_name: string;
          p_preferred_name: string | null;
          p_class_year: number | null;
          p_phone: string | null;
          p_chapter_ids: string[];
          p_left_ids: string[];
          p_source_label: string | null;
          p_consent_version: string;
          p_consent_boxes: string[];
          p_withdraw_token_hash: string;
          p_withdraw_ttl_seconds: number;
        };
        Returns: Json;
      };
      /** `20261125005308` (#5977). The whole interest-form submission, in one transaction. */
      submit_interest_form: {
        Args: {
          p_form_id: string;
          p_verification_id: string;
          p_proof_hash: string;
          p_first_name: string;
          p_last_name: string;
          p_preferred_name: string | null;
          p_class_year: number | null;
          p_phone: string | null;
          p_answers: Json;
          p_referrer_text: string | null;
          p_source_label: string | null;
          p_consent_version: string;
          p_consent_boxes: string[];
          p_withdraw_token_hash: string;
          p_withdraw_ttl_seconds: number;
        };
        Returns: Json;
      };
      /** `20261223174453` (#8869). Who hears about a suggestion, by chapter. */
      suggestion_audience: {
        Args: { p_id: string; p_upvoters: boolean; p_except_id: string };
        Returns: SuggestionAudience[];
      };
      /** `20261223174453` (#8869). Null past the day's limit. */
      suggestion_create: {
        Args: {
          p_chapter_id: string;
          p_user_id: string;
          p_title: string;
          p_details: string | null;
          p_daily_limit: number;
        };
        Returns: string | null;
      };
      /** `20261223174453` (#8869). False when it isn't this writer's. */
      suggestion_delete: {
        Args: { p_id: string; p_author_id: string };
        Returns: boolean;
      };
      /** `20261223174453` (#8869). One page of the board as this viewer may see it. */
      suggestion_list: {
        Args: {
          p_chapter_id: string;
          p_user_id: string;
          p_team: boolean;
          p_view: string;
          p_query: string | null;
          p_limit: number;
          p_offset: number;
        };
        Returns: SuggestionListResult;
      };
      /** `20261223174453` (#8869). What already asks for the same thing. */
      suggestion_matches: {
        Args: {
          p_chapter_id: string;
          p_user_id: string;
          p_team: boolean;
          p_text: string;
          p_limit: number;
        };
        Returns: SuggestionCard[];
      };
      /** `20261223174453` (#8869). False when either is gone or already merged. */
      suggestion_merge: {
        Args: { p_id: string; p_into_id: string };
        Returns: boolean;
      };
      /** `20261223174453` (#8869). One suggestion and its comments as this viewer may see them. */
      suggestion_read: {
        Args: {
          p_chapter_id: string;
          p_user_id: string;
          p_team: boolean;
          p_id: string;
        };
        Returns: SuggestionReadResult;
      };
      /**
       * `20270101233330` (#9507). Starts a member's claim on a bounty under a
       * lock on it, so its seats and per-member limit hold. Raises
       * `rush_bounty.<reason>` when it can't. Service role only.
       */
      take_rush_bounty: {
        Args: {
          p_bounty_id: string;
          p_chapter_id: string;
          p_member_id: string;
          p_status: string;
          p_proof_note: string | null;
          p_candidate_id: string | null;
        };
        Returns: RushBountyClaim[];
      };
      /**
       * `20261208005050` (#5746). Everything a task read attaches to its
       * rows (subtasks, photos, series, groups and copies, claimed-from open
       * tasks, requests for more time, follower names), in one round trip;
       * service role only.
       */
      task_read_details: {
        Args: {
          p_chapter_id: string;
          p_task_ids: string[];
        };
        Returns: TaskReadDetails;
      };
      /**
       * `20260604120000` — `returns setof members`. Returns both updated rows
       * on success, or zero rows when the caller no longer holds President.
       */
      transfer_presidency: {
        Args: {
          p_chapter_id: string;
          p_current_member_id: string;
          p_target_member_id: string;
          p_president_role_id: string;
        };
        Returns: Member[];
      };
      /**
       * `20261229211933` (#9340). Ends every block one person made on another, those
       * inside chapters too. Not the suggestions board's.
       */
      unblock_person: {
        Args: { p_blocker: string; p_blocked: string };
        Returns: undefined;
      };
      /**
       * `20261130021214` (#6288) — removes a roll-call tick's row and offsets
       * its points; whether a row was removed.
       */
      undo_roll_call_check_in: {
        Args: {
          p_event_id: string;
          p_user_id: string;
          p_chapter_id: string;
          p_event_name: string;
        };
        Returns: boolean;
      };
      /**
       * `20260929230000` (#2878). Removes the member's link in the chapter and
       * returns how many imported rows went back to their Discord name, or
       * null when there was no link.
       */
      unlink_discord_author: {
        Args: { p_chapter_id: string; p_user_id: string };
        Returns: number | null;
      };
      /** `20261124223705` (#5974) — `returns jsonb` `{ ok, reason, pnm_id, created }`. */
      upsert_verified_pnm: {
        Args: {
          p_school_id: string;
          p_email: string;
          p_first_name: string;
          p_last_name: string;
          p_preferred_name: string | null;
          p_class_year: number | null;
          p_phone: string | null;
          p_phone_shared: boolean | null;
          p_created_via: string;
          p_user_id: string | null;
        };
        Returns: Json;
      };
      /**
       * `20261129223009` (#6263), last changed in `20261226003208`. An
       * album's photos as a member sees them (every album's with `p_album_id`
       * null): uploads, and pulled photos whose message stands in a channel
       * open to the whole chapter or in `p_readable_channel_ids`; none by an
       * author in `p_hidden_user_ids`, and none of an album the reader doesn't
       * see. Service role only.
       */
      visible_photo_album_photos: {
        Args: {
          p_chapter_id: string;
          p_album_id: string | null;
          p_hidden_user_ids: string[];
          p_readable_channel_ids: string[];
        };
        Returns: VisibleAlbumPhoto[];
      };
      /** `20261116135639` (#5133) — refunds every stake; a paid market's payouts are reversed first. */
      void_prediction_market: {
        Args: {
          p_chapter_id: string;
          p_market_id: string;
          p_by: string | null;
          p_before_payout_only?: boolean;
        };
        Returns: PredictionMarket;
      };
      /**
       * `20261113040003` (#3735) — delete a PENDING or APPROVED excuse, and an
       * approved one's EXCUSED attendance row. Empty when there was none.
       */
      withdraw_event_excuse: {
        Args: { p_event_id: string; p_user_id: string; p_chapter_id: string };
        Returns: EventExcuse[];
      };
      /** `20261125005308` (#5977). Withdraws from one chapter, or deletes everywhere. */
      withdraw_interest_form: {
        Args: { p_token_hash: string; p_scope: string };
        Returns: Json;
      };
      /**
       * `20261112165050` (#720) — one batch of a source's passages, written
       * only while the source is at `p_revision`. Each chunk's `embedding` is
       * the vector as text (`[0.1,0.2]`).
       */
      write_corpus_chunks: {
        Args: {
          p_source_id: string;
          p_revision: number;
          p_first: boolean;
          p_embedding_model: string;
          p_chunks: Json;
        };
        Returns: boolean;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}

export type FrappSupabaseClient = SupabaseClient<Database>;

export type TablesInsert<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Insert'];

export type TablesUpdate<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Update'];
