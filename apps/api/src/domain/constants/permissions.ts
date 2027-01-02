import {
  ALUMNI_CHANNEL_PERMISSION,
  roleColor,
  ACTIVE_ROLE_NAME,
  EVERYONE_ROLE_NAME,
  ROLE_AREAS,
  RUSH_MEMBER_PERMISSIONS,
  type PermissionDefinition,
} from '@repo/validation';

export const WILDCARD = '*';

/**
 * The permission strings the API's guards enforce. What each one is called,
 * what it opens and which module it belongs to live in `PERMISSION_REGISTRY`
 * (`@repo/validation`), which web and mobile read too; `permissions.spec.ts`
 * fails when an entry is in one list and not the other.
 */
export const SystemPermissions = {
  WILDCARD: '*',

  EVENTS_CREATE: 'events:create',
  EVENTS_UPDATE: 'events:update',
  EVENTS_DELETE: 'events:delete',
  // See who came to any event its holder can see, read only: no marks, no
  // excuse reasons (#6068). `AttendanceService.getAttendanceFor`.
  EVENTS_VIEW_ATTENDANCE: 'events:view_attendance',

  MEMBERS_INVITE: 'members:invite',
  MEMBERS_REMOVE: 'members:remove',
  MEMBERS_VIEW: 'members:view',
  // Chat timeouts (#6006): stop a member ranked below you from posting or
  // reacting in the chapter's channels for a while. `ChatTimeoutService`
  // applies the rank rule; `ChannelAccessService` enforces it.
  MEMBERS_TIMEOUT: 'members:timeout',
  // Chat mutes (#6334): stop a member ranked below you from posting, replying
  // or reacting in one channel until you unmute them. `ChatMuteService`
  // applies the rank rule; `ChannelAccessService` enforces it.
  MEMBERS_MUTE: 'members:mute',
  // Fraternal order (#6529): drag members into their place in the order and
  // edit the pledge classes (`PledgeClassController`). Migration
  // `20261210234930_fraternal_order.sql` gave it to every tier and role
  // holding `roles:manage`.
  MEMBERS_ORDER: 'members:order',

  POINTS_ADJUST: 'points:adjust',
  POINTS_VIEW_ALL: 'points:view_all',

  ROLES_MANAGE: 'roles:manage',
  // With `roles:manage`, reach your own rank as well as below it when giving
  // and taking roles (Paul, 2026-11-20, #5725): `assignsAtRank` in @repo/validation.
  ROLES_ASSIGN_OWN_LEVEL: 'roles:assign_own_level',

  CHANNELS_CREATE: 'channels:create',
  CHANNELS_MANAGE: 'channels:manage',

  // Photos (#6263): rename, change the cover of, remove photos from and
  // delete anyone's album. Its creator may without it (`PhotoAlbumService`).
  ALBUMS_MANAGE: 'albums:manage',

  // Gated the read-only post check until #3722; a channel's who can post
  // decides that now, and a chapter's existing posters were carried into
  // those lists. Still in the catalog until the registry drops it (#4286).
  ANNOUNCEMENTS_POST: 'announcements:post',

  BILLING_VIEW: 'billing:view',
  BILLING_MANAGE: 'billing:manage',

  BACKWORK_UPLOAD: 'backwork:upload',
  BACKWORK_ADMIN: 'backwork:admin',

  // The stored string is from when this managed study zones (#8758). Roles
  // hold it, so it keeps its name.
  STUDY_HOURS_MANAGE: 'geofences:manage',

  POLLS_CREATE: 'polls:create',
  POLLS_VIEW_ALL: 'polls:view_all',

  // Predictions (#5133, `spec/behavior/predictions.md` § Module and
  // permissions): any member asks; the exec board confirms, re-settles and
  // voids. Migration `20261116135639_predictions.sql` gives existing
  // chapters the same.
  PREDICTIONS_CREATE: 'predictions:create',
  PREDICTIONS_MANAGE: 'predictions:manage',

  TASKS_MANAGE: 'tasks:manage',

  // Meeting minutes (#4312, `spec/behavior/meetings.md` § Permissions).
  // Whoever started a meeting's minutes may edit and post them without
  // `meetings:edit`; the service checks that.
  MEETINGS_RECORD: 'meetings:record',
  MEETINGS_EDIT: 'meetings:edit',
  MEETINGS_DELETE: 'meetings:delete',

  // Recruitment (#4070; the pipeline, #5924). `RUSH_VOTE` rates a prospect;
  // `RUSH_VIEW_RESULTS` gates no route: it decides whether the pipeline read
  // carries the rating average. `RUSH_READ_NOTES` reads notes, kept apart from
  // `RUSH_NOTES` (write and tag) because #4070's backfill gave `rush:notes`
  // to every member (`spec/behavior/rush.md` § Notes).
  RUSH_VIEW: 'rush:view',
  RUSH_ADD: 'rush:add',
  RUSH_NOTES: 'rush:notes',
  RUSH_READ_NOTES: 'rush:read_notes',
  RUSH_VOTE: 'rush:vote',
  RUSH_VIEW_RESULTS: 'rush:view_results',
  RUSH_RUN_VOTE: 'rush:run_vote',
  RUSH_BID: 'rush:bid',
  RUSH_MANAGE: 'rush:manage',
  // Post bounties, check proof and pay rush points (#9507). Held through `*`
  // until a chapter grants it, as `RUSH_RUN_VOTE` is.
  RUSH_BOUNTIES: 'rush:bounties',

  CHAPTER_DOCS_UPLOAD: 'chapter_docs:upload',
  CHAPTER_DOCS_MANAGE: 'chapter_docs:manage',

  SERVICE_LOG: 'service:log',
  SERVICE_APPROVE: 'service:approve',

  SEMESTER_ROLLOVER: 'semester:rollover',

  // AI. `AI_USE` is in every starting tier (#4308), so a chapter
  // created today lets every active member use the AI features the president
  // turns on, once that member says yes on the AI sheet; Alumni, outside the
  // tiers, do not hold it. `AI_ACT` is held by no seeded role. `AI_USE` gates
  // Ask, channel summaries and Report this; `AI_ACT` gates nothing until the acting agent
  // (#718). Left out of the permissions catalog while
  // the server switch is off (`RbacService.getPermissionsCatalog`).
  AI_USE: 'ai:use',
  AI_ACT: 'ai:act',
  // Connecting a member's own AI app (#9371; `ai.md` § Connected AI apps). Not
  // Frapp's AI, so its switch is there whether this server has AI or not.
  AI_CONNECT: 'ai:connect',

  REPORTS_EXPORT: 'reports:export',

  CHAPTER_CONFIG_VIEW: 'chapter-config:view',
  CHAPTER_CONFIG_MANAGE: 'chapter-config:manage',

  // Held by the Alumni role. Marked a ROLE_GATED channel alumni could post in
  // until #3722; chat no longer reads it (a channel's lists decide, #4286).
  // `ALUMNI_CHANNEL_PERMISSION` in `@repo/validation` owns the value.
  ALUMNI_POST: ALUMNI_CHANNEL_PERMISSION,

  // Council keys (#5933, `school-layer.md` § 5.1). Held only by a council's
  // roles: a chapter's role writes refuse them (`roles.permission.reserved`,
  // `assertNoReservedPermissions`), and a route requiring one serves the
  // council kind alone (`council-route-kinds.spec.ts`). Seeded by the council
  // role packs in `@repo/validation`.
  COUNCIL_CHAPTERS_MANAGE: 'council:chapters_manage',
  COUNCIL_ANNOUNCE: 'council:announce',
  COUNCIL_CALENDAR_MANAGE: 'council:calendar_manage',
  COUNCIL_CAMPUS_POST: 'council:campus_post',
  COUNCIL_CAMPUS_MODERATE: 'council:campus_moderate',
  COUNCIL_RECRUITMENT_VIEW: 'council:recruitment_view',
  COUNCIL_RECRUITMENT_MANAGE: 'council:recruitment_manage',
  COUNCIL_RECRUITMENT_REPORTS: 'council:recruitment_reports',
  COUNCIL_COUNSELORS_MANAGE: 'council:counselors_manage',
  COUNCIL_PNM_GROUP_VIEW: 'council:pnm_group_view',
} as const;

