/**
 * Client-side permission gates.
 *
 * The API is the source of truth for RBAC; these helpers only answer "does the
 * caller's already-flattened permission set include the permission string this
 * component needs?". They exist so a surface can hide an affordance the server
 * would reject anyway — never to grant anything.
 *
 * **Shared, deliberately.** These lived in `apps/web/lib/auth/can.ts` and moved
 * here when mobile needed the same gate for the s22 host check-in screen
 * (#994). The wildcard rule has to match the server's `PermissionsGuard`
 * exactly, and a per-app copy is how that drifts: a mobile-local
 * `permissions.includes("events:update")` would silently lock out every owner,
 * whose grant is `*`.
 */

export const WILDCARD_PERMISSION = "*";

/**
 * Does `permissions` grant `required`?
 *
 * - `undefined` / empty array → always `false` (fail-safe closed).
 * - Wildcard `*` in `permissions` short-circuits to `true`.
 */
export function can(
  required: string,
  permissions: readonly string[] | null | undefined,
): boolean {
  if (!permissions || permissions.length === 0) return false;
  if (permissions.includes(WILDCARD_PERMISSION)) return true;
  return permissions.includes(required);
}

/**
 * Does `permissions` grant **all** the listed `required` permissions? Empty
 * `required` returns `true` (matches the server guard's behavior where an
 * endpoint with no required permissions is always accessible).
 */
export function canAll(
  required: readonly string[],
  permissions: readonly string[] | null | undefined,
): boolean {
  if (required.length === 0) return true;
  if (!permissions || permissions.length === 0) return false;
  if (permissions.includes(WILDCARD_PERMISSION)) return true;
  return required.every((perm) => permissions.includes(perm));
}

/**
 * Does `permissions` grant **any** of the listed `required` permissions? Empty
 * `required` returns `false` — "any of nothing" grants nothing.
 */
export function canAny(
  required: readonly string[],
  permissions: readonly string[] | null | undefined,
): boolean {
  if (required.length === 0) return false;
  if (!permissions || permissions.length === 0) return false;
  if (permissions.includes(WILDCARD_PERMISSION)) return true;
  return required.some((perm) => permissions.includes(perm));
}

/**
 * The exec board, as Frapp tells it: whoever manages roles or can remove a
 * member (or holds the wildcard). The API shows them exec-tier custom fields
 * (`custom-field-visibility.ts`), and the Directory offers them Copy emails
 * (#8922).
 */
export const EXEC_PERMISSIONS = ["roles:manage", "members:remove"] as const;

/**
 * What it takes to open the chat report queue (#2257, #2311): `members:view`
 * **and** `channels:manage`, or the wildcard.
 *
 * **The one spelling of that union**, shared because several places have to
 * agree on it and a copy in each is how they drift. This is the one list of
 * them; `ChatReportController`'s docblock points here rather than repeating it.
 *
 * Code that reads it:
 *
 * - the API routes — `ChatReportController`'s class-level `members:view` plus
 *   the handler-level `channels:manage` on the officer routes, which
 *   `PermissionsGuard` ANDs. `chat-report.controller.spec.ts` pins that the
 *   decorators' union equals this list;
 * - who the API pages about a new report (`REPORT_QUEUE_PERMISSIONS` in
 *   `chat-report.service.ts` is this constant), so nobody is told about a queue
 *   that answers them 403;
 * - the web queue's `<Can allOf>` gate (`chat-reports-card.tsx`), so an officer
 *   holding one half gets no queue rather than a Retry that can only ever 403
 *   (it draws nothing for them: reports stay out of the way, Paul 2026-11-11).
 *
 * Prose that restates it in words, and changes with it by hand: the Status line, § Report and § Officer action of
 * `spec/behavior/chat/README.md`, and the `chat/reports` row of
 * `frapp-internal/security/access-model.mdx`.
 */
export const CHAT_REPORT_QUEUE_PERMISSIONS = [
  "members:view",
  "channels:manage",
] as const;

/**
 * What making a channel takes (#5849): `POST /v1/channels` requires
 * `channels:create`, and the New channel sheet's who-can-see and who-can-post
 * lists read `GET /v1/channels/access-options`, which requires
 * `channels:manage`. **The one spelling** for every New channel door, so none
 * offers a form that fails on save: web's rail heading "+" (`chat-shell.tsx`)
 * and Chat settings' New channel button (`chat-admin-page.tsx`), and the
 * phone's Chat home "+" (`apps/mobile/app/(app)/(tabs)/index.tsx`) and
 * Chapter settings → New channel (`apps/mobile/lib/more/chapter-settings.ts`).
 */
