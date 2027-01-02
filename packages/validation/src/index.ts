export * from "./act";
export * from "./activity-cards";
export * from "./agenda-suggestions";
export * from "./ai-apps";
export * from "./ai-copy";
// Report this (#4315): the reasons, the request, and the words about what a
// report keeps.
export * from "./ai-report";
// Suggested tasks (#4313): the words web and mobile share.
export * from "./ai-suggestion-copy";
export * from "./alumni-permission";
// ── Analytics payload hygiene (issue #464) ───────────────────────────────────
export {
  ANALYTICS_APPS,
  type AnalyticsApp,
  type AnalyticsEvent,
  type AnalyticsProperties,
  assertContentFreeProperties,
  CLIENT_ANALYTICS_APPS,
  type ClientAnalyticsApp,
  ContentFreePropertyError,
  FORBIDDEN_ANALYTICS_PROPERTY_KEYS,
  RESERVED_ANALYTICS_PROPERTY_KEYS_TEXT,
} from "./analytics";
// Client-side analytics opt-out. One of the shared client gates,
// alongside `can` and `isModuleEnabled`.
export * from "./analytics-opt-out";
export * from "./api-error-codes";
// Which dashboard links open the phone app (#4002, #6050).
export * from "./app-link-paths";
// Frapp Intelligence (#450): the request, the versioned stream format, and its copy.
export * from "./ask";
// People and channels named in an Ask answer (#4904).
export * from "./ask-cards";
export * from "./ask-effort";
export * from "./ask-entities";
// Thumbs on an Ask answer and the taps under it (#4902).
export * from "./ask-feedback";
// What Ask opens on: the day, a greeting, the first-open starter (#4904).
export * from "./ask-greeting";
// Ask History (#7363): kept chats, their shapes and their words.
export * from "./ask-history";
// Links in an answer: which addresses stand, and what each reads as (#8555).
export * from "./ask-links";
// A Frapp Intelligence answer posted to a channel (#4713).
export * from "./ask-post";
export * from "./ask-source-chip";
// Which Ask sources open, the same on web and the phone (#6455).
export * from "./ask-source-open";
// Ask's working state as a list of steps (#5427).
export * from "./ask-steps";
export * from "./away-summary";
export * from "./backwork";
// ── Backwork course names and nicknames (#3848) ──
export * from "./backwork-courses";
export * from "./beta-off-modules";
// Conversations people from more than one chapter are in (#3740).
export * from "./between-chapters";
// A member's birthday (#4959): its rules, its words, and where it falls.
export * from "./birthday";
export * from "./channel-access-lists";
// A channel's settings on both apps (#6031).
export * from "./channel-settings-copy";
export * from "./channels-home-words";
export * from "./chapter-billing";
export * from "./chapter-branding";
export * from "./chapter-config";
export * from "./chapter-goals";
export * from "./chapter-groups";
// Logs (Paul, 2026-11-21): the chapter's record of officer changes.
export * from "./chapter-logs";
// ── Chapter mark (logo → short name → Greek letters → initials) ─────────────
export * from "./chapter-mark";
export * from "./chapter-settings-copy";
export * from "./chapter-tab";
// An archived group DM (#348): read-only for its last member.
export * from "./chat-archive";
// The audit log (#3909): what may change on a line already in it.
export * from "./chat-audit-log";
export * from "./chat-backgrounds";
// Catch me up (#3946): a channel's new messages or a thread, summarized.
export * from "./chat-hints";
export * from "./chat-message";
export * from "./chat-message-flags";
export * from "./chat-mute";
export * from "./chat-notification-defaults";
export * from "./chat-sidebar";
export * from "./chat-timeout";
export * from "./chat-view-words";
// The check-in QR as a link the phone camera opens. See ./check-in-link.
export * from "./check-in-link";
export * from "./check-in-window";
// The request headers the SDK sets and the API reads (time zone, client version).
export * from "./client-headers";
// What already tracks each Coming up date: its event and its tasks (#5672).
export * from "./coming-up-tracking";
// The words the new Frapp's shared components show on both apps (#6445, #6446).
export * from "./component-words";
// Connection state machine (`spec/ui/resilience/connection-state.md`). Shared so web and
// mobile cannot disagree about ONLINE / DEGRADED / OFFLINE. Each app owns
// the effects that feed it; this package owns the rule.
export * from "./connection-state";
export * from "./contact-email";
// Who an event made from a conversation is for (#9181).
export * from "./conversation-attendance";
// Councils (#5933): profiles, role packs and recruitment models.
export * from "./council";
// Affiliations and PNM records (#5974): link states, offers, codes, copy.
export * from "./council-chapters";
export * from "./council-events";
export * from "./council-officers";
export * from "./council-review";
export * from "./council-school";
export * from "./council-start";
// A member's own custom-field values (#581): the rule the API and both forms check.
export * from "./custom-field-key";
export * from "./custom-field-values";
// The " / " a Drive-synced folder's path is joined with (#5337).
export * from "./document-actions";
export * from "./document-file-kind";
export * from "./document-folders";
export * from "./document-links";
// The `@` and `+` picks a chat draft keeps with its words (#6844).
export * from "./draft-picks";
// The Google Drive file a link names (#5434).
export * from "./drive-file-link";
// Typo distance shared by web search and the minutes owner check (#5490).
export * from "./edit-distance";
// The new look as an email carries it (Cutover 4.8, #6566).
export * from "./email-look";
export * from "./email-reach";
// What each empty place shows (#9088): its picture, line and button.
export * from "./empty-places";
export * from "./error-copy";
// An event's agenda and attachments (#4934): their limits and shapes, which
// the API enforces and both editors read.
export * from "./event-agenda";
// Event attendance by role: who an event is for, read the same way by the
// API's read gate, check-in, auto-absent and pushes, and by both editors.
export * from "./event-attendance";
// Editing or deleting an existing event: what a save sends, and whether to
// ask "this event or all upcoming" first. Web and the phone share it (#3667).
export * from "./event-edit";
// Absence excuses for required events: the late window and reason limit the
// API enforces and the apps read (#3735).
export * from "./event-excuse";
// The event form's rows: order, words and values both apps draw (#5561).
export * from "./event-form-rows";
// What is on right now, and the Now card's words (#5777).
export * from "./event-now";
export * from "./event-page";
// All-day, multi-day and time-TBD events, tentative, and on the calendar only
// (#6098): the shapes and the rules both apps and the API read.
export * from "./event-timing";
// The eight colour keys an event type takes in the new look (#6449).
export * from "./event-type-colors";
// The hues an event type may wear, and each type's derived hue (#5311).
export * from "./event-type-hues";
// The chapter's Everyone role, the floor every member holds, and the three
// base roles an officer gives (Paul, 2026-11-21).
export {
  ACTIVE_ROLE_NAME,
  ACTIVE_ROLE_SYSTEM_KEY,
  BASE_ROLE_SYSTEM_KEYS,
  baseRoleIds,
  EVERYONE_KEEPS_PERMISSION,
  EVERYONE_KEPT_PERMISSIONS,
  EVERYONE_MEMBER_LIST_HEADING,
  EVERYONE_MENTION_NAME,
  EVERYONE_ROLE_NAME,
  EVERYONE_ROLE_SYSTEM_KEY,
  everyoneKeepsPermission,
  HERE_MENTION_NAME,
  type HereMentionSource,
  isActiveRole,
  isBaseRole,
  isEveryoneRole,
  mentionRoleHint,
  needsBaseRole,
  NEW_MEMBER_ROLE_SYSTEM_KEY,
  NO_BASE_ROLE_LABEL,
  reservedMentionName,
  reservedRoleName,
  reservedRoleNameReason,
  rolesAfterSave,
  withHereMention,
} from "./everyone-role";
// ── Field limits ─────────────────────────────────────────────────────────────
// The bounds a client or a schema here reads. The API-only ones are in
// `apps/api/src/domain/constants/field-limits.ts` (#3268).
export * from "./field-limits";
// How a Find a time card ends (#9181), for the card and the server alike.
export * from "./find-time-result";
export * from "./frapp-link";
// The fraternal order: one comparator for the Directory, the house and the
// invite card (#6529, #6560). See ./fraternal-order.
export * from "./fraternal-order";
export * from "./guarded-int";