/** One row of `GET /v1/roles/permissions-catalog`. */
export interface PermissionCatalogEntry extends PermissionDefinition {
  /** The `SystemPermissions` constant's name, e.g. `EVENTS_CREATE`. */
  key: string;
  module_label: string;
}

/**
 * Stable, rename-proof identity for the seeded system roles.
 *
 * `roles.name` is a display label chapters may rename at will, so it cannot
 * carry authorization or lifecycle meaning: renaming "Alumni" once silently
 * disabled every Alumni restriction chapter-wide, and reattaching the freed
 * name to another role moved those restrictions onto its holders. Every lookup
 * that asks "is this *the* Alumni/President/Member role?" resolves on
 * `roles.system_key` instead, which is set at seed time and is not writable
 * through the API (`RbacService.create` forces it null; `update` strips it).
 *
 * Custom roles carry `system_key: null`.
 */
export const SystemRoleKeys = {
  PRESIDENT: 'PRESIDENT',
  TREASURER: 'TREASURER',
  VICE_PRESIDENT: 'VICE_PRESIDENT',
  SECRETARY: 'SECRETARY',
  /**
   * The Actives base role (Paul, 2026-11-21). The seeded Member role, then
   * from #4191 to 2026-11-21 the hidden Everyone role; the key stayed, so
   * every stored reference to the row now means the actives.
   */
  MEMBER: 'MEMBER',
  /** The Everyone role every member holds, the floor (2026-11-21). */
  EVERYONE: 'EVERYONE',
  NEW_MEMBER: 'NEW_MEMBER',
  ALUMNI: 'ALUMNI',
} as const;