export const CREATE_CHANNEL_PERMISSIONS = [
  "channels:create",
  "channels:manage",
] as const;

/** Can this member make a channel? See `CREATE_CHANNEL_PERMISSIONS`. */
export function canCreateChannel(
  permissions: readonly string[] | null | undefined,
): boolean {
  return canAll(CREATE_CHANNEL_PERMISSIONS, permissions);
}

/**
 * Who is told a member joined the chapter (#3656), and so who gets the
 * "Someone joins the chapter" notification switch (#4008): whoever can open the roster the push
 * links to (`members:view`) **and** can act on the join, by inviting more
 * people (`members:invite`) or by giving the new member a role
 * (`roles:manage`). Any one set admits a member; the wildcard admits all.
 *
 * **The one spelling**, so the push and the switch can't drift: a member shown
 * a switch for a push they never get, or getting a push with no switch.
 *
 * Code that reads it:
 *
 * - who the API pushes about a join (`InviteService.redeem`, through
 *   `RbacService.findUserIdsWithAnyPermissions`);
 * - the `members` row of `NOTIFICATION_CATEGORIES`, whose `audience` is this
 *   list, so `shownNotificationCategories` draws the switch only for them.
 *
 * Prose that restates it: the "New member joined" row of the trigger table in
 * `spec/behavior/notifications.md`.
 */
export const MEMBER_JOINED_AUDIENCE: readonly (readonly string[])[] = [
  ["members:view", "members:invite"],
  ["members:view", "roles:manage"],
];

/**
 * Who is sent the weekly recap push (#4985): whoever can read the recap,
 * `GET /v1/activity/recap`'s permission. `ActivityRecapPushService` in the API
 * sends to them, and the `recap` row of `NOTIFICATION_CATEGORIES` is drawn
 * for them.
 */
export const RECAP_PUSH_AUDIENCE: readonly (readonly string[])[] = [
  ["members:view"],
];

/** Does `permissions` satisfy every permission in at least one of `sets`? */
export function canAllOfAny(
  sets: readonly (readonly string[])[],
  permissions: readonly string[] | null | undefined,
): boolean {
  if (!permissions || permissions.length === 0) return false;
  return sets.some((set) => set.length > 0 && canAll(set, permissions));
}

/**
 * What it takes to edit the chapter's profile, accent and logo (#2575):
 * `chapter-config:view` **and** `chapter-config:manage`, or the wildcard. That
 * covers the name, university, donation URL and accent through
 * `PATCH /v1/chapters/current`, and the logo through its upload and delete
 * routes.
 *
 * `chapter-config:manage`, because the profile is chapter configuration; and
 * with `chapter-config:view`, like every other route that permission gates,
 * because the Settings tabs these edits live on need `view` to show at all
 * (`isSettingsTabVisible` in `apps/web`, and the `GET /chapters/:id/config`
 * read they wait on). A role holding `manage` alone could otherwise save
 * through the API from tabs it is never shown. `spec/behavior/rbac.md` records
 * the rule.
 *
 * Until #2575 the API admitted `roles:manage` or `billing:manage` while the
 * Settings page gated on `chapter-config:manage`, so the default Treasurer could
 * save through the API but not the page.
 *
 * **The one spelling**, so the two sides can't drift again. Code that reads it:
 *
 * - `ChapterController`'s `update`, `requestLogoUploadUrl`,
 *   `confirmLogoUpload` and `deleteLogo` routes, whose decorators
 *   `chapter.controller.spec.ts` pins to it;
 * - the Settings page's profile and accent saves (`settings-page.tsx`,
 *   `canEditProfile`), pinned by `settings-profile-permission.spec.tsx`;
 * - the profile card's permission hint (`settings-org-tab.tsx`, `profileHint`),
 *   which names these permissions to a member who lacks them.
 *
 * Prose that restates it: `spec/behavior/rbac.md`'s `chapter-config:manage`
 * row, `spec/behavior/chapter-config.md` § "PATCH /chapters/current — core
 * chapter profile", the `chapters/current` row of
 * `frapp-internal/security/access-model.mdx`, and
 * `frapp-internal/security-fixes/chapter-payload.mdx` (#930).
 */