// The rule for a hover word: name the thing in two to four words (Paul, 2026-12-14).
export * from "./hover-words";
// A chapter's public interest form (#5977): limits, the approved consent
// text, refusal codes and the page's words.
export * from "./interest-form";
export * from "./invite-emails";
// The invite card funnel (#5663): steps, closed property sets, shapes.
export * from "./invite-funnel";
// Invite paste/URL extraction and https minting, shared so web `/join`,
// the phone's, the API email helper, and the landing `/join` redirect cannot
// drift on what a copied join link is or whether a public http: origin is
// allowed. See ./invite-token.
export * from "./invite-token";
// The join flow's words, web and the phone (Cutover 4.2, #6560).
export * from "./join-request";
export * from "./join-words";
// Which chapter to open, web and the phone (Cutover 4.4, #6562).
export * from "./last-year";
export * from "./legal";
// The words and date labels the minutes screens share on web and mobile.
export * from "./meeting-copy";
// Minutes drafted from notes (#4312): the model's output schema, the draft's
// states and the words each failure shows.
export * from "./meeting-draft";
export * from "./meeting-recording";
// Which meeting new minutes start on: web's New minutes and the phone's + (#5287).
export * from "./meeting-start";
// Upload a transcript: a caption or text file read as notes (#8045).
export * from "./meeting-transcript-file";
// ── Meeting minutes (#4312) ──────────────────────────────────────────────────
export * from "./meetings";
// Copying a member's email or phone from their profile, web and phone.
export * from "./member-contact-copy";
// Both apps' Member fields rules: picker order, a new field's checks and body (#6029).
export * from "./member-field-rules";
// How a member is named, on web, the phone and the API's name slots (#2765).
export * from "./member-label";
// Member nudges (#4781): the one card on Activity the AI writes for a member.
// ── `@`-mention resolution (C1 of #937) ──────────────────────────────────────
// Shared because the API's authoritative pass and any client-side preview must
// not disagree about who `@jane` is — but only the API's result is persisted,
// since mentions override a per-channel mute in the push rules and a
// client-supplied list would be forgeable.
export * from "./mentions";
export * from "./menu-order";
export * from "./message-link";
export * from "./message-text";
// Web addresses in written text (#2775).
export * from "./message-urls";
export * from "./mid-sentence";
// Posted minutes sent to a channel as a card (#7285).
export * from "./minutes-card";
// A draft's action items in the new app: who each is for (#7289).
export * from "./minutes-draft-tasks";
// The minutes' section editor, shared by the web and the phone (#4412).
export * from "./minutes-edit";
// What Edit details on minutes sends to the meeting's event (#5562).
export * from "./minutes-event-patch";
export * from "./minutes-layout";
// A meeting with no posted minutes, and writing them in place (#7281, #7288).
export * from "./minutes-not-yet";
// What a posted meeting's page says, its parts, and the transcript's find (#7280).
export * from "./minutes-parts";
// How both apps lay minutes out to read, and the words of its ⋯ menu (#5562).
export * from "./minutes-read";
export * from "./minutes-request-copy";
// The Schedule row's line for a meeting with posted minutes (#7290).
export * from "./minutes-schedule-line";
export * from "./minutes-tell";
// Which meetings on the calendar need minutes, and the next one coming.
export * from "./minutes-to-write";
export * from "./module-enablement";
export * from "./module-refusal";
export * from "./module-settings-copy";
export * from "./name-lock";
export * from "./name-parts";
// The native app's identifiers, store listings and invite hand-off (#4002),
// shared so web's invite hand-off (`AppHandoff`), the API's update-screen
// default and the app-link files name one app. See ./native-app.
export * from "./native-app";
// A member's nickname in one chapter (#8231).
export * from "./nickname";
// ── Notification categories (issue #564; mobile half shipped in C4 of #937) ──
// Shared because each `key` is written verbatim into
// `notification_preferences.category` and nothing validates it — the column is
// unconstrained `text` and the DTO only length-limits the string — so a
// per-surface copy drifts into preference rows the server never reads. Both
// surfaces now draw from here: mobile's s16 grid and web's Profile card.
// `rowsToNotificationCategoryState` is shared for the same reason the catalog
// is — it is the fold from server rows onto those keys, and a second copy is
// how two surfaces come to disagree about what a member's switches say.
export * from "./notification-categories";
// The inbox's first page, which the API bootstrap, the SDK batch and
// `useNotifications` must agree on (#4962).
export * from "./notification-inbox";
// Reports and Study zones in the settings-rows shape (#6031).
export * from "./officer-tools-copy";
// The "You" screen after joining, web and phone (#5627).
export * from "./onboarding-you";
// ── Ops-setup nudges (issue #492) ────────────────────────────────────────────
// Shared for the same reason as the categories above: each `key` is written
// verbatim into `members.dismissed_ops_nudges`, the column is an unconstrained
// `text[]`, and `DismissOpsNudgeDto` validates against `MEMBER_DISMISSAL_KEYS`
// (these keys plus the setup checklist's) — so a
// per-surface copy would drift into dismissal entries that suppress nothing.
export * from "./ops-nudges";
// The officer setup checklist, web, the phone and the API (#6563).
// The People settings pages' words, web and the phone (#6029).
export * from "./people-settings-copy";
// What each system permission is called and which module it belongs to. The
// API serves it at `GET /v1/roles/permissions-catalog`; web and mobile read
// the same list from here (#4069).
export * from "./permission-registry";
// Client-side RBAC gates, shared by apps/web and apps/mobile. Moved out of
// `apps/web/lib/auth/can.ts` with #994 so the wildcard rule has one definition.
export * from "./permissions";
export * from "./personal-settings";
export * from "./phone";
export * from "./phone-reach";
// Photos' album limits (#6263).
export * from "./photo-albums";
// The minimal EXIF a member's photo keeps (orientation, capture time), read
// and written by the API's metadata stripper and the phone (#7567).
export * from "./photo-exif";
// The phone's photo viewers' shared words.
export * from "./photo-viewer";
// What each points category is called, and the officer action's one name,
// on web and phone (#5950).
export * from "./point-category";
export * from "./point-history";
// The chapter's own word for a point, which counts and labels take (#7551).
export * from "./point-words";
// Claiming a vacant presidency, on both apps' shells and Roles pages (#7517).
export * from "./presidency-claim";
export * from "./profile-copy";
export * from "./profile-correction";
export * from "./profile-draft";
export * from "./push-action-categories";
// The rank rules (who reaches which role and tier), enforced by the API and
// predicted by both apps from this one copy (#5881).
export * from "./rank-reach";
export * from "./read-methods";
export * from "./real-name";
// Mentioning a record in chat with `+`: every kind's token and picks (#6843).
export * from "./record-mention";
// Event recurrence: the repeat-rule format the DTOs validate against, the
// stepper the series generator materializes from, and the words both apps
// describe a series with. One source so the generated series and what the
// Repeat controls promise cannot describe different meetings (#4488, #3662).
export * from "./recurrence";
export * from "./regexp";
// What's new's cards: the area each change's glyph names, and the glance
// the dialog and sheet show after an update (#5571).
export * from "./release-note-areas";
export {
  accountHasSeenNewest,
  decideWhatsNew,
  formatReleaseNoteDate,
  FRESH_RELEASE_NOTE_CAPTION,
  freshReleaseNoteLines,
  isLaterReleaseNoteVersion,
  isNewerReleaseNoteVersion,
  nextReleaseNoteSnapshot,
  parseReleaseNoteSnapshot,
  parseReleaseNoteVersion,
  RELEASE_NOTE_PLACES,
  RELEASE_NOTE_TIME_ZONE,
  RELEASE_NOTE_VERSION_PATTERN,
  type ReleaseNote,
  releaseNoteDay,
  releaseNoteGroups,
  releaseNoteLineCount,
  type ReleaseNotePlace,
  type ReleaseNoteSnapshot,
  releaseNoteStoreText,
  releaseNoteText,
  releaseNoteVersion,
  type ReleaseNoteVersion,
  type WhatsNewDecision,
} from "./release-note-rules";
export { RELEASE_NOTES } from "./release-notes";
// The Repeat control's state, read and written the same way by the web
// editor and the phone's New event sheet (#4488).
export * from "./repeat-draft";
// Restart to update: a downloaded update waiting, on desktop and phone (#7103).
export * from "./restart-to-update";
// Giving a member a role: the "hold what you give" rule and its refusal
// codes, shared by the API and both apps (#5730).
export * from "./role-assignment";
export * from "./role-colors";
export * from "./role-hues";
// What a role's holders are included in (#8816): the four switches and the one
// answer every limit reads from them.
export * from "./role-inclusion";
// View as a role (#4072): its words on web and the phone.
export * from "./role-preview-copy";
export * from "./role-rank";
export * from "./role-summary";
// The chapter's vote on bids: its modes, answers, limits and quorum (#7674).
export * from "./rush-bid-vote";
export * from "./rush-bounty";
// The recruitment pipeline's stage categories, closed reasons and limits (#5924).
export * from "./rush-pipeline";
export * from "./rush-signups-card";
// School-email verification (#5929): limits, refusal codes and the step's words.
export * from "./school-verification";
// Shared by the API's search limit and the apps' own pace under it (#9399).
export * from "./search-pace";
// The names of the app's places and of what New starts, one list for web and
// the phone (#5943).
export * from "./sections";
// Roles members pick themselves (#4958): the safety rule and its words.
export * from "./self-assignable-roles";
export * from "./semester-settings";
export * from "./service-points";
export * from "./service-receipt";
// The places the new shell leads to, and who sees each (#6447).
export * from "./setup-checklist";
export * from "./shell-places";
// The sign-up hosts Activity gathers, shared by its kind label and the API's title read (#4215).
export * from "./sign-up-links";
export * from "./signed-in-card-words";
export * from "./signed-upload";
export * from "./similar-task";
// The start funnel (#8874): steps, closed property sets, why a step failed.
export * from "./space-link";
export * from "./start-funnel";
// Every word on the screens before the app, web and the phone (#8311).
export * from "./start-words";
export * from "./status-labels";
// Study hours: the timer's cap, what a mark gives, and what can be owed (#8758).
export * from "./study-hours";
// Client-side subscription write gate. Moved out of `apps/web/lib/subscription.ts`
// so it sits next to `can` and `isModuleEnabled` as the third shared client gate.
export * from "./subscription";
// The suggestions board (#8869).
export * from "./suggestions";
// Tasks for everyone: one group task, a copy each (#4295 step 3).
export * from "./task-audience";
export * from "./task-due";
// Asking for more time on a task (#6096).
export * from "./task-extension";
export * from "./task-follower";
export * from "./task-list";
// Mentioning a task in chat with `+` (#6485).
export * from "./task-mention";
// Nudging someone about a task (#8003).
export * from "./task-nudge";
// A task's proof kind, its refusal codes and sign-off rules (#4565, #4635).
export * from "./task-proof";
// Who a suggested task names, guessed from its own words (Paul, 2026-11-18).
export * from "./task-suggestion-guess";
export * from "./team-reports";
// Tenant kinds and URL slugs (#5918).
export * from "./tenant-slug";
export * from "./thumbhash";
// ── Time zones (issue #687) ──────────────────────────────────────────────────
export * from "./time-zone";
export * from "./type-menu";
export * from "./typed-code";
// ── Upload MIME / extension allowlists + size caps (25 MB; backwork 100 MB) ──
export {
  acceptAttribute,
  AVATAR_MAX_EDGE,
  contentTypeByExtension,
  DOCUMENT_UPLOAD_SURFACES,
  fileExtension,
  type InspectedUpload,
  inspectUploadFile,
  isAllowedUploadExtension,
  isAllowedUploadMime,
  isWithinUploadSizeLimit,
  keptVideoSeconds,
  MAX_BACKWORK_DRAFT_BATCH,
  MAX_BACKWORK_UPLOAD_BYTES,
  MAX_BACKWORK_UPLOAD_LABEL,
  MAX_BACKWORK_ZIP_BYTES,
  MAX_BACKWORK_ZIP_FILES,
  MAX_BACKWORK_ZIP_LABEL,
  MAX_UPLOAD_BYTES,
  MAX_UPLOAD_LABEL,
  MAX_VIDEO_UPLOAD_BYTES,
  MAX_VIDEO_UPLOAD_LABEL,
  mimeForUploadFile,
  normalizeExtension,
  PHOTO_MAX_EDGE,
  type UploadKind,
} from "./upload-allowlists";
export * from "./video-embed";
export * from "./waitlist";
export * from "./web-addresses";
export * from "./week-start";
// Point-in-polygon, for event check-in zones.
export * from "./zone-geometry";