/**
 * Seeded *display name* of the Alumni system role.
 *
 * Holding it lists someone as an alum. What its holders are left out of is
 * the role's own switches (#8816), as on any role: `spec/behavior/alumni.md`.
 *
 * This is the name the role is *created* with only. Do not resolve the Alumni
 * role by it — use {@link SystemRoleKeys.ALUMNI} against `roles.system_key`,
 * which survives a rename.
 */
export const ALUMNI_ROLE_NAME = 'Alumni';

/**
 * What the top two starting tiers give their roles in a new chapter (#4068
 * decision 9). `announcements:post` decides nothing since #3722 and the
 * Discord import's removal (#8715); it stays only because saved roles hold it.
 */
const OFFICER_DEFAULT_PERMISSIONS = [
  SystemPermissions.SERVICE_APPROVE,
  SystemPermissions.ANNOUNCEMENTS_POST,
  SystemPermissions.TASKS_MANAGE,
  SystemPermissions.CHANNELS_CREATE,
  SystemPermissions.CHANNELS_MANAGE,
  // Chat timeouts (#6006): the officers who can already delete anyone's
  // message. Migration `20261125014212_chat_timeouts.sql` gives it to every
  // existing tier and role that manages channels.
  SystemPermissions.MEMBERS_TIMEOUT,
  // Chat mutes (#6334): the same officers. Migration
  // `20261130215135_chat_mutes.sql` gives it to every existing tier
  // and role that can time out.
  SystemPermissions.MEMBERS_MUTE,
  // Photos (#6263): the officers who moderate channels also keep the
  // chapter's albums. Migration `20261129223009_photo_albums.sql` gives it
  // to every existing tier and role that manages channels.
  SystemPermissions.ALBUMS_MANAGE,
  // Reading recruitment notes (#5924). New chapters only: an existing
  // chapter opts in from its Recruitment settings page (#4068 decision 9).
  SystemPermissions.RUSH_READ_NOTES,
  // Who came to an event, read only (#6068; Paul, 2026-11-24: "Yes, for any
  // chapter event"). Migration `20261203212747_event_attendance_view.sql` gives it to every
  // existing tier and role that holds `events:update` or `tasks:manage`.
  SystemPermissions.EVENTS_VIEW_ATTENDANCE,
] as const;

/**
 * What every member of a new chapter can do, whatever their tier (#3709,
 * Paul 2026-11-07: start from social trust and let chapters tighten it).
 * Each of the top three starting tiers carries it, so an officer invited
 * straight into their own role can do what the members they lead can: before
 * this, a Vice President could not create an event or upload backwork. New
 * members get less ({@link STARTING_ROLE_TIERS}).
 *
 * `events:create` makes an event, not a requirement: making anyone required
 * and attaching points take `events:update` (`EventService.create`).
 */