export const CHAPTER_PROFILE_PERMISSIONS = [
  "chapter-config:view",
  "chapter-config:manage",
] as const;

/**
 * What it takes to read the chapter's Logs: `GET /v1/audit-log` carries
 * `chapter-config:view` and `members:view` (both required). **The one
 * spelling** for the clients' gates: web's Logs tab (`settings-access.ts`),
 * the phone's Logs row (`chapterSettingsAccess`) and the settings search
 * entry (`settings-search.ts`).
 */
export const CHAPTER_LOGS_PERMISSIONS = [
  "chapter-config:view",
  "members:view",
] as const;

/**
 * What it takes to start a new semester: `POST /chapters/current/rollover`
 * carries `semester:rollover`, and `SemesterRolloverController` adds
 * `members:view` at class level, which `PermissionsGuard` requires alongside
 * it (AND, not override). Its `GET /semesters` list takes `members:view` too.
 * Offering the rollover on `semester:rollover` alone hands a custom role a
 * card whose every start is refused (#5634).
 *
 * **The one spelling** for the clients' gates: web's Semester tab
 * (`settings-access.ts`), its Start a new semester card and page
 * (`settings-semester-tab.tsx`), and the settings search entry
 * (`settings-search.ts`).
 */
export const SEMESTER_ROLLOVER_PERMISSIONS = [
  "members:view",
  "semester:rollover",
] as const;

/**
 * What edits any event: `events:update` beside the controller's
 * `members:view`. Whoever made an event edits it too ({@link mayEditEvent}).
 */
export const EDIT_EVENT_PERMISSIONS = [
  "events:update",
  "members:view",
] as const;

/**
 * What deletes any event: `events:delete` beside the controller's
 * `members:view`. Whoever made an event deletes it too, unless an officer
 * gave it points or made people required (`eventGrantsFor` in
 * `@repo/hooks/event-menu`).
 */
export const DELETE_EVENT_PERMISSIONS = [
  "events:delete",
  "members:view",
] as const;

/**
 * Whether the viewer made this event, as `PATCH` and `DELETE /v1/events/:id`
 * let its maker change it (Paul, 2026-12-16: "Yes, creators can edit
 * theirs"). The server also asks that they are still a member who can see
 * it, which an event the viewer is reading already says. They still need
 * the controller's `members:view`.
 */
export function madeEvent(
  event: { created_by?: string | null },
  viewerId: string | null | undefined,
  permissions: readonly string[] | null | undefined,
): boolean {
  return (
    !!viewerId &&
    event.created_by === viewerId &&
    can("members:view", permissions)
  );
}

/**
 * Whether `PATCH /v1/events/:id` takes this viewer's edit of `event`: an
 * `events:update` holder edits any, and whoever made it edits theirs. Points
 * and Required stay with `events:update` (`setsRequirements` on the form),
 * and on an event an officer gave either, so does who it reaches
 * (`eventFormSave`'s `stored`).
 */
export function mayEditEvent(
  event: { created_by?: string | null },
  viewerId: string | null | undefined,
  permissions: readonly string[] | null | undefined,
): boolean {
  return (
    canAll(EDIT_EVENT_PERMISSIONS, permissions) ||
    madeEvent(event, viewerId, permissions)
  );
}

/**
 * What it takes to create an event: `POST /v1/events` carries `events:create`,
 * and `EventController` adds `members:view` at class level, which
 * `PermissionsGuard` requires alongside it (AND, not override). Offering a
 * create control on `events:create` alone hands a custom role a form whose
 * every save is refused.
 *
 * **The one spelling.** Code that reads it: mobile's `useCanCreateEvents`
 * (`new-event-sheet.tsx`) and quick actions (`quick-actions.ts`), the setup
 * checklist's event step (`setupLinesFor`), web's
 * Events page create controls, and the chat + menu's Event row and `/event`
 * form on both surfaces (`PLUS_MENU_PERMISSIONS` in `@repo/chat-core/plus-menu`).
 */
export const EVENT_CREATE_PERMISSIONS = [
  "events:create",
  "members:view",
] as const;

/**
 * What `POST /v1/tasks` needs: `tasks:manage` under `members:view`. Here
 * beside the event rule since New's shared list reads both (`sections.ts`,
 * #5946); `@repo/chat-core/plus-menu` re-exports it for the chat + menu.
 */
export const TASK_CREATE_PERMISSIONS: readonly string[] = [
  "tasks:manage",
  "members:view",
];