const MEMBER_DEFAULT_PERMISSIONS = [
  SystemPermissions.MEMBERS_VIEW,
  SystemPermissions.EVENTS_CREATE,
  SystemPermissions.BACKWORK_UPLOAD,
  SystemPermissions.SERVICE_LOG,
  SystemPermissions.POLLS_CREATE,
  SystemPermissions.PREDICTIONS_CREATE,
  // What any member could do in recruitment before it had permissions
  // (#4070); a chapter tightens it from here.
  ...RUSH_MEMBER_PERMISSIONS,
] as const;

/**
 * The tiers a new chapter starts with, highest first (#4068 decision 10), and
 * what each gives its roles. **Seed data only.** From the moment a chapter
 * exists its tiers are its own rows in `role_tiers`: it can rename, reorder,
 * add and delete them, so nothing may look a tier up by these names or assume
 * there are four. Alumni, and advisors when a chapter adds them, sit outside
 * the tiers.
 *
 * The top two carry the officer defaults Paul decided on 2026-11-10 (#4068
 * decision 9): both approve service hours, post announcements, and manage
 * tasks, channels and groups (#4076); the top one also manages roles and chapter settings.
 * `roles:manage` on a tier is safe because of the rank rules (#4071): nobody
 * edits a role or tier ranked at or above their own, so the Vice President
 * cannot edit the President's role or the Exec board itself.
 *
 * Between the chairs and the members sits Moderators (#6334), the Moderator
 * role's tier: the member defaults plus `members:timeout` and
 * `members:mute`, so a moderator outranks the members they moderate and
 * lends nothing else. Migration `20261130215135_chat_mutes.sql`
 * inserted it into existing chapters above their Actives role's tier.
 *
 * Every tier but New members also carries {@link MEMBER_DEFAULT_PERMISSIONS},
 * what every member can do (#3709); New members get `members:view` and
 * `backwork:upload` only. The top one also edits and deletes any event,
 * which is what makes an event required or worth points (#3709), so the
 * Vice President and Secretary can and a member can't.
 *
 * Chapters that existed before tiers were placed into the same four names by
 * migration `20261111140000_role_tiers.sql`. Changing this list changes new
 * chapters and nothing else; migration
 * `20261112152000_member_social_trust_defaults.sql` carried #3709's two
 * member keys to existing chapters.
 */
export const STARTING_ROLE_TIERS = [
  {
    name: 'Exec board',
    permissions: [
      ...MEMBER_DEFAULT_PERMISSIONS,
      // Edit and delete any event: what makes an event required or worth
      // points (#3709), so required attendance stays with the officers.
      SystemPermissions.EVENTS_UPDATE,
      SystemPermissions.EVENTS_DELETE,
      SystemPermissions.POLLS_VIEW_ALL,
      ...OFFICER_DEFAULT_PERMISSIONS,
      SystemPermissions.ROLES_MANAGE,
      // Fraternal order (#6529): whoever managed roles edited the classes.
      SystemPermissions.MEMBERS_ORDER,
      SystemPermissions.CHAPTER_CONFIG_VIEW,
      SystemPermissions.CHAPTER_CONFIG_MANAGE,
      SystemPermissions.PREDICTIONS_MANAGE,
      SystemPermissions.AI_USE,
      // Migration `20261229164836_ai_connect_exec_board.sql` gave existing chapters the same.
      SystemPermissions.AI_CONNECT,
      // The exec board writes minutes (`meetings.md` § Permissions); migration
      // `20261112165010_meetings.sql` gives existing chapters' top tier the same.
      SystemPermissions.MEETINGS_RECORD,
    ],
  },
  {
    name: 'Officers and chairs',
    permissions: [
      ...MEMBER_DEFAULT_PERMISSIONS,
      ...OFFICER_DEFAULT_PERMISSIONS,
      SystemPermissions.AI_USE,
    ],
  },
  {
    // Moderators (#6334; Winston's pick, option D, 2026-11-30): a tier of its
    // own for the Moderator role, between the chairs and the members. Rank is
    // by tier position (`role-rank.ts`), so a moderator outranks the actives
    // and new members they keep chat in order for, and not the chairs. No
    // channel, document or task list starts out naming it, so it lends no
    // access: a member holds `tier:<id>` for every role they hold in a tier,
    // which is why the role isn't in the chairs' tier.
    name: 'Moderators',
    permissions: [
      ...MEMBER_DEFAULT_PERMISSIONS,
      SystemPermissions.AI_USE,
      SystemPermissions.MEMBERS_TIMEOUT,
      SystemPermissions.MEMBERS_MUTE,
    ],
  },
  {
    name: 'Members',
    permissions: [...MEMBER_DEFAULT_PERMISSIONS, SystemPermissions.AI_USE],
  },
  {
    name: 'New members',
    permissions: [
      SystemPermissions.MEMBERS_VIEW,
      SystemPermissions.BACKWORK_UPLOAD,
      SystemPermissions.AI_USE,
    ],
  },
] as const satisfies readonly {
  name: string;
  permissions: readonly string[];
}[];

/** The Moderator role's seeded name (#6334). Display only: a chapter renames it. */
const MODERATOR_ROLE_NAME = 'Moderator';

/**
 * The seeded roles as authored: each role's starting tier (an index into
 * {@link STARTING_ROLE_TIERS}, or `null` for outside the tiers) and what it
 * holds beyond that tier, which is seeded as "on" overrides.
 * {@link DEFAULT_SYSTEM_ROLES} adds the resulting `permissions` list.
 */
const SEEDED_ROLES = [
  {
    name: 'President',
    system_key: SystemRoleKeys.PRESIDENT,
    starting_tier: 0,
    extra_permissions: [SystemPermissions.WILDCARD],
    is_system: true,
    display_order: 1,
    color: roleColor('orange'),
  },
  {
    name: 'Treasurer',
    system_key: SystemRoleKeys.TREASURER,
    starting_tier: 0,
    extra_permissions: [
      SystemPermissions.BILLING_VIEW,
      SystemPermissions.BILLING_MANAGE,
      SystemPermissions.POINTS_ADJUST,
      SystemPermissions.POINTS_VIEW_ALL,
      SystemPermissions.REPORTS_EXPORT,
      SystemPermissions.EVENTS_CREATE,
      SystemPermissions.EVENTS_UPDATE,
    ],
    is_system: true,
    display_order: 2,
    color: roleColor('green'),
  },
  {
    name: 'Vice President',
    system_key: SystemRoleKeys.VICE_PRESIDENT,
    starting_tier: 0,
    extra_permissions: [],
    is_system: true,
    display_order: 3,
    color: roleColor('periwinkle'),
  },
  {
    name: 'Secretary',
    system_key: SystemRoleKeys.SECRETARY,
    starting_tier: 0,
    extra_permissions: [],
    is_system: true,
    display_order: 4,
    color: roleColor('rose'),
  },
  {
    // The Actives base role (Paul, 2026-11-21): a chapter's full members.
    // It keeps the `MEMBER` key, so every lookup of "the Member role" (the
    // semester rollover's promotion, presidency's floor, the tier reorder's
    // floor) finds it, and its starting tier, so actives rank where members
    // did. A chapter renames it ("Brothers"). Any member may ping it, and
    // the Members tier follows its switch, which a chapter turns off from
    // the role page (Paul, 2026-12-06: as on Discord; #7107).
    name: ACTIVE_ROLE_NAME,
    system_key: SystemRoleKeys.MEMBER,
    starting_tier: 3,
    extra_permissions: [],
    is_system: true,
    display_order: 5,
    color: null,
  },
  {
    name: 'New Member',
    system_key: SystemRoleKeys.NEW_MEMBER,
    starting_tier: 4,
    extra_permissions: [],
    is_system: true,
    display_order: 6,
    color: null,
  },
  {
    // Display name only: who is an alum is read from `system_key`, so a
    // chapter renaming this role changes nothing.
    name: ALUMNI_ROLE_NAME,
    system_key: SystemRoleKeys.ALUMNI,
    starting_tier: null,
    extra_permissions: [
      SystemPermissions.MEMBERS_VIEW,
      SystemPermissions.ALUMNI_POST,
    ],
    is_system: true,
    display_order: 7,
    color: roleColor('slate'),
    // Off on the role's page to start with (#8816); an officer turns any of
    // them on.
    left_out_of: ROLE_AREAS,
  },
  {
    // The Everyone role (2026-11-21): every member holds it, whatever else
    // they hold, and it gives only what anyone in the chapter may do. Outside
    // the tiers, so it ranks below all of them and no tier lends it more.
    // Any member may use `@everyone` and `@here`, as on Discord, until a
    // chapter switches it off (Paul, 2026-12-06; #7107).
    name: EVERYONE_ROLE_NAME,
    system_key: SystemRoleKeys.EVERYONE,
    starting_tier: null,
    extra_permissions: [SystemPermissions.MEMBERS_VIEW],
    is_system: true,
    display_order: 8,
    color: null,
  },
  {
    // Moderator (#6334): an assignable role a chapter gives to someone who
    // should keep chat in order, cabinet or not. Its tier (Moderators) gives
    // it what an active holds plus timing out and muting. Not a system role:
    // a chapter renames or deletes it like any other.
    name: MODERATOR_ROLE_NAME,
    system_key: null,
    starting_tier: 2,
    extra_permissions: [],
    is_system: false,
    display_order: 9,
    color: roleColor('violet'),
  },
] as const satisfies readonly {
  starting_tier: number | null;
  extra_permissions: readonly string[];
  [key: string]: unknown;
}[];

/**
 * Seeded on chapter creation, each into its starting tier
 * ({@link STARTING_ROLE_TIERS}). `permissions` is what the role ends up
 * holding: its tier's list plus its own `extra_permissions`, the same rule the
 * database applies on every later save (`role_effective_permissions`).
 *
 * Colors come from the role palette in `@repo/validation` (#3485): the five
 * officer and Alumni roles get one (and the Moderator, violet, #6334), while
 * Actives, New Member and Everyone stay uncolored
 * so most of a chapter's chat reads in the plain foreground and the officers
 * stand out. Migration `20261105200000_role_color_palette_defaults.sql` moves
 * existing chapters' untouched seeds onto the same values.
 */
export const DEFAULT_SYSTEM_ROLES = SEEDED_ROLES.map((role) => ({
  ...role,
  permissions: [
    ...new Set<string>([
      ...(role.starting_tier === null
        ? []
        : STARTING_ROLE_TIERS[role.starting_tier].permissions),
      ...role.extra_permissions,
    ]),
  ],
}));

/**
 * Who a seeded channel's list names (#3722), resolved against the new
 * chapter's own rows when it is created: `null` is everyone (who can see it,
 * for a post list), `tiers` are positions in {@link STARTING_ROLE_TIERS}
 * (0 is the highest), `alumni` adds the Alumni role. An empty `tiers` with no
 * Alumni is nobody: only the President's `*` passes it.
 */
export type SeededChannelAccess = {
  tiers: readonly number[];
  alumni?: boolean;
} | null;

/**
 * Channels seeded on chapter creation.
 *
 * Who can see and who can post are lists of the new chapter's tiers and roles
 * (#3722), which `ChapterService.create` resolves from the rows it just made
 * and writes with `type` and `is_read_only` to match:
 *
 * - `#announcements`: officers post (the top two starting tiers), everyone
 *   reads. Before #3722 it took `announcements:post`, which no seeded role
 *   held, so only the President could post in a new chapter.
 *
 * No `#chapter-audit` since 2026-11-21: the record of officer changes is the
 * Logs page in Chapter settings, which reads `chapter_audit_log` itself.
 * - `#alumni`: every starting tier and the Alumni role read and post.
 *
 * `description` is the line the channel header shows beside the name and the
 * channel start repeats ("Welcome to #general"). Officers edit it in Chat
 * admin. Migration `20261105210000_default_channel_descriptions.sql` wrote the
 * same lines into chapters created before they were seeded. Changing one
 * here only reaches new chapters: to change existing ones, add a new forward
 * migration (never edit the shipped one).
 */
export const DEFAULT_CHANNELS = [
  {
    name: 'general',
    description: "The whole chapter. Plans, questions, whatever's going on.",
    who_can_see: null,
    who_can_post: null,
  },
  {
    name: 'announcements',
    description: 'News from officers. Everyone gets notified.',
    who_can_see: null,
    who_can_post: { tiers: [0, 1] },
  },
  {
    name: 'alumni',
    description: 'Alumni and actives keeping in touch.',
    who_can_see: { tiers: [0, 1, 2, 3, 4], alumni: true },
    who_can_post: null,
  },
] as const satisfies readonly {
  name: string;
  description: string;
  is_audit_log?: boolean;
  who_can_see: SeededChannelAccess;
  who_can_post: SeededChannelAccess;
}[];
