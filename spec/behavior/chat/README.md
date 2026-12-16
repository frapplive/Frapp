# Chat — Discord/Slack/GroupMe Hybrid

## Chat is the spine

Chat is not a module — it is the spine of the app, and every other capability (events, tasks, dues, points, polls) is a **chat integration** surfaced inline in conversation rather than behind a separate nav tab.
The mobile app opens directly into chat.

- **Chat is non-optional.
  It cannot be disabled.**
  Every chapter always has, at minimum: `#general` (everyone, the landing channel when a device has no last channel and the chapter has set no default), `#announcements` (exec-write, member-read, push by default), and DMs / group DMs (always on). The record of officer changes is not a channel: officers read it on the Logs page in Chapter settings ([`../settings/README.md` § Audit Rules](../settings/README.md#audit-rules)).
- **Modules-as-integrations.**
  When an ops module is enabled it does not get a top-level nav tab first.
  It gets: (1) one or more **slash commands** in chat, (2) a **rich message renderer** that turns the artifact into an inline card with primary actions (RSVP / Done / Vote / Pay / Confirm / Submit), and (3) _optionally_ a secondary dashboard page for the longer-form view.
  The dashboard is secondary to the chat experience, never primary.
- **Slash-command dispatch** is the entry point for module actions — a treasurer typing `/dues remind overdue` in `#general` gets a rich card inline, no tab-switching.
  The command catalog, dispatch path, and renderer registry are specified in [integrations.md](./integrations.md).
- Disabling a paid module hides its slash commands and its dashboard page.
  A module gets no system channel of its own ([`../integrations.md`](../integrations.md#integration-pattern)).

## Channels

**Types:**

| Type       | Visibility                  | Who can post         |
| ---------- | --------------------------- | -------------------- |
| PUBLIC     | All chapter members         | Who can post (below) |
| PRIVATE    | Invited members only        | Invited members only |
| ROLE_GATED | Who can see (below)         | Who can post (below) |
| DM         | Exactly two members         | Those two members    |
| GROUP_DM   | Selected members (up to 10) | Those members        |

### Who can see and post

Paul, 2026-11-10 (#3722, under #4068): each channel answers two questions, and only two, in place of Discord's allow, deny and inherit per permission.

- **Who can see it:** everyone in the chapter (`who_can_see` null), or a list of tiers, roles and groups.
  A member sees the channel when they hold any entry on the list, or is in a pledge class on it.
- **Who can post:** everyone who can see it (`who_can_post` null), or a list.
  A member posts when they can see the channel and hold any entry on this list.
- An entry is `tier:<role_tiers.id>` (every role in that tier), `role:<roles.id>`, or `group:<chapter_groups.id>` (every member in a pledge class's group now, [`members.md` § Groups](../members.md#groups), #4076), spelled by `@repo/validation`'s `channel-access-lists.ts` and checked by the database's `chat_access_list_valid`.
  A list is stored sorted and without repeats, so two lists that say the same thing are equal.
  The President's `*` passes every list, so a chapter can't lock itself out.
  A client can't send an empty list (it would admit only `*`). Deleting a role, tier or pledge class takes its entry off every list in the chapter, and a list it was the last entry on goes to the chapter's top tier rather than emptying, so the officers still see the channel and can pick again (2026-11-20, migration `20261120051720`, which also gave every list already left empty the same fallback).
  A pledge class's group follows the class, which officers holding `members:order` set; once a list names it, moving a member into or out of the class, or deleting it, is a change to that channel's access, so it also needs `channels:manage` ([`members.md` § Pledge class and order number](../members.md#pledge-class-and-order-number)).
  There are no manual groups (Paul, 2026-11-30, [#6290](https://github.com/frapplive/Frapp/issues/6290)): a role with no permissions opens a channel to a hand-picked set of people. Migration `20261130024358_remove_manual_groups` took every manual group's entry off every list, with the same top-tier fallback as a Delete.
  A class year's or a major's group (#5778) can't go on a list at all (the API refuses it, and `can_read_chat_channel` ignores it): members set their own graduation year and major, so it would let anyone in.
  What a list can be picked from is the tiers, roles and pledge classes, never class years, majors or a pledge class nobody is in yet.
- **No deny and no per-person overrides.**
  Private channels with hand-picked members stay as they are (`PRIVATE`, decided by `member_ids`) and carry no lists; neither do DMs and group DMs.
  One exception: a private channel someone made read-only before #3722 keeps the roles that could post there as its who-can-post list, so its members post exactly where they did; `PATCH /v1/channels/:id` with `who_can_post: null` clears it, and nothing sets one.
  `type` follows the lists: `ROLE_GATED` exactly when who can see is a list, `PUBLIC` when it is everyone.
  `is_read_only` stays as a mirror of "who can post is a list" (a database check keeps them equal), because shipped mobile builds and the announcements push rule read it.
  Quote replies do not: whoever may post may quote (§ Announcements).
- **A channel copies its category until changed.**
  A category holds the same two answers.
  A new channel in it starts with them (when it is created without lists), and a channel whose lists equal its category's _matches_ it and follows every later change to the category (`PATCH /v1/channels/categories/:id` with `who_can_see` or `who_can_post` moves every matching channel in one transaction, `set_chat_category_access`).
  Changing a channel's lists makes it custom; `match_category_access: true` on `PATCH /v1/channels/:id` copies the category's lists back.
  Moving a channel to another category keeps its lists.
  An officer can see whether a channel matches its category or is custom, and put it back to match; a category says who sees and posts in it, and before saving a category's change the officer is told which channels it will move.
- **Editing access works the same on web and the phone** (Paul, #3702: an officer fixing "brothers can't post in #academics" is on their phone).
  A channel's two answers are each open to everyone, or a chosen set of tiers, roles and pledge classes, and each choice says who it reaches: the people it reaches, counted once, said in words ("30 people · the whole chapter, alumni included." or "14 people · nobody else sees it. The President always can."; Paul, 2026-11-30: a channel is open to everyone unless it is protected, and a protected one only the chosen roles see, so the screens say that plainly).
  A list names a hidden role (Everyone, #4191) only if it already did, so it can be taken off.
  A category's own two answers are changed on both apps too (below).
- **Changing a category's answers** (#7899 row 11): whoever may manage channels changes a category's two answers, each change saved at once through `PATCH /v1/channels/categories/:id` (only the list that changed) with no Undo, since the server moves every channel that matches the category at the time and sending the old list back would also move a channel set differently that now matches. The editor is told, as a fact, which channels the viewer can see follow the category and so move with it (`GET /v1/channels` leaves out the ones they can't read, which move too) (`useCategoryAccessEdit` in `@repo/hooks/category-access`).
- **New channel** (#7899 row 12) asks a name, what it's for, a category and Private, and, for `channels:manage` (the access options' own gate), who can see and who can post, showing the category's until one is changed; untouched, neither list is sent, so the channel copies its category and follows it; once one is changed both are sent (`useNewChannelForm`).
  Every way into New channel asks `canCreateChannel` (`channels:create` and `channels:manage`), so whoever opens it is asked the lists; the server itself takes lists from `channels:create` alone (a gap filed separately).
- **What a list can name** comes from `GET /v1/channels/access-options` (`channels:manage`): the chapter's tiers, then its roles, each with the user ids it reaches, so an editor can count a list's people without counting anyone twice.
- **Leftovers of the old model.**
  Migration `20261111233000` turned every channel's old settings (`required_permissions`, read-only plus `announcements:post`, Discord's `channels:read:<name>` strings) into lists, role by role from what each role held, so every member saw and posted exactly where they had.
  `required_permissions` stays one release, unread for access, and a trigger keeps the lists following a writer that sets only the old columns (the Discord importer, an older API); removing both is [#4286](https://github.com/pdcarlson/Frapp/issues/4286).
- **Channel-access enforcement (multi-tenancy + RBAC invariant).**
  Every chat read, send, reaction, poll, and search result is authorized from a **trusted DB lookup** — channel → chapter → membership (and, for `ROLE_GATED`, the caller's effective permissions) — never from a client-supplied chapter/channel field.
  The decision is a single shared predicate (`canAccessChannel` in `apps/api/src/domain/utils/channel-access.ts`), and its DB wiring is centralized in one injectable, `ChannelAccessService` (`assertChannelAccess` for a single channel, `filterAccessibleChannelIds` for list/batch surfaces).
  Every chat **and poll** code path in the NestJS API routes through it (cold reads, the hot-path send/react controller, search, and all poll create/read/vote operations), so the surfaces cannot drift:
  - every type → only a member whose roles in the chapter carry `members:view` or `*`, the floor every chat route requires and `can_read_chat_channel` applies. The predicate checks it itself (#5643), so the paths no route guards refuse such a member too: the push audience sends them no chat push from any channel, a mention included, and the AI catch-up (`POST /v1/ai/catch-up`) refuses them every channel;
  - `PUBLIC` → any chapter member;
    `PRIVATE`/`DM`/`GROUP_DM` → the user must be in the channel's `member_ids`;
    `ROLE_GATED` → the user must hold `*` or an entry on `who_can_see` (§ [Who can see and post](#who-can-see-and-post)), and an **empty or absent** list denies rather than falling open;
    an unknown type denies.
    A post additionally needs an entry on `who_can_post` when that is a list.
    What the caller holds is resolved once per request from their roles (`RbacService.getChannelAccessHolder`).
  - **A PRIVATE channel is seeded with its creator at create time.**
    `POST /v1/channels` writes `member_ids: [caller]` for `type: 'PRIVATE'` — and only for that type, since `PUBLIC` and `ROLE_GATED` never consult the column.
    This is not a convenience: the `PRIVATE` branch has **no `*` wildcard bypass**, so a row landing with `member_ids` NULL is unreadable by every user including its own creator and a President, and `updateChannel` cannot write the column (the member routes below can, and an add repairs a NULL list).
    Such a channel is absent from every access-filtered read surface, recoverable only from the id in the create response (#1008).
    The seed is where membership starts, not where it ends (below).
  - **A PRIVATE channel's members are added and removed by `channels:manage`** (#1302): `POST /v1/channels/{id}/members` with `{ user_id }`, and `DELETE /v1/channels/{id}/members/{userId}`.
    Both answer with the updated channel.
    - **Who may.**
      A `channels:manage` holder, and membership of the channel is not required, the same as `PATCH` and `DELETE` on a channel.
      So an officer can manage a private channel they can't read, and can add themselves to read it.
    - **PRIVATE only.**
      Any other type is refused (400).
      DM and Group DM membership is fixed at creation apart from leaving (§ Direct Messages), and PUBLIC and ROLE_GATED channels never consult `member_ids`.
    - **Only a chapter member can be added** (400 otherwise).
      Nothing at the database stops a foreign id landing in `member_ids`, since the column has no foreign key, so this route's check is the only one.
      Removal checks nothing of the kind, so an id that should never have been listed, or whose member has left the chapter, can always be cleaned out: it admits nobody, so removing it takes no reader away.
    - **Leaving the chapter takes a member off its PRIVATE channels.**
      Removing a member from the chapter strips their id from every PRIVATE channel's list in it, in the same request (`remove_user_from_private_channels`).
      A left-behind id would admit nobody while they are out, because `canAccessChannel` requires chapter membership before it reads the list, but a re-invite creates a new membership for the same user, and the old id would let them straight back in, history included.
      A member removed from the chapter at the same moment an officer adds them can still end up listed, and ids of members who left before this rule shipped stay listed until pruned ([#2796](https://github.com/pdcarlson/Frapp/issues/2796)).
      DMs and Group DMs keep a departing member, and a returning member finds their own conversations again.
    - **The last chapter member can't be removed** (409).
      The guard counts current chapter members, not ids: removing a chapter member is refused when only ids whose members have left the chapter would remain, since those admit nobody.
      A PRIVATE channel no chapter member can read drops out of every access-filtered list, officers' included, and only someone who still holds its id could add to it again.
      That is #1008's defect by another route.
      To get rid of the channel, delete it.
      A channel whose only chapter member leaves the chapter is still left with no reader ([#2796](https://github.com/pdcarlson/Frapp/issues/2796)).
    - **Both are idempotent.**
      Adding someone already listed, or removing someone who isn't, succeeds and changes nothing, including on an empty or NULL list.
    - **Concurrent changes don't lose each other.**
      Each change is one SQL update over the row's own array (`add_private_channel_member`, `remove_private_channel_member`), so two officers adding different members at once both land, and two removals racing for the last two chapter members can't both succeed.
    - **The list stays a `uuid[]`, not a join table.**
      Every reader of channel membership reads the array: `canAccessChannel`, the RLS helper `can_read_chat_message`, search's channel filter and the push worker.
      A join table would rewrite all of them, one of them an RLS policy, and the atomic updates already close the race a join table would have.
    - **Not built in either app yet:** adding or removing a private channel's members ([#2792](https://github.com/pdcarlson/Frapp/issues/2792)).
  - Reading or reacting in a channel the caller cannot see (including one in another chapter) returns **403** (or **404** if the channel/message id does not resolve within the caller's chapter).
    A `reply_to_id` must reference a message in the **same** channel.
  - **Posting (authored content).**
    On `operation: 'post'` the channel's who-can-post list decides, among those who can see it; nothing else about the caller does. Holding the Alumni role changes nothing: alumni read and post wherever a channel's lists admit them, as any member does (Paul, 2026-11-30).
    **Editing** authorizes as a `'post'`, so the who-can-post list cannot be sidestepped by rewriting an older message, and so does **requesting a file-upload URL** (`POST /v1/channels/:id/upload-url`) — a signed URL is a write credential for the channel's storage prefix, and every step of a two-step write authorizes as the write rather than as the read before it (#2186).
    `operation: 'vote'` clears the same who-can-post gate; emoji reactions authorize as reads, and a card's poll vote or sign-up claim authorizes as an `'answer'`: open to every reader, but refused in an archived channel and the audit log (#4695).
    What the caller holds comes from one role read, reusing the membership row already loaded. That read happens for every operation on every channel type, since `members:view` decides each one (#5643): a read reuses the guard's roles within the request, but a write (a DM post, a reaction, a vote) re-reads them once, because a request that may write makes every check itself.
  - **Service-role (RLS-bypassing) writes to a channel or message, in every chat service (`ChatService`, `ChatReactionService`, `ChatAttachmentService`, `ChatNotificationPreferenceService`, and any added beside them), perform this membership/channel-access pre-check before the insert.**
    Category writes (`ChatCategoryService`) touch no channel: they are gated by `channels:manage` on the route and scoped to the caller's chapter on every lookup and write.
    Resolving the actor from the JWT (`SupabaseAuthGuard`) is necessary but not sufficient — authorization (may this actor touch this channel/message?) is independent and mandatory.
  - **Direct client reads are backstopped by RLS.**
    Most chat tables are default-deny (the API reads them with the service-role key), but `chat_message_actions` (reactions / votes) is read **directly** by both clients under the user's JWT — a per-channel backfill plus a _global_ Supabase Realtime subscription where RLS is the only gate.
    Its `SELECT` policy therefore enforces the same visibility as `canAccessChannel` at the database layer, via a `SECURITY DEFINER` helper `public.can_read_chat_message(message_id)` (channel → chapter → membership holding `members:view` there, as every chat route requires, with `member_ids` for `PRIVATE`/`DM`/`GROUP_DM` and the `who_can_see` list for `ROLE_GATED`).
    This closes a cross-chapter / private-DM / role-gated action-read leak (FRA-38); the app-layer pre-check on writes is unchanged.
    Channel visibility is not the whole policy: it also withholds a blocked member's reactions from the member who blocked them (§ What a block does and does not hide, #2494), so a rewrite that reduces it to `can_read_chat_message(message_id)` drops that.
    The full predicate is in [`authorization-model.md`](../../../docs/security/authorization-model.md) § The policies that do exist.
  - **Search is not a side-channel:** `GET /v1/search` filters chat-message hits to channels the caller can read, using the same predicate.
    Snippets never include messages from inaccessible (private/DM/role-gated/other-chapter) channels.
    The same rule applies to the chapter-wide poll list (see `polls.md`).
  - **The channel list is filtered, and so is the single-channel read.**
    `GET /v1/channels` returns only the channels the caller may read, and `GET /v1/channels/{id}` answers **403** for one they may not — both decided by the same predicate, the list through the batch entry point and the single read through `assertChannelAccess`.
    A channel row is not neutral metadata: `name`, `description`, `who_can_see` and `member_ids` together describe who is talking to whom, and a direct message is server-named `dm-<userA>-<userB>`, so one unfiltered row discloses a DM pair twice over.
    An unfiltered chapter-wide list would therefore publish the chapter's entire private and direct-message graph to every member holding `members:view` — a strictly larger leak than the unread counts are already filtered to prevent, on the surface that feeds them.
    The `channels:manage` mutations deliberately keep resolving a channel without this per-user check: an officer is authorized to edit or delete a channel by that permission, not by membership of it.
- **Channel categories** (like Discord): chapters can organize channels into named groups (e.g. "General", "Executive", "Committees").
  Categories are display-only grouping with a sort order.
  Channels not assigned to a category appear in a default "Channels" group.
- **Default channels** created on chapter setup (`DEFAULT_CHANNELS` in `apps/api/src/domain/constants/permissions.ts`): `#general` (everyone sees and posts), `#announcements` (everyone sees;
  the top two starting tiers post), `#alumni` (seen and posted in by the four starting tiers and the Alumni role).
- **Seeding happens at chapter creation (applies to all tiers)** — the onboarding submit `POST /v1/chapters/onboard`, the one way to create a chapter, seeds channels.
  It is **not** gated on billing/subscription.
- **Welcome message on onboarding submit.**
  A chapter created through the onboarding wizard gets a one-time welcome `system_audit` message, the first message it sees.
  Its channel and text, and where each client lands after submit, are owned by [`../onboarding.md` § First-Officer Onboarding Wizard](../onboarding.md#first-officer-onboarding-wizard).
- **Performance requirement:** chapter setup must seed default channels in one write operation to avoid N+1 insert latency.
- **Failure behavior:** chapter setup must fail if default channel seeding fails; the API must not return chapter-create success when channel seeding errors.

### Where Chat opens

Owner direction, 2026-11-05: "Mobile opens up to the last channel you were in. like discord".

- **Chat opens on the member's last channel**, remembered per device, member and chapter: a phone and a laptop each open where they left off.
  It is device state, not a server preference.
  It happens once, when the member first arrives in Chat (on the phone, once per app launch, with back going to the conversation list), and only once the member's identity and channel list are known, so `#general` is never opened and marked read on the way.
  It never pulls a member back who has already moved elsewhere, and on the phone a channel list that only answers after launch (a slow or offline start) opens nothing.
  A link to a channel (by id or name), a channel picked in this visit, or a notification tap that launched the app wins over it.
  A member whose token carries no chapter claim is remembered under a "sole" chapter key.
- **Chapter default** (owner decision, 2026-11-06: the chapter picks one, members do not get a pick of their own, because Chat already reopens their last channel).
  A `channels:manage` holder marks one channel as the chapter's default (`chat_channels.is_default`, at most one per chapter; never a DM or group DM).
  Marking another moves it.
  With no remembered channel, web opens the chapter default ahead of `#general`. The phone doesn't use it: with no remembered channel, launch stays on the conversation list and opens nothing, so nothing is marked read that the member didn't pick.
  A member who can't see it falls through to `#general`.
- **Fallback:** a remembered channel that is deleted, no longer visible to the member, or a DM they hid is skipped.
  Web then opens the chapter default, else `#general`, else the first channel the member can post in (2026-11-19), else the first channel.
  The same applies in the middle of a visit: the open channel disappearing lands there. On the phone a skipped remembered channel leaves launch on the conversation list.
- **On web, channels and direct messages each remember their own last conversation** ([#3774](https://github.com/pdcarlson/Frapp/issues/3774), Shawn, 2026-11-12). The phone keeps one remembered channel.
  Channels land as above.
  Direct messages open only the DM the member last had open there; with none (a first visit, or that DM hidden or gone) they open no conversation and ask the member to pick one, because opening a DM they didn't pick would mark it read and clear its red count unseen.
  So hiding the open DM leaves Direct messages with nothing open.
- One rule for both clients: `landingChannelId` / `lastChannelLandingId` in [`packages/hooks/src/landing-channel.ts`](../../../packages/hooks/src/landing-channel.ts).
  The landing channel's latest messages, and the remembered DM's, are kept cached so they open at once.

### Chat density

Owner request, 2026-11-06 ([#2252](https://github.com/pdcarlson/Frapp/issues/2252)): "can we let users change their chat density in their settings?"

- **A member picks cozy (the default), compact or bubbles**, on web and on the phone.
  What each draws is [`components.md` §11 § Density](../../ui/design-system/components.md#density).
  A thread follows its channel's density, and a channel's own display and Always formal apply there too (#7590).
- **It is device state, not a server preference**, like the last channel above: kept per browser or phone (`localStorage`, AsyncStorage, key in `@repo/chat-core/density`), so a phone can stay cozy while a laptop is compact.
  It is not keyed by member, so a shared device keeps one density across sign-ins, and sign-out leaves it.
  Syncing it to the account would need a stored setting and an endpoint; revisit if members ask for it to follow them.
- **Bubbles is a third choice** (2026-11-10, [#3787](https://github.com/pdcarlson/Frapp/issues/3787); Paul's opt-in OK is [his comment there](https://github.com/pdcarlson/Frapp/issues/3787#issuecomment-6771881257)).
  Cozy stays the default; nobody is put on Bubbles.
  Not built yet: "Read" under your latest message in an open DM; the conversation list shows the sent or read check (§ Read Receipts → Shown to the sender), and the in-thread mark waits on a live signal when the other member reads ([#5532](https://github.com/pdcarlson/Frapp/issues/5532)).
- **A channel can have its own display**, per device like the default, set with the channel's other settings on web and the phone: "Your default (…)", then Cozy, Compact or Bubbles for this channel, applying on this browser or phone only (`channelDisplayPicker` in `@repo/hooks/channel-look`, #7590).
  Unset, the channel follows the default.
  Kept as one map of channel id to density under its own key in `@repo/chat-core/density`, so the default's key is unchanged.
- **A new member picks their display while setting up** (2026-11-10, Winston's decision on [#3787](https://github.com/pdcarlson/Frapp/issues/3787#issuecomment-6760395975)): a founder picks it during chapter setup on both apps (#4056), and a member who joined finds the same choice under the welcome card's Finish your profile ([`onboarding.md`](../onboarding.md#after-joining)).
  The device's current display is preselected (Cozy on a device that never picked one), so moving on without choosing keeps it.
  The pick is device state like any other.

#### Always formal

Added 2026-11-10 ([#3787](https://github.com/pdcarlson/Frapp/issues/3787), Winston's decisions in [his comment there](https://github.com/pdcarlson/Frapp/issues/3787#issuecomment-6760395975)).

- **What it does.**
  A channel set to Always formal draws the formal display, which is cozy (full-width posts with the avatar and the name line), for every member, whatever their default or their per-channel pick.
  Members can't override it there, and are told why: `Always formal: everyone sees this channel in the formal display.`
  A member's own per-channel pick is kept and applies again if the lock is cleared.
  Every other channel follows the member's display.
- **It is chapter data, not device state:** `chat_channels.display_locked` (`20261111000000`), false by default, returned on every channel row.
- **Who sets it:** the channel's creator (`chat_channels.created_by`, recorded by `POST /v1/channels`; null for older, seeded and Discord-imported channels) or anyone with `channels:manage`.
  A creator must still be able to read the channel: one removed from their own PRIVATE channel, or who lost a ROLE_GATED channel's permission, is refused like any member.
  It is set when the channel is created (`display_locked` on `POST /v1/channels`) or later through `PUT /v1/channels/:id/display-lock` (`{ display_locked }`), which answers 403 for anyone else (checked before anything about the channel is said) and 400 on a DM or group DM.
  The route needs only chapter membership, so a creator without `channels:manage` can reach it;
  the service decides (`ChatService.setDisplayLock`), and both apps offer it, at creation and in the channel's settings, by the same rule (`canSetChannelDisplayLock` in `@repo/hooks`).
- **How the clients apply it.**
  Every thread row asks its channel's density by id, so each client copies the locked ids from the channel list into `@repo/chat-core/density` (`syncLockedChannels`) whenever the list loads, and the density hooks resolve a locked channel to the formal display (`resolveChannelDensity`).
  A channel opened before the channel list loaded takes the lock from its own read.
  A change made on another device reaches a client on its next channel-list read.

### Chat backgrounds

Each channel can have its own background behind its messages (#3973; design picks recorded on that issue, Winston, 2026-11-10).
It covers the messages, never the chapter tools beside them (#3779).
A message thread (#3785) opened from the channel shows the same background behind its messages; not built yet in the new look on either app (#7590).

- **Chapter default.**
  The chapter has one default background, set on web and the phone by whoever edits the chapter profile (`CHAPTER_PROFILE_PERMISSIONS`, the same people who set the logo).
  Every chapter starts on Plain.
- **Channel override.**
  A channel can have its own background, set with the channel's settings by `channels:manage` on web and the phone (#4031, #7590): Chapter default first and named for what it draws now, then each built-in and Photo, with Replace photo once a photo is set (`channelBackgroundPicker`).
  Both clients offer it by one rule (`canSetChannelBackground` in `@repo/hooks`, over `channelTakesBackground` in `@repo/validation`, which the API applies too), so neither offers it on a channel that can't take a background.
  A photo also needs the setter's own right to post in the channel (below), which only the save checks.
  "Chapter default" clears it.
  The audit log and an archived channel take none.
  There is no per-member override.
- **DMs and group DMs** are always plain.
- **While a conversation loads** (#8028), its placeholder messages already sit on the background it will have: the channel's own pick from the channel list, else the chapter default, plain in a DM. A channel's own photo shows once the conversation's read brings its address.
- **Choices:** the built-ins Plain, Gold glow, Midnight, Game day, Letters (the chapter's letters, else its initials, as a faint tile) and Holiday (deep evergreen, a soft cranberry glow and light snow, #6149), or an uploaded photo.
  Any of them can be picked by hand at any time of year.
  Their looks live in `@repo/chat-core/chat-backgrounds`, one set of paints for the legacy look and the new one (the legacy look reads them through `@repo/theme/chat-backgrounds`, bound to its own ground); the keys are `CHAT_BACKGROUND_KEYS` in `@repo/validation`.
- **Photos** use the `image` upload allowlist and the private `branding` bucket, as the logo does.
  They are not plan-gated: photo upload is a candidate "Frat Max" feature, and `ChatBackgroundService.assertPhotoBackgroundAllowed` is the one hook to gate it once Paul defines that plan.
- **Reporting is quiet.**
  Setting a photo posts an ordinary chat line from the person who set it ("Set this channel's background to a photo.", or for the chapter default, in the default channel, else `#general`, else the oldest channel every member may post in, since a chapter imported from Discord often has neither).
  Posting it needs the setter's own right to post in that channel, as any message does.
  Members report it through that line like any message; no separate report action is added.
  Removing the line (an officer acting on a report, or its sender) withdraws the photo, and the channel falls back to the chapter default (or plain).
  A line that is gone only because its whole channel was deleted leaves the photo standing.
- **Readability is a hard constraint.**
  Every thread text token stays AA over every background, on web and the phone, in both looks (Paul, 2026-12-03, [#6450](https://github.com/frapplive/Frapp/issues/6450)), by one rule (`conversationBackgroundOf` in `@repo/chat-core/chat-backgrounds`; web's CSS paints come from `@repo/chat-core/chat-background-css`).
  Built-ins are measured at their brightest pixel; a photo is blurred and dimmed by a fixed overlay, chosen for the worst pixel a photo can hold (pure white), so no upload can drop text below AA.
  Contrast guards measure each look's text tokens over every background.
  A sender's name keeps their role's colour over every background, in both looks, where it sits straight on the background: every built-in's brightest pixel is held no brighter than the hovered row (`cardHover` in `ROLE_COLOR_SURFACES`), the brightest surface a role's colour must already read on, so any colour a role can wear, custom ones included, stays AA (Paul, 2026-12-06, [#6971](https://github.com/frapplive/Frapp/issues/6971); Holiday's and Hanukkah's snow and glows were dimmed to meet it).
  The guards measure every palette colour, and every pixel is held to that ceiling (`packages/chat-core/src/chat-backgrounds.spec.ts` for the paints).
  The same dimming keeps faint text (a time, an edited mark, a day's line) readable in its own colour over a background.
  Known defect: on legacy web, an Important message's see-through tint over a background brightens the row past that ceiling, so a Rose or Violet name there measures about 4.2:1 on Holiday, Gold glow and Hanukkah ([#7012](https://github.com/frapplive/Frapp/issues/7012)).
  A task's pill and code typed into a message sit on an opaque fill over a background, not a see-through one, which would drop a pill's faint facts to 3.85:1 on Holiday's brightest pixel.
- **Always formal** channels (#3787) get no exception: a channel shows its own background or the chapter default either way.
- **The Holiday season** ([#6149](https://github.com/pdcarlson/Frapp/issues/6149), asked by Winston, 2026-11-26).
  From December 1 to December 26, and on Hanukkah's dates (below), in the viewer's own local date, a channel that shows the chapter default while that default is Plain shows Holiday instead.
  A channel or a chapter that chose any other background keeps it, a channel whose own choice is Plain stays Plain, and DMs stay plain.
  On December 27 (or the day after Hanukkah, when Hanukkah runs later) it goes back by itself: the window is computed from the date by the clients (`withHolidaySeason` in `@repo/validation`, read by `useChatBackground`), so nothing is deployed or written to start or stop it, and the API never swaps the stored key.
  Whoever sets the chapter default (`CHAPTER_PROFILE_PERMISSIONS`) can turn it off for the chapter with one switch, "Holiday background this season", on web and the phone.
  It saves the moment it flips, is stored as `chapters.chat_background_holiday` (on by default), and is read by every member through `holiday_season` on both background reads.
  The season also dresses the app up (Winston, 2026-11-27): a Santa hat tipped onto the chapter crest and onto each message author's photo, and a holly sprig after each author's name, on every channel and DM, whatever the background, while the same switch is on (`holidayFlairOn` in `@repo/validation`; the shapes are `@repo/chat-core/holiday-flair`, drawn glyphs, never emoji). System posts get none. It sits beside the text, never behind it, so it changes no contrast, and it waits for the chapter's setting to load, so it never flashes on for a chapter that turned it off.
  The snow drifts slowly behind the messages without costing scrolling performance, and holds still under reduced motion and in previews of the background.
- **Hanukkah** ([#6521](https://github.com/frapplive/Frapp/issues/6521), asked by Winston, 2026-12-01; #6528).
  Hanukkah's days are the first candle's date through its last day, nine dates in the viewer's own local date, from a table of first-candle dates for 2026 to 2035 (`HANUKKAH_FIRST_CANDLE` in `@repo/validation`, from Hebcal and cross-checked against the arithmetic Hebrew calendar); a year past the table gets none, so the table is extended before 2035's ends.
  Hanukkah can fall outside December 1 to 26 (2027 runs December 24 to January 1, 2032 starts November 27), and the season's swap and flair follow it there too.
  On those dates, Holiday from the chapter (a Plain default's seasonal swap, or a chapter default of Holiday) draws as Hanukkah instead: deep blue with a soft silver glow and the same falling snow, AA-measured like every built-in (`withHanukkah`, read by `useChatBackground` as `paint`).
  A channel's own Holiday stays evergreen, as the season never touches a channel's own choice. Hanukkah is not a stored key or a choice of its own.
  The holly after each author's name becomes a menorah (`menorahGlyph` in `@repo/chat-core/holiday-flair`) with the shamash and that night's candles lit, one on the first date up to all eight on the last two, the lit ones set from the right. The Santa hat stays.
  From the day after Hanukkah to December 26 it goes back to holly and evergreen Holiday.
  The same switch, "Holiday background this season", turns Hanukkah off with the rest; there is no setting of its own.

## Direct Messages

- **1-on-1:** Initiated by selecting a member.
  Creates (or reuses) a DM-type channel between exactly two users.
  Chapter-scoped.
  - **One per pair.**
    A chapter holds at most one DM for a pair of members, whichever of them opens it.
    The database enforces it (`chat_channels_dm_pair_key`, keyed on the two member ids rather than the channel's name, #2788).
    Two overlapping opens, such as a double tap or both members opening at once, return the same channel.
- **Finding or starting one by name** ([#4668](https://github.com/pdcarlson/Frapp/issues/4668), asked by Shawn 2026-11-12; [#6190](https://github.com/frapplive/Frapp/issues/6190)).
  On web and the phone a member can search their direct messages by name, and start a new message to one person or several (a group DM).
  A name finds the member's existing conversations first (a 1:1 DM on the other member's name, a group DM on any member's name or its title), then the members they could start a 1:1 with: everyone on the roster with no 1:1 DM in the list, a hidden one included, since opening it again is what brings it back.
  Never the viewer or the system actor, never a member the viewer has blocked, and no member at all until the block list has been read, which the search says in words, because a list still loading or failed could be missing a block.
  Alumni are offered like anyone else ([`alumni.md`](../alumni.md)).
  Matching ignores case and accents and finds the text anywhere in a name; a name that starts with it ranks first, then one with a word that does, then the rest, and at an equal rank a 1:1 DM leads a group, then newest first.
  One implementation, `searchDirectMessages` in `@repo/hooks/dm-search`.
  - **New message** (2026-12-03, #6450; #6989) has rules of its own beside that one, `searchNewMessage` in the same module, because people are picked into "To" one after another and the message is written in the same place.
    It offers everyone who may be messaged and isn't picked yet, a member the viewer already has a 1:1 DM with included, since they can join a group.
    A conversation the member already has is listed first: with nothing typed, the one with exactly the people picked; with a name typed, every conversation that holds everyone picked and someone else the name matches.
    A message to exactly the people of a conversation the member already has goes into that conversation, never a second one.
    Who may be messaged, how a name matches and the order of a result are shared with the search above.
- **Group DM:** User selects multiple members (up to 10).
  Creates a GROUP_DM-type channel.
  Chapter-scoped.
  A member starts one from New message on web and the phone (#6190, #6450, #6989), by the rules in "Finding or starting one by name" above.
- **Only with members of the chapter** (2026-11-17).
  A new DM or group DM is refused unless everyone in it is a member of the caller's chapter: one 404 for an id that is no one and for someone in another chapter, naming no one.
  `POST /v1/channels/group-dm` takes at most 9 others in `member_ids` (10 people with the creator) and is held to 10 a minute, since each call adds a conversation to every listed member's list.
  A DM with yourself is a 400.
  Reopening a DM you already have is unchanged, a member who has since left included, and `POST /v1/channels/dm` stays on the default write limit, since it is how a member reopens a conversation.
- DMs and group DMs are kept apart from chapter channels, in a list of their own on web and the phone ([#3774](https://github.com/pdcarlson/Frapp/issues/3774), Shawn, 2026-11-12); a DM the member pins pins within that list (§ Sidebar arrangement).
- DMs are not role-gated; they are scoped by an explicit member list stored on the channel.
- **No officer edits or deletes one** ([#3633](https://github.com/pdcarlson/Frapp/issues/3633)).
  A DM or group DM belongs to its members, not the chapter, so `channels:manage` reaches no field of one: `PATCH /v1/channels/:id` refuses it whatever the body (400 "A DM or group DM has no channel settings to change"), and `DELETE /v1/channels/:id` refuses it and deletes nothing (400 "A DM or group DM can't be deleted").
  Neither client offers Edit or Delete on one (§ Sidebar arrangement, "Row menu").
  A group DM's name is its members' to set (#6449, #7220), on web and the phone: `PUT /v1/channels/:id/name` with `{ name }` takes a name of 1 to 100 characters after trimming, the limit creating one has, from any current member, and `{ name: null }` goes back to a conversation named for its people.
  It asks no permission beyond being in the group, so an officer outside it gets the 403 anyone would, a channel in another chapter is a 404, and a 1:1 DM or a chapter channel is a 400 (a 1:1 has no name; an officer renames a channel in its settings).
  "No name" is stored as the server's own `group-dm-<timestamp>`, which both apps (`directChannelDisplayName` in `@repo/hooks`) and the push title already read as unnamed (`isUnnamedGroupDmName` in `@repo/validation` is the one rule), so a name set this way shows everywhere and falls back to the people when it is cleared.
  A name a member types that reads as that internal form (`group-dm-` and digits) is a 400, since nothing would show it, and so is naming an archived group (everyone else left), which is frozen to every write.
  The answer is the channel as `GET /v1/channels/:id` serves it, and the renaming member's app shows the new name at once.
  The other members see it the next time their app reads the channel list, as with an officer's rename of a channel: `chat_channels` is not in the Realtime publication, so no channel change is pushed. It leaves no line in the conversation.
- A user can leave a Group DM (`POST /v1/channels/:id/leave`), which removes them from the channel's member list.
  Both apps offer it, and ask first (#6450).
  Once membership drops to one remaining member, the Group DM is archived (`chat_channels.archived_at` set) and drops out of the active channel list; it stays directly readable by id, so the last member's history is not deleted.
  Nobody can post, reply in a thread, or answer or close a card there: the API refuses each with its own sentence to a member who can still read it (`ARCHIVED_CHANNEL_REFUSAL` in `@repo/validation`, thrown by `ChannelAccessService`), and both apps show a card's answers, Close and Find a time's Schedule as unavailable (`channelTakesCardAnswers`) (#5388). A member's own form answers can still be read.
- **A user can hide a 1-on-1 DM from their own list** (#2303).
  The same route does it: on a `DM` it hides rather than leaves, and on any non-DM channel it is still rejected, since there is no exit from a chapter channel.
  A hide is per member and destroys nothing.
  The channel row, its `member_ids` and its messages are untouched, and the other member's list and thread are exactly as they were: they are not told, and nothing they can see changes.
  It is not a leave, because a 1:1 DM whose member list dropped to one would stop being a conversation with anyone, and archiving it would take it off the other member's list too.
  - **Where.**
    Hide conversation is offered on a 1:1 DM, from its row in the list and from the open DM, on web and the phone, with an accessible action as well.
    Both confirm first.
  - **What it changes.**
    The DM moves out of the member's list into a collapsed **Hidden conversations** group at its end, on web and the phone, and is marked read.
    While it stays hidden, `GET /v1/channels/unread` leaves it out, so it lights no badge, not even for messages from a member the hider blocked, which never bring it back (below).
    It stays readable by id, so a push notification, a search hit or a bookmark still opens it.
    `GET /v1/channels` keeps returning the row, flagged `hidden: true`, so every jump that resolves a channel against that list keeps working;
    each client lists it only in the Hidden conversations group, except that an open hidden DM keeps its usual place so the open conversation stays marked.
    Hiding the open DM leaves Direct messages with nothing open, asking the member to pick a conversation (§ Where Chat opens).
    A hide that fails says so at once.
  - **What brings it back.**
    Opening it again yourself: from the Hidden conversations group, the directory's Message action, or by picking the member in the direct messages people search, on either client (#2773, #4668).
    All go through `POST /v1/channels/dm`, which clears the hide outright.
    It also comes back on a new message in it, from anyone except a member the hider has blocked in this chapter, the hider's own included (sent from another device, say), the next time the list is read.
    A blocked member's message does not bring it back, because nothing they send reaches the blocker (§ What a block does and does not hide); an unblock therefore brings back a thread they wrote in while the block stood.
    A deleted message does not count.
    The message rule is derived when the list is read (`get_hidden_channel_ids`), not written when a message is sent, so it adds nothing to the send path and cannot race it.
  - **What it does not do.**
    It does not stop the other member messaging: pushes still arrive, and their next message brings the thread back.
    That is a block's job (§ Report and block), and hiding alone does not answer App Store Guideline 1.2's "block abusive users".
  - The per-member state is `channel_read_receipts.hidden_at` (`20260925200000`), the one row that already exists per channel and member.
- **Privacy invariant:** DMs and group DMs are **never** part of the [AI corpus](../ai.md).
  They are not indexed for AI Q&A, not used as summarization context, and not surfaced via citations.
  This is enforced server-side regardless of any chapter-level AI consent settings — opting in to AI does not opt in DMs.
- **No system messages in DMs.**
  A DM holds only what its two members wrote. Invite accepted is a notification to the inviter, not a line in a DM ([`notifications.md`](../notifications.md); Paul, 2026-11-19, #5625).

## Channel list previews

Each direct conversation in the member's list shows its latest message and when it was sent, on web and the phone (owner decision 2026-11-07; [#3774](https://github.com/pdcarlson/Frapp/issues/3774), Shawn, 2026-11-12), newest first.
Chapter channels show no preview and no time (Paul, 2026-11-07: space nobody reads; a DM's last line is the one a member looks for; #1191).

- **Source.**
  `GET /v1/channels/latest` returns one row per channel the caller can read that has a message: its id, sender, `author_name`, `content` cut to 500 characters, `kind`, `payload` (an audit line's only), attachment count, `forwarded_from` (a forward's copy of its original, masked to `sender_blocked` with its text, GIF and file count emptied when the caller blocked the original's author;
  § Forward), `has_gif` (the message is a GIF, which has no text;
  § GIFs), `read_status` (`sent` or `read` on the caller's own last message in a direct conversation, null otherwise;
  § Read Receipts → Shown to the sender) and `created_at`.
  It is computed by `get_channel_latest_messages`, which skips deleted messages, senders the caller blocked, and message-thread replies (§ Messages → Message threads), and is filtered to the same channels as `GET /v1/channels/unread`, a hidden DM left out.
  A conversation with no message has no row, and its preview reads `No messages yet`.
  While the read is pending or has failed, the list holds the preview's place rather than shifting when it answers.
  A Hidden conversations entry has no preview.
- **Wording** (`channelPreviewLine` in `@repo/chat-core/channel-preview`).
  The sender's first name and the one-line text: "Jake: I've got the van".
  The viewer's own reads "You: ...".
  In a 1:1 DM the other person's message drops the name, which the conversation is already titled with; a group DM keeps it.
  Where a sent or read check marks the viewer's own line, "You:" is dropped, since the check already says whose it is, as WhatsApp does (#5519).
  Only a resolved name is cut to its first word: someone the roster can't name keeps the thread's whole fallback label ("Member 2f4a1c"), so two of them still read apart.
  A file-only message or a card with no text is named ("Attachment", "Event"), and a GIF reads "GIF" ("Jake: GIF").
  A forward with no comment reads as its copy: "Forwarded: <text>", "Forwarded a GIF", or "Forwarded a message" when the copy has no text or GIF, is masked, or its original was deleted; a forward with a comment reads as the comment.
  An audit line reads as the thread shows it ("Paul updated the chapter profile"), the actor named even when it is the viewer, and a server notice is its text alone.
- **When it was sent** (Paul, 2026-11-18, [#5519](https://github.com/pdcarlson/Frapp/issues/5519): "it would be better to have dates").
  Each direct conversation says when its last message was sent, as WhatsApp and iMessage do: the time today ("4:46 PM"), "Yesterday", the weekday within the past week ("Friday"), otherwise the house short date ("Nov 6", "Nov 6, 2025" outside this year).
  One formatter, `formatConversationTime` in `@repo/formatting`; the spoken label and any hover detail give the full date and time (`formatTimestampFull`).
- **Freshness.**
  Live (owner, #3698, 2026-11-07).
  The previews refresh with the unread badges whenever a message the member may read lands in any channel, within about a second, coalesced into one read per burst: the realtime manager's inbox reports it, and the client re-reads both ([`message-delivery.md` § Receiving Messages](../../ui/resilience/message-delivery.md#receiving-messages-realtime)).
  An edit or a delete of a message the member may read refreshes them the same way (#4442), the editor's own included (the inbox echoes it back), so a DM's last line never keeps text its author changed or removed; `GET /v1/channels/latest` already skips a deleted message.
  They also refresh when the app returns to the foreground, on focus, on a pull and when stale (15 s).
  Opening a channel zeroes its own badge in place from the read stamp's answer, with no re-read of the counts or the previews, and re-reads the channel list and its categories at most once a minute, and not when the list was read inside that minute, as on the open a page load makes (#7465, #7463), and a block or unblock the server confirmed re-reads both, since both skip a blocked sender.
  A message from someone else arriving in the thread the member is looking at (focused, not merely mounted under another screen, with the app or tab in front of them) re-stamps that channel read first, so the channel they are reading never lights up (§ Read Receipts).

## Sidebar arrangement

Each member arranges their own channel list (#2877, owner decision 2026-09-29).
The arrangement belongs to the member and the chapter together: it follows the member between web and mobile, it differs per chapter, and nobody else can read or change it, an officer included.
The categories themselves stay the chapter's (§ Channels).

- **Sections, top to bottom:** Pinned, the default Channels group, one section per category in the chapter's order, then Direct messages.
  Direct messages are listed apart from the channels ([#3774](https://github.com/pdcarlson/Frapp/issues/3774), Shawn, 2026-11-12): their own Pinned (pinned DMs), their rows, then Hidden conversations, which stays at the end as § Direct Messages describes.
  The channel list is Pinned (pinned channels), then the channel groups.
  An empty section is not shown.
- **Pin.**
  A member can pin any channel or DM they can read.
  A pinned row moves out of its section into Pinned; it isn't shown twice.
  Pins carry no order of their own.
  Hiding a DM outranks pinning it: a hidden DM stays in Hidden conversations, and an open hidden DM (§ Direct Messages) is listed under Direct messages, not Pinned.
  A hidden row offers no pin control.
  A pin is removed with its channel, and one on a channel the member can no longer read is left out of every response.
  Pinning needs read access (403 without it, 404 outside the chapter).
  Unpinning needs none, so a member can always clear a pin.
- **Sort.**
  Every section of the channel list is in the chapter's order (Paul, 2026-11-24, [#5947](https://github.com/frapplive/Frapp/issues/5947): "Channels are in the chapter order. No other sorting needed"); there is no per-member sort.
  The exceptions: Pinned sorts A–Z by the title the row shows, so a DM sorts under the other member's name.
  The default Channels group and each category sort by the chapter's order (below), and any channel without a place in it after those, A–Z; a chapter nobody has arranged therefore reads A–Z.
  One comparator for both clients: `compareChannelOrder` in `@repo/hooks`.
  The direct messages lists are ordered by recent activity (each conversation's latest message, `GET /v1/channels/latest`), newest conversation first, pinned and other rows alike, a conversation with no message last and then A–Z; an open hidden DM, which has no latest row, leads.
  Until the latest messages first answer the list shows it is loading rather than a guessed order, and it keeps the last good order if a later read fails.
  One rule for both: `compareLatestFirst` in `@repo/hooks`.
  A stored `sort` is ignored. The API keeps the field (`SIDEBAR_SORTS` in `@repo/validation`) and its column for shipped phone builds (0.13 and 0.14), which still offer the old sort, until [#5981](https://github.com/frapplive/Frapp/issues/5981) retires them.
- **Chapter order** (owner, 2026-11-11, #4178: "we should be able to reorder channels as well. simple click and drag works").
  It is the chapter's, not the member's: an officer with `channels:manage` sets it and every member sees it, on web and mobile.
  The officer can move a channel up or down its section or into another category, and move a whole category, by dragging, as in Discord's server list, on web and on the phone (#3838, Shawn: drag to reorder on the phone too).
  A channel moved under another heading joins that category, landing above the channel shown under it, or at the end of the section when none is, so rows the list hides (a folded category's read channels, a hidden or muted one) keep their places (`railChannelMove` in `@repo/hooks/rail-arrange`, saved with `moveChannelEntry`).
  A category moves whole, its channels with it.
  A press that doesn't travel still opens the channel, and a release after a drag opens nothing; a drag never starts by accident while the list scrolls.
  Escape, or a release outside the list, puts the row back where it began.
  Under reduced motion the move is instant.
  The keyboard and screen readers can move a channel or category one place at a time (on web Alt+Up and Alt+Down with a row or heading focused), and every move is announced.
  Only the default group and categories take part: Pinned, Direct messages, System and Hidden conversations neither move nor take a drop.
  While an officer can reorder, a category with no channels still shows, so it can take its first one; members never see an empty category.
  Arranging takes `channels:manage` on both apps (#7696, #7899), and stays reachable while Unread only is on.
  Nothing can be moved while offline or while a save is out, and a refused save puts the order back and says so.
- **New channel from the list** (Shawn, 2026-11-11, #3838: "create a new channel and then drag it where I want it to be directly from the channels list").
  Whoever can make a channel (`channels:create` with `channels:manage`, `canCreateChannel` in `@repo/validation`, the rule both clients ask) can start a new channel from the channel list, on both apps (Paul's pick, 2026-12-13: one + at the top of the list).
  Started from a category (its heading's menu offers New channel in it), it begins in that category with the category's who-can-see and who-can-post answers, which follow a change of category until the officer changes one (§ [Who can see and post](#who-can-see-and-post)).
  It asks for the same things as Chat settings' Create a channel (name, description, category, private or not, who can see and post) and opens the new channel once it exists.
  - **Where it lives.**
    `chat_channels.display_order` (`20261111190000`), null until the channel's section is first arranged, and never set on a DM or a group DM; categories keep `chat_channel_categories.display_order`.
    `PUT /v1/channels/order` takes a section (`category_id`, null for the default group) and its channels top to bottom, moving any listed channel into it; `PUT /v1/channels/categories/order` takes the categories top to bottom.
    Both need `channels:manage`.
    Each writes in one transaction under a per-chapter lock (`reorder_chat_channels`, `reorder_chat_categories`), and a row the officer couldn't see (a private channel they're not in, a category created mid-drag) keeps its relative place after the listed ones.
    The client sends the whole section, rows the officer pinned or filtered away included, so they keep their places.
    The write shows at once and goes back if it fails.
- **Filters,** off by default, either or both on:
  - **Unread only** keeps rows with something unread by the server's counts (§ Read Receipts), an @-mention included.
    A muted channel's plain unread (nothing that addresses the member) doesn't count, since its row reads as read (below).
    A channel with a thread listed under it that has new replies counts too (§ All threads, [#5277](https://github.com/frapplive/Frapp/issues/5277), [#5300](https://github.com/frapplive/Frapp/issues/5300)), since thread replies never count toward the channel's own unread and its thread rows would otherwise be filtered away; its row keeps reading the server's counts.
  - **Hide muted** drops rows whose effective notification level is `off` ([`../notifications.md`](../notifications.md#chat-notification-preferences)).
    A muted row that addresses the member stays: an unread @-mention, or anything unread in a DM.
    That matches push, where a mention gets past a mute.
  - With both on, a row must pass both.
  - The filters never remove the open channel or a pinned row.
  - A filter applies only while its data is known.
    If the unread counts or the notification levels are loading or failed to load, that filter hides nothing, so missing data never reads as "nothing unread".
  - When the filters leave no rows, the list says so and offers to turn both off, rather than showing an empty list.
  - There is no filter for read-only channels: `#announcements` is read-only, and a member folds an archive category instead.
- **A muted channel stays quiet** (Shawn, 2026-11-13, [#3999](https://github.com/pdcarlson/Frapp/issues/3999), as Slack and Discord do).
  Its plain unread reads as read on its row, doesn't keep it in view under a folded heading, and doesn't keep it under Unread only.
  An @-mention, or anything unread in a DM, gets past the mute, as it does for push.
  The messages are still there when the channel is opened.
  The levels quiet by their last good answer, kept through a failed refetch, and while no levels were ever known no channel's plain unread lights (#6471, asked by Shawn, 2026-12-03): a wrongly quiet row costs a moment's wait for the levels, while a wrongly lit one lights the busiest channel the member asked to stay quiet.
  The phone keeps the last levels for a cold start, and lights a channel with a chat push in the tray (§ Before the counts arrive).
  One rule for the row, what a folded heading keeps in view, the filter, the unread jump (below), the phone's Chat tab, web's Channels button and the desktop icon's dot: `countsLookUnread`, quieted by `quietsPlainUnread` over `unreadStylingMutedIds`, in `@repo/hooks`.
  Hide muted reads the levels the other way round and hides nothing while they are unknown (§ Filters).
- **Folds.**
  Any section header, Pinned included, folds its section, and the choice is remembered.
  **Folding hides what the member has read, never what is new** (Paul's pick, 2026-11-25, [#6053](https://github.com/frapplive/Frapp/issues/6053), as Discord's collapsed categories keep their unread channels in view).
  Under a folded heading stay the open channel and every row that passes the filters with something new for the member: an unread, an @-mention, an unread DM, or a thread with new replies (`withUnreadThreadChannels` in `@repo/hooks`); a muted channel's plain unread doesn't count (above).
  Each leaves once it is read and no longer open.
  So a folded heading carries no count of its own: what it holds that is new stays in view under it.
  While the unread counts are unknown, nothing stays under a folded heading but the open channel, since unknown is not unread.
  **Fold all and Unfold all** (#6053) fold or unfold every section of the channel list at once, offered with the list's filters (Unread only, Hide muted) in the same entries and words on both apps (`channelListFilterMenu` in `@repo/hooks`), and reachable by keyboard and screen reader; a heading folds only itself. Fold all folds the headings the member sees, never a section a pin or a filter hides, which would otherwise come back folded once unpinned or unfiltered; Unfold all unfolds every folded section, hidden ones included. Both leave Pinned as it is (it holds what the member chose to keep in view), and Direct messages, which are listed apart. One rule for both clients: `foldAllWrites` in `@repo/hooks`.
  Fold all writes only the sections whose state it changes, one `PUT` or `DELETE` each, through the same per-section route, and a batch that fails tells the member once, not once per section. A fold or a filter that didn't save says so on both apps.
  While the list scrolls, the section in view can still be folded without scrolling back to its heading.
- **New unreads** (Winston, 2026-11-25, [#6045](https://github.com/frapplive/Frapp/issues/6045); Discord's "NEW UNREADS" bar and Slack's "Unread messages" pill are the comparables).
  While something unread in the channel list is scrolled out of sight, the list offers a jump toward that edge, one for each edge when there is news both ways, reading `Unread above` or `Unread below` (`UNREAD_JUMP_WORDS` in `@repo/validation`; Paul, 2026-12-14, #7872).
  It counts what the list already shows as unread and nothing else: a row that reads unread (`countsLookUnread`, so a muted channel's plain unread doesn't count and its mention does), and a row whose listed thread has new replies, folded or not, since a folded section keeps those rows in view (§ Folds); the open channel never counts, and a hidden conversation isn't in the list.
  It is marked as addressing the member when anything out of sight that way does (a mention, a reply to them, or a DM), and neutral otherwise.
  Pressing it scrolls the nearest one into the middle of the list and highlights it for a moment; it doesn't open it.
  Pressing again goes on to the next, and the jump goes away once nothing unread is out of sight that way.
  It follows the live counts, so it comes and goes as messages land and are read, and shows nothing while the counts are unknown or are only the ones the phone saved (§ Read Receipts).
  It is a button named `Jump to unread channels above` or `below`, and under reduced motion the scroll is instant.
  The rule is `unreadJumpTargets` in `@repo/hooks`, for both clients; the channel list only, since the Messages list runs newest first.
- **Where it lives.**
  `chat_sidebar_preferences` holds one row per (member, chapter): the two filters, the retired sort (`chapter`, `recent` or `alpha`; `20261115001542`; ignored, § Sort) and the folded section keys.
  `chat_sidebar_pins` holds one row per pinned (member, channel).
  A member with no row gets every default: nothing pinned, nothing folded, no filter, the chapter's order.
  Both tables are per-user current state, so account deletion purges them ([`../data-retention.md`](../data-retention.md)).
  A section key is `pinned`, `channels`, `direct`, `system`, or `category:<uuid>`.
  `isSidebarSectionKey` in `@repo/validation` is the one grammar for the API and both clients.
  Folding a `category:` key needs a category in the member's chapter, which bounds the stored keys by the chapter's categories.
  Unfolding needs none.
- **API.**
  `GET /v1/chat-sidebar`; `PATCH /v1/chat-sidebar` changes a filter, the sort, or several, and a setting left out keeps its value (an unknown sort is a 400); `PUT` and `DELETE /v1/chat-sidebar/collapsed/{sectionKey}`; `PUT` and `DELETE /v1/chat-sidebar/pins/{channelId}`.
  Every write is idempotent and answers with the whole arrangement.
  Folding is one database statement over the stored array (`set_chat_sidebar_section_collapsed`), so two devices folding different sections at the same moment both land.
- **One rule for both clients.**
  Both clients arrange the list with `arrangeChannelSidebar` in `@repo/hooks`, which sits on `groupChannelsByCategory` (§ Channels), and read the arrangement through `useSidebarPreferences`.
  The unread counts and mute levels it reads are the server's, never recomputed, and reach it through `sidebarUnreadCounts` and `sidebarMutedChannelIds`, which report either as unknown while its read is pending or its last attempt failed; Hide muted reads that.
  What a muted channel's plain unread does reaches it as `quietsPlainUnread`, the rows' own rule (§ A muted channel stays quiet).
  Writes show at once.
  A write that overlapped no other takes its own answer as the list; overlapping writes end with one re-read of the server, since their answers can arrive out of order.
  A failed write puts the list back on the server's state and tells the member, every time, not only for the latest write.
  A write still in flight when the member signs out, switches account or switches chapter never puts its own answer into the list read after that, so the next member of the chapter never sees the last one's arrangement; it only prompts a re-read, which goes out as whoever is signed in now.
  Its failure isn't reported either, since whoever is on screen then didn't make it.
  While the unread counts are unknown, both clients show no unread badges, a folded heading keeps no row in view but the open channel, and once a read has failed the list says the counts are unavailable.
- **Row menu** (owner, 2026-11-06; Paul, 2026-12-10 and 2026-12-13, [#7833](https://github.com/frapplive/Frapp/issues/7833): "Right-clicking on the channels should show your notification settings ... anything that you would have in the normal channel details", Discord-style).
  Each channel row opens that channel's actions: on web by right-click (or a long press, the menu key, or Shift+F10 with the row focused), on the phone by a long press, hidden conversations included.
  Which actions a row offers is `channelRowActions` in `@repo/hooks`, one rule for both clients, in one order everywhere (`ROW_ORDER` in `packages/hooks/src/channel-row-menu.ts`, #7899), scoped to the member's permissions so nobody sees an action the server would refuse.
  In order: Channel details (Edit channel for `channels:manage`, § Channel details edit in place); Notifications (its levels with what Follow my setting gives, and Mute for a while; locked while the level is unknown or the member is offline); Pinned messages where the conversation offers no other way to them; Mark as read (an unread row only); Pin to top or Unpin from top; Copy link (the `/chat?channel=` link, on web and on the phone); then New channel in that channel's category (and Arrange channels from a heading, for `channels:manage`); then Delete channel, last, for `channels:manage`.
  Delete channel asks first, and stays disabled until the channel's name is typed exactly, case and all (Paul, #3838: "deleting a channel should be harder"); Chat settings' Delete asks the same way.
  A channel's display on this device (§ [Chat density](#chat-density)) is offered with the channel's actions too, outside `channelRowActions` because it writes nothing to the server.
  Edit and Delete are never offered on a DM or a group DM, which matches the server, which refuses any edit or delete of a DM or group DM (§ [Direct Messages](#direct-messages)).
  A direct conversation's menu follows the same model: a group's Name the conversation and People first, and Hide (a one-to-one) or Leave (a group) last.
  The same actions serve a row's menu, the open conversation's own menu, and a Messages row.
  A category heading's menu offers New channel in it and, for `channels:manage`, Rename category, Who can see and post, and Delete category, last.
  Every action is also reachable without the row menu: from the open channel, its details, or Chat settings.
- **Channel details edit in place** (Paul, 2026-12-13, #7833).
  A channel's details are where `channels:manage` changes the channel: its name and description (saved on Enter or leaving the field; Escape puts it back), Who can see and Who can post as the roles, tiers and groups each list names, added from every tier, role and group the list doesn't hold (searchable) and removed one by one (the last can't be removed; Open to everyone opens the list again), its category, its default notifications, whether it is the chapter's default channel, whether it is left out of Activity, and its photo album.
  What a member can change reads apart from what is only a fact (Paul, 2026-12-14, #7899: "there needs to be a clear difference between what is something you change and what's just a fact").
  Each change saves at once and offers Undo (Paul's pick, 2026-12-13).
  Every member can read who can see and post (Paul's pick, 2026-12-13), from `GET /v1/channels/{id}/access-names`: each role, tier or group the channel's two lists name, with its name and colour and never its holders, for any member who can read the channel. The mention roles leave out a role nobody holds and some groups, so they named too few. The audit log's details stay read only.
  There is no Made row (Paul, 2026-12-13: "I don't think we need the made details").
  The details open from the channel's title, its row menu and Settings › Chat › Channels, on both apps (`channelDetailsPath`), and lead to the channel's members and its Links.
  Whoever reviews chat reports (`CHAT_REPORT_QUEUE_PERMISSIONS`, as `chat-report.controller.ts` checks) sees this channel's open report count there, which opens the chapter's report queue showing only this channel's reports (`?view=reports&item=<channel>`).
  The details also offer Mute for a while (its lengths, and Unmute now while a mute runs, as the row menu does); whether the channel's who can see and post still match its category ("Matches {category}" or "Set differently from {category}"), with Match {category} for `channels:manage` (`match_category_access`); and, on a private channel made read-only before #3722, Let everyone in it post for `channels:manage`.
  What each setting means (the default channel, Activity, default notifications, Display, Always formal, Background, the photo album) is available beside it, and a Display that Always formal holds says it is locked and why.
- **Rows carry no read-only mark.**
  A read-only channel says so where a member would post instead (#3697).

## Messages

**Text formatting:** Messages support Markdown-like formatting — bold (`**text**`), italic (`*text*`), inline code (`` `code` ``), code blocks, links, and titles (`# `, `## `, `### `).
The client renders this; the server stores raw text.

- **Links on both clients go through one safety rule**, `isSafeHref` in `packages/chat-core/src/links.ts`: an `http`, `https` or `mailto` link, or a relative one, and never a protocol-relative `//host`.
  A link whose target fails it shows its text with no link.
- **Both clients render the set with one parser** (#2861).
  What they must agree on lives in `packages/chat-core/src/markdown.ts`: the element allowlist (bold, italic, inline code, code blocks, links, titles and line breaks, nothing wider) and the depth cap below.
  A list or block quote shows its text without its formatting, and an image or a divider shows nothing.
- **Titles** ([#6415](https://github.com/frapplive/Frapp/issues/6415), Winston's ask, 2026-11-30; comparables: Discord's `#` headers, Notion's `#` shortcut, Slack's formatting toolbar). A line starting `# `, `## ` or `### ` is a title, on a line of its own, at three levels (`MESSAGE_TITLE_ELEMENTS`).
  `####` and deeper show their text without the marks.
  The `#` needs a space or a tab after it, CommonMark's rule, so `#general`, `#1` and `\#` stay text (`readHeadingLine` in `@repo/validation`).
  A line underlined with `===` or `---`, which CommonMark also reads as a heading, stays a line of text, `#general` over `---` included (`remarkMessageTitles`).
  `/title`, `/title2` and `/title3` (offered by web's slash palette, and on the phone a command typed and sent) and a Title choice in the composer write the marks ([`integrations.md`](./integrations.md#slash-command-catalog)).
  Wherever a message reads as one plain line (a push, a reply quote, a search hit, a pin or bookmark row), its titles show their words without the `#`s, by `withoutTitleMarkers` in `@repo/validation`, which the push preview and `flattenMessageMarkdown` both read.
  Ask's answers don't render titles; an answer's `##` reads as its text.
  Raw HTML shows as the characters typed.
- **Line breaks show as typed.**
  One newline is one line break, and a blank line (or several) is one blank line.
  A code block and each item of an unwrapped list or quote take their own lines, and a code block is set apart from the text around it by a blank line.
  Both clients take that from `packages/chat-core/src/markdown-flow.ts`, which counts the line endings typed between blocks and writes each break out once ([#2934](https://github.com/pdcarlson/Frapp/issues/2934)).
- **Both clients also link a bare `http(s)` URL**, by `bareUrls` in `packages/chat-core/src/links.ts` through `remarkBareUrls` (#2775, #2862).
  It ends at whitespace, gives back trailing sentence punctuation (`.` `,` `!` `?` and the like) and a closing bracket it didn't open, and wraps when it is long.
  On web a link opens in a new tab, and the desktop app sends it to the default browser (`decideNavigation` in `apps/desktop/src/shared/navigation.ts`), except a link to one of the dashboard's own pages (a path `web-addresses.ts` owns, on the dashboard's origin, relative ones included), which opens in the same window without a prefetch, so the member keeps their place and the desktop app doesn't reload for it (#7609). A same-origin route that is no page, such as `/auth/callback`, stays an ordinary link.
  A URL in code, or in a link's own label, stays as it is.
  A URL is measured on the body as typed, so one holding a `__` or `*` pair (`…/__init__.py`) links as far as it runs, though the parser read the pair as emphasis; what follows it reads as typed, as in plain text.
  The measurement runs through prose and emphasis only, and stops before code, a link or an image.
  A phone has no page to resolve a relative link against, so the phone also requires a scheme (`isOpenableHref`), and each link is also a named accessibility action on the message.

A message whose formatting nests too deep renders as its raw text, exactly as typed, with no formatting.
The limit is 32 levels of the parsed message, counting the paragraph and its text: about 30 block quotes inside one another, or 15 nested list levels, since each list level takes two.
A line that opens more than 32 block quotes or list items is treated the same way before it is parsed, even when it sits inside a code block (a line of only `-` or only `*` markers is a divider and is exempt).
Message bodies are capped by length, not by depth, and a renderer that recursed through thousands of levels would crash for everyone who opens the channel ([#2209](https://github.com/pdcarlson/Frapp/issues/2209)).
Both renderers apply this cap, from `packages/chat-core/src/markdown-depth-cap.ts`.

A message that would take too long to format renders as its raw text too, decided from the text before it is parsed ([#2664](https://github.com/pdcarlson/Frapp/issues/2664)).
Some bodies within the length cap, such as thousands of `*`, `_` or `[` characters, or thousands of lines continuing a quote, took the parser over a second, on the main thread of every member who opened the channel.
The check estimates that cost for each paragraph from its `*`, `_` (not one between two ASCII letters or digits), `]`, `![`, `<!` and `<?` counts, its escapes, entities, code spans and line breaks, and its length.
It also caps the lines from the message's first quote or list line to its end at about 1,000, since a list item can stay open across blank lines.
A paragraph ends at a blank line, or at a bullet or `1.` list item.
It runs high rather than low, so it can over-trigger on long block content: a numbered list of about 70 items that each carry bold, or a code block heavy with `*` or `<?`, renders raw.
Both renderers apply it, from `packages/chat-core/src/markdown-parse-budget.ts`.

**Reactions:**

- Any member in the channel can add emoji reactions to a message.
- Multiple distinct reactions per message.
  Each reaction tracks the count and the list of users who reacted.
- A user can add the same emoji only once per message.
  Adding it again removes the reaction (toggle).
- **Who reacted** ([#6635](https://github.com/frapplive/Frapp/issues/6635), [#6627](https://github.com/frapplive/Frapp/issues/6627); asked by Winston, 2026-12-02 and 2026-12-07, and Shawn, 2026-12-02; as Slack's, Discord's and iMessage's do): on web and on the phone a member can see who reacted with each emoji (the full list below is not built yet on web, which shows the one-line summary: [#7992](https://github.com/frapplive/Frapp/issues/7992)).
  The full list has an All view, then one per emoji with its count; each entry is the member's photo and name, the viewer first as "You", and All shows what each member reacted with.
  A one-line summary reads "Reacted with 👍 by You, Alex Brandt and 3 others" (`reactedByLabel` in `@repo/chat-core/reactors`): the viewer is "You" and first, up to `REACTED_BY_NAMED_MAX` names are listed and the rest counted.
  Both name the chips' own set, after the viewer's block list (`visibleReactions`, then `reactorTabs` in `@repo/chat-core/reactors`), so a blocked member is never named and every count matches its chip.
  Seeing who reacted never takes the place of reacting: a tap on a chip still toggles it, and the message's own actions stay separate (Winston dropped a "See reactions" message action, 2026-12-02).
  It opens even where the member can't react (a read-only channel), a screen reader gets "See who reacted" as an action on each chip and on the message, and it closes when the conversation goes out of view.
  While the member roster is still loading it waits rather than show placeholder names.
  Choosing a member opens their profile, and coming back returns to the list.
- Reactions are rows in `chat_message_actions` whose `action_type` is `reaction:<emoji>` (`REACTION_ACTION_PREFIX` in `@repo/chat-core`), so the table's unique `(message_id, user_id, action_type)` index is what allows one of each emoji per member.
  Clients read them directly under RLS and receive new ones over Realtime.
  The older `message_reactions` table and its `POST|GET /v1/channels/messages/{messageId}/reactions` routes are still served, but no client reads them; retiring them is #879.
- **Hot-path idempotency (`ChatReactionService.recordMessageAction`).**
  Per-user actions on the hot path are written to `chat_message_actions`, deduped by the DB unique index `(message_id, user_id, action_type)`.
  The write is **atomic** — a single insert, with a unique-violation (`23505`) treated as a successful dedup (`deduplicated: true`), never a read-then-insert TOCTOU and never a 5xx.
  Concurrent identical reactions therefore yield exactly one row.

**File and image uploads:**

- Users can attach files to messages.
  Images preview inline and open in an in-app viewer; other files show as downloadable files with their filename and size.
  A member can save a message's photos from its actions too (#7567, asked by Paul, 2026-12-10): Download photo on web and the desktop app, Save to Photos on the phone. Each goes through the same signed URL the viewer's download or save uses; what date a saved photo keeps is [photos.md § Saving to the phone](../photos.md).
- Files are stored in Supabase Storage under `chapters/{chapter_id}/chat/{channel_id}/{message_id}/{filename}`, with a photo's preview copy beside it at `.../{message_id}/preview/preview.jpg` (§ Photo previews).
- Size limit: `MAX_UPLOAD_BYTES` per file ([`content-validation.md` § 3](../../../docs/security/content-validation.md#3-size)), except a video (below).
  Configurable per chapter (admin setting) is specified, not yet implemented.
- Allowed file types: the `document` kind in `@repo/validation`, the same list as chapter documents and Backwork, and the `video` kind, which only chat takes; membership and rationale live in [`content-validation.md`](../../../docs/security/content-validation.md) § Validations Required.
- **Video** (#3478; the owner's picks, 2026-12-07).
  A message can carry a video: mp4, QuickTime or WebM, at most `MAX_VIDEO_UPLOAD_BYTES` (100 MB) and `MAX_VIDEO_SECONDS` (three minutes).
  The storage and the API take one, and today's web chat (and the desktop app, which is that page) sends and plays one; not built yet on the phone (#3478 step 3) or in the new look (#7189). A build from before shows a video as a file.
  - **Sending** (on web, step 2). Picking, pasting and dropping take a video beside files and photos, through one check: over 100 MB is refused before anything else happens. The client then checks that it can actually play the file by loading it (not `canPlayType`, which answers nothing for QuickTime that Chrome plays anyway), reads its length (a recorder's WebM that reports an unending length is sought to its end first), refuses one longer than three minutes, and makes its first frame into a 1280 px JPEG poster with its ThumbHash, the photo pipeline's numbers.
  - **Location data never leaves the device** (the owner's pick, 2026-12-07). Which container a file is comes from its first bytes, never its name or the browser's type, so a renamed MOV is still stripped. Before an MP4 or QuickTime file is uploaded, the client keeps, by allowlist, only what plays the picture and the sound: in the movie `mvhd`, `trak`, `iods` and `mvex`; in a track `tkhd`, `mdia`, `edts`, `tref`, `tapt` and `load`; only video and sound tracks; at the top level the boxes that hold the movie and its fragments. Everything else is renamed `free` and zeroed: `udta`, `meta` and `uuid` boxes (`©xyz`, 3GPP `loci`, Apple's `com.apple.quicktime.location.ISO6709`, make and model, XMP), vendor boxes such as a dashcam's `gps ` index, and every other track (GoPro `gpmd`, Google `camm`, Apple `mebx`, a drone's caption track, timecode), whose samples in `mdat` are zeroed too. No box changes length, so the video and sound are the bytes that were recorded (checked with `framemd5` on MP4 and MOV fixtures, `moov` first and last, with location, device and caption tracks). It fails closed: a file it can't walk, whose `moov` is missing, compressed or over 32 MB, a fragmented file with a track it would have to blank, or an output that still names a location (a scan of every byte for ISO 6709, `location`, `LOCATION` and the XMP GPS keys) is not sent. A WebM is sent as picked after the same scan: a browser's own recording carries no location, and a WebM converted from a phone's video with its `LOCATION` tag is refused. A refused video is reported to Sentry by reason, never with its bytes.
  - The poster is uploaded before the video and is best effort: a video whose poster fails sends without one. The video goes up Storage's resumable route. While it uploads the member sees its first frame, its length and its progress, and removing it stops the upload. Web also sends `size_bytes` for every other chat file, so an oversized one is refused at the mint.
  - **Playing.** Nothing of a video loads until the member presses play, and it plays in place (never autoplay). The player keeps the URL it started with, so a refetched URL never restarts it. When playback errors it asks for fresh URLs once and resumes where it stopped; when that read fails or brings back the same URL, or the fresh one errors too, it falls back to the file. A failed background re-read keeps the attachments already shown. A video offers no separate download beside the player (the player's own menu has one where the browser offers it), as WhatsApp and iMessage do. An imported video with no poster or size holds the same space while it loads and once loaded, and an imported AVI or MKV, which no browser plays, stays a file. A video never opens the image viewer.
  - The upload-url request for a video must give `size_bytes` and `duration_seconds`, and is refused over either limit. Its answer also names the object for Storage's resumable upload (`resumable`: bucket, path and the signature's token), the route a meeting's recording uses, so a large file survives a dropped connection.
  - The size is enforced: the `chat` bucket's `file_size_limit` is 100 MB. **The length is the sender's word.** The API never opens the file, so it can only refuse a client that declares a longer one.
  - A bucket has one size limit, so the bucket no longer holds a photo, a PDF or a preview copy to 25 MB. The API does (`ChatAttachmentService.checkStoredFiles`): the upload-url request refuses a larger declared size, and when a message (or a scheduled message) claims its files, the API reads each stored object's metadata. A file that is not a video must already be uploaded and be at most 25 MB, or the message is refused; it must be uploaded first because a client could otherwise claim the path and upload afterwards. A preview copy that is missing or over 25 MB is dropped from the claim and the file still sends. A claim is a video only when its type is one **and** its storage key ends in a video extension, which the mint wrote after checking it, so a large file cannot be relabelled a video at the claim. The check is not absolute: when Storage cannot be read, or reports no size, the message goes out, so that a Storage fault does not lose a message. The bucket's 100 MB is the limit nothing gets past.
  - A video's first frame is stored where a photo's preview copy is (`.../preview/preview.jpg`), under the same rule: only the path the mint handed out is kept, it is signed for readers as `preview_url`, and it is deleted with its video. `width`, `height` and `thumbhash` carry the video's shape and blur, and `duration_seconds` its length.
  - The message's `metadata.attachment_videos` has one `{width, height, thumbhash, seconds}` per video, so a reader can hold the video's place before the attachments read returns. A video is never an `attachment_photos` entry: older builds reserve a photo's place for each of those.
  - Everything else is a photo's: reports hold it as evidence, deleting the message deletes it, and its URL is a one-hour forced download. Albums and the `has:image` search filter stay image-only.
- Upload flow: client requests signed URL from API, uploads directly to Storage, then sends message with attachment metadata.
- **The trust boundary is the `chat` bucket's `allowed_mime_types`, not the API's check.**
  `ChatAttachmentService.requestChatUploadUrl` validates the extension and MIME against the `document` kind, or the `video` kind for a video, before minting a URL, but a signed upload URL **cannot pin a content type** — the client sets its own `Content-Type` on the PUT, and the API never sees the bytes.
  So the service-layer check gates URL _issuance_ only: it turns a rejection into a readable error rather than a failed PUT, and is not a second line of defence.
  The bucket gates the **declared header, never the bytes**, so a member can store HTML under an `image/png` declaration; it comes back typed `image/png`.
  What keeps that out of a renderer on this surface is the **download** side: `ChatAttachmentService.listMessageAttachments` signs every attachment with `IStorageProvider.getSignedDownloadUrls(..., forceDownload: true)`, which sets `Content-Disposition: attachment` for the whole batch (#1231 — batched into one provider call per bucket rather than one per row;
  the underlying batch API takes this option once for the call, not once per path, so it can no longer carry a per-file _filename_ the way the old single-row `downloadAs` did — web restores the display name client-side via an `<a download>` attribute, which is UX only, not the mitigation).
  **Turning `forceDownload` off — for instance to render image previews inline — removes the mitigation**, so an inline-preview change must re-establish it another way;
  an `<img>` tag is the one exception, since it never executes a response as HTML/script regardless of `Content-Disposition` (`resolveAuthorAvatars` relies on exactly this to leave avatars undisposed, and the image viewer below on the same basis).
  A `<video>` element is under the same rule (#3478): a client hands a video's URL only to a media element, never to a frame, and the URL keeps its forced download, which a media element ignores (checked in Chromium on 2026-12-13, with byte ranges). A video that can't play falls back to the file, which downloads it like any other file.
  Do not relax the bucket list on the belief that something server-side resolves types behind it.
  Measured request/response, and what was deliberately not measured, in `packages/validation/src/upload-allowlists.ts` § What the bucket allowlist actually enforces; see also [`../../../docs/security/content-validation.md`](../../../docs/security/content-validation.md).
- **An attachment is a row, never text in the body.**
  It lands in `chat_message_attachments` (`message_id`, `channel_id`, `bucket`, `storage_path`, `filename`, `content_type`, `byte_size`, `width`, `height`, `thumbhash`, `preview_storage_path`, `duration_seconds`, `external_url`), keyed unique on `(message_id, bucket, storage_path)` — per message, not per object — and cascading from the message.
  The composer sends the uploaded descriptors alongside the body; the server re-derives `channel_id` from the message and re-checks every `storage_path` against the `chapters/{chapter_id}/chat/{channel_id}/` prefix it minted, so a client can claim only objects it was given a URL for.
  Being a row is what links the object back to its message, so it can be shown, listed and cleaned up on delete, and a member can't orphan the file by editing the body.
  `width`/`height` are nullable.
  Since 2026-11-07 a chat photo send fills them from the sender's device (§ Photo previews), so the API took on no image dependency; Discord-import rows and photos sent before then stay null, and #1505 tracks whether to backfill those.
  `byte_size` has the same gap for legacy Discord-import rows specifically (the `20260823121000` backfill recovered `storage_path`/`filename` from message prose but could not recover a size — that requires a storage metadata call a SQL migration must not make);
  `scripts/backfill-chat-attachment-byte-size.mjs` closes it as a re-runnable one-off script (#1231), reading each object's stored size from `IStorageProvider`-equivalent listing metadata rather than downloading it.
- **A message may be nothing but a file.**
  An empty body with at least one attachment is a valid send.
- **Attachments are fetched, not embedded in the message.**
  `GET /v1/channels/{id}/messages/{messageId}/attachments` returns the rows with a one-hour signed download URL each, batched into as few `getSignedDownloadUrls` calls as the attachments' buckets require (#1231) rather than one per row.
  A message list asks for many messages at once: `GET /v1/channels/{id}/messages/attachments?message_ids=<id>,<id>,…` takes up to 50 message ids and answers each one's attachments keyed by its id, in one access check, one read and one signing call (#5667).
  Clients batch every row that mounts together into it and keep each message's own cache entry.
  Its rules are the single route's, applied per message: a message that is deleted, outside this channel or chapter, or from a sender the caller has blocked maps to an empty list rather than a 404.
  It is a `GET` so it counts as a read for the rate limit and stays readable when a chapter's subscription lapses, as the single route does.
  They are a separate read for two reasons that point the same way: every bucket is private so a URL has to be minted per request and cannot be cached with the message, and the message cache is fed partly by Realtime rows, which cannot carry a join.
  `chat_messages.metadata.attachment_count` — a count, never a copy of the data — rides on the row so a client knows whether the call is worth making; without it a file-only message would show as an empty message for everyone except its sender.
- **An image opens in a viewer, not as a download** (#2874).
  An attachment whose declared type is on `isViewableImage`'s raster list (`@repo/chat-core/attachments`: JPEG, PNG, GIF, WebP, BMP) previews inline, and clicking or tapping it opens it large, on both apps (#6450, #7570).
  The viewer shows the image itself, not its filename, which stays its accessible name; it shows who sent it and when, and its place among the message's photos ("2 of 3").
  An image is shown whole, fitted to the screen, and the member can zoom in (pinch, pan and double-tap on the phone; while zoomed a drag pans, and once it fits again a swipe pages, as Apple Photos does).
  The member steps through the message's other images: the arrow keys on web, wrapping at the ends; a sideways swipe on the phone; and Previous photo and Next photo actions for a screen reader, each image read as "Photo 2 of 3".
  Esc, a press outside the image (one that starts and ends there), the close control or Android's back closes it.
  On web focus stays inside while it is open and returns to the image it was showing, when that row is still on the page.
  It opens on the photo's preview and sharpens to the original, and draws the links its row already read, so opening it mints none.
  An image that can't load says "Couldn't load this photo." (`PHOTO_LOAD_FAILED`, `@repo/validation`).
  The member can save the image: on web and the desktop app its download is the same link to the same signed URL a file is, so the download is still forced by the URL's `Content-Disposition`; on the phone Save puts the photo shown in the camera roll ([`../photos.md` § What a member sees and does](../photos.md#what-a-member-sees-and-does), "Saving to the phone"), dated from its message where it records no capture time, and Save to Photos in the message's actions ("Save to your gallery" on Android) saves every photo in the message (#6770).
  The member can also share it through the device's share options, which downloads the image and hands it on; not built yet in the new phone chat, nor zoom there (#7570).
  The shared file keeps the sender's name as its stem, made safe to be one path segment, but its extension comes from the declared type, never from that name (`shareFileName`).
  On iOS the share options include Save to Files and Save Image, which the add-only photo-library purpose string allows since app version 0.17.0 ([#2888](https://github.com/frapplive/Frapp/issues/2888)).
  On Android they list the installed apps that accept an image.
  Both clients close the viewer when its message stops being shown in full (deleted, masked or held by the block list) or when a refetch no longer lists the image; a background refetch that fails keeps the photos and the viewer as they were.
  The viewer holds only which message and image it shows and reads the images through the same attachments query as the row, so a refetch hands it fresh signed URLs; they last an hour.
  Every other attachment stays a file that downloads, including SVG, TIFF and HEIC, and AVIF, which Android can't decode before Android 12.
  - **Why this keeps the trust rule above.**
    The rule is that nothing member-uploaded is ever _served inline as a document_.
    The viewer never navigates to the file or embeds it as a document: it draws the signed URL in an `<img>` (web) or an `Image` (mobile), which decode it as an image or fail, and never run it as HTML or script, whatever its `Content-Disposition` or its real bytes.
    The URL is unchanged and still signed with `forceDownload: true`, so a member who opens it directly, or through the download action, gets a download.
    Mobile's Share hands a downloaded copy to another app, which types a file by its extension, so the extension comes from the declared type and never from the sender's unvalidated `filename`: HTML bytes typed `image/png` under the name `a.html` leave as `a.png`, never as a page.
    The type list is a rendering choice, not a second defence: the bucket gates the declared type and never the bytes, so a lying `image/png` reaches the viewer and shows as a broken image.
- **Sending** an attachment works on both clients.
  A member can attach any `document`-kind file on web and on the phone (not built yet on the phone, where chat takes images only: [#7992](https://github.com/frapplive/Frapp/issues/7992)). On web that is by pasting into the composer (#2246) or dropping it on the conversation: a paste that carries files and no text of its own (a screenshot, a copied image, a file copied in the Finder) goes through the upload path, with its limits and refusals, and any other paste is text, so copying spreadsheet cells pastes the cells, not a picture of them.
  A pasted screenshot the browser calls `image.png` is named `Pasted image <date> at <time>.png`.
  The composer offers Photo and GIF, then Poll, Event and Task (#6450, #6851, #6995, #7037, #7090), from one model on both apps (`plusMenuModel`): a reply or a photo waiting greys Poll, Event and Task, a role without the form's permission doesn't see it, and Event and Task, which have no outbox, are greyed offline with "Reconnect first" while a poll still queues; Photo and GIF are greyed offline with "Reconnect first" too. Each is marked "Draft" while its form keeps one. Event and Task open Calendar's New event and New task ([`events.md` § New event and Edit](../events.md#new-event-form)), which post their card here when the thing can carry one. An event or a task is also held by the chapter's subscription (the paid-write hold, #841), and a write whose answer was lost closes the form and says so, so nobody makes it twice. A form reached by a link with nothing under it opens the conversation instead, and one reached otherwise holds its commit by the same rules. A thread's reply can send a GIF.
  Photo picks images only; a file pasted or dropped still takes the `document` path above, so a PDF dragged in is sent as a file.
  Each photo or file waits beside the draft with its own remove, shows that it is uploading, and one that didn't upload can be tried again; Send waits for them ("Wait for your photos to finish").
  A message carries up to 10 (`CHAT_FILE_LIMIT` in `@repo/chat-core/attachments`); Photo says "Up to 10 photos" once the message is full, and a pick past it keeps the first ones and says so.
  A thread's reply and a new message take no photos: a reply carries none and a new message has no channel to upload to until it is sent.
  Staged files are kept per conversation, so a look at another conversation and back keeps them beside the draft. A file dropped where nothing takes it (the thread beside, a message being edited) is refused rather than opened by the browser.
  After a burst of 4 or more of your own photos in a channel the whole chapter can read that keeps no album, the new look offers **Make an album from these** under the last of them ([`../photos.md` § The offer after a burst](../photos.md#the-offer-after-a-burst), #6462).
  The phone sends photos from the library (#2464), transcoding only a type the allowlist rejects.
  It also takes one with the camera (#6464, Winston, 2026-12-01), offered while the message field is empty (Paul's pick, 2026-12-01, as WhatsApp's) and greyed offline or with the tray full; the system camera's own Retake and Use Photo is the preview. The shot waits for a caption and Send (Paul's pick, 2026-12-01), like a library pick, and uploads the same way, re-encoded as JPEG like every JPEG upload (#6470), so its EXIF, location included, never leaves the phone; only its capture time is written back (2026-12-10, #7567, [architecture § Photo metadata](../../architecture/README.md)). A camera turned off for Frapp in Settings offers Open Settings; one the member just declined says so in the composer hint, as a declined library does. When Android closes Frapp behind the camera (low memory), the shot comes back, unsent, to the channel it was taken for when that chat next opens and the member can still post there (a note Frapp keeps for 30 minutes while the camera is open); no other picker's stranded result is taken.
  **Reading** one works on both: the client lists the files, previewing images inline and opening everything else through the signed URL.
- **The renderer mounts only for a message that has attachments, on both clients.**
  Not merely "does not fetch" — the query hook reaches for the API client context on render, so mounting it for every plain-text row would make the overwhelming majority of messages depend on a context they have never needed.
  `attachment_count` is what decides, and it costs no request to read.
  A deleted message shows none either: the API 404s the list, but the client must not offer the affordance in the first place.
  Nor does either client ask for the files of a row whose `_status` is anything but `confirmed`: that row's id is its `client_message_id`, and the server mints its own, so the read 404s every time (#4095).
  The unsent row shows what it carries from the sender's device (how many files, or the sender's local photos when it holds them); the confirmed row that replaces it fetches under the server id.
- **Photo previews** (owner decision 2026-11-07, option B on <https://claude.ai/artifact/YYsb51eUiKDcQKXKEsaZdC>).
  A photo holds its own shape before a byte of it arrives, blurred until it loads, and the conversation downloads a small copy rather than the original.
  The sending client does all of it, from the bytes it uploads, so the API never decodes an image: it records the photo's upright `width` and `height`;
  a ThumbHash (<https://evanw.github.io/thumbhash/>, at most 25 bytes, base64) of it;
  and, for a JPEG larger than 1280 px on its longest edge, a 1280 px JPEG copy at quality 0.7.
  A GIF gets no copy (the conversation is where it animates), nor does a PNG or WebP (it may be transparent, and a JPEG would fill that in black); both still get a size and a hash.
  The upload-url call takes `with_preview: true` and, for an image, mints a second URL for the copy at `<the original's folder>/preview/preview.jpg`, returned as `preview_upload_url` and `preview_storage_path`.
  The send claims that path, and `validateAttachmentInputs` stores no other, so a copy belongs to exactly one original.
  These fields are display metadata, so a malformed one (a size outside 1 to 20000 px, or one without the other; a hash that is not base64; a preview path the mint did not hand out) is dropped and the photo still sends; a 400 would fail a message over a blur.
  The attachments read signs the copy in the same batch and returns `preview_url` (null when there is none, or it never uploaded).
  Readers show `preview_url` in the conversation, falling back to `download_url` if it fails; the viewer and every download keep the original.
  The phone keeps both copies in its disk cache keyed by the attachment, not the URL (since 0.10.3): a signed URL changes on every fetch, so a URL-keyed cache never hit and every scroll back or channel reopen downloaded each photo again.
  Web leaves caching to the browser, which keys by URL.
  Removing a message deletes each copy with its original, unless another live message still names that original or that copy (`findSharedObjects` checks both columns, and the copy's path is derived from the original's, so a forwarded photo that never named it still takes it);
  a check that cannot be read keeps the copy;
  a report's hold keeps only the original, which is what the officer reviews.
  Deploy order: the API ships before web or a mobile OTA that sends these fields, because an older API's validation refuses a field it does not know; roll them back together.
  Every step is best effort: a photo that cannot be described is sent and shown as before, as is every photo sent before this.
  API: `ChatAttachmentService`, `chatPreviewPathFor`.
  - **Where the shape comes from before the read** (owner decision 2026-11-09, option A on #3879).
    The size and hash live on the attachment rows, which arrive only with the per-message attachments read, so the message carries them too: at send, the API stamps `metadata.attachment_photos` beside `attachment_count`, one `{width, height, thumbhash}` per photo (an `image/` attachment), sized or not, so the count minus the entries is the number of files (`attachmentMetadataOf`).
    A Realtime echo is the bare row, so this is the only way a live arrival can be sized.
    Readers hold each photo's place, with its blur, and each file's place while the read is out.
    So a photo sent since then takes its final size on first paint and the rows above it don't move (the 0-CLS-above-the-composer budget, `spec/ui/resilience/performance-budgets.md`).
    It is display metadata, not a copy of the rows: the order need not match the read's, because a column of photos is as tall in any order.
    It is stamped, cleared and re-stamped with `attachment_count` (a failed attachment write clears both; the dedupe retry re-stamps both), and a masked row, a tombstone and an import carry none.
    Both keys are the server's: a send drops a client's own copies of them from its `metadata`.
    `attachment_videos` (§ File and image uploads, Video) is a third, stamped, cleared, re-stamped and dropped from a client's `metadata` the same way.
    Readers still check what they read (chat-core's `normalizeRow`), because rows stored before that kept a client's metadata verbatim: a count past 10 or more entries than the count reads as no geometry, an edge outside 1 to 20000 px as unsized, and a ThumbHash whose header's own sizes aren't all present (`isDecodableThumbhash` in `@repo/validation`) as no blur, because expo-image's iOS decoder crashes on a short one.
    The API applies the same hash check when it stores a photo.
    A message without it (sent before, or imported) grows once when the read lands, and the conversation keeps the newest message in view through that growth (#3863).
    Unlike the fields above, it needs no deploy order: a client that predates it ignores the field, and a client against an API that predates it finds none and shows as before.
    chat-core: `normalizeRow` (`attachment_photos`).

**Reply threads:**

- A message can be a reply to another message via `reply_to_id`.
  The reply carries a quote of the message it answers.
- This is Discord-style reply-with-quote, not Slack-style nested threads.
  All replies appear in the main channel timeline.
- Replying to a reply references the root message (no deep nesting).
- A reply mentions the author it quotes (#3844, § Mentions).
- Reply is offered where the viewer can post (`can_post`): a quote reply is a post (§ Announcements).
  Both clients decide it with `channelAllowsReplies`, and root-normalize with `replyTargetId`, in `packages/chat-core/src/message-actions.ts`.
  On both apps a member starts a reply from the message, sees which message they are replying to while writing, and can cancel it (#2775).
  Tapping a quote goes to the message it quotes when that message is loaded.

**Message threads (#3785):**

A second shape beside reply-with-quote, which stays exactly as above: **Start thread** on a message opens a side conversation whose replies live apart from the channel timeline.
Decided 2026-11-10 (Paul: "more than happy to set up threads"; the shape is Winston's picks on the [#3785 proposal](https://github.com/pdcarlson/Frapp/issues/3785#issuecomment-6773974957)).
The #489 decision above, that a reply lands in the timeline, still holds for Reply; it does not describe threads.

- **Naming.**
  In product copy the word is "thread".
  In code, "thread" also names a channel's whole conversation (the phone's `chat-thread` route) and a quote-reply ("replied to in-thread" in older text).
  The new feature is always **message thread** in code and docs: the `thread_root_id` column, `chat_thread_follows`, the `thread` channel operation and `/v1/channels/:id/threads/...`.
  The older uses are not renamed in slice 1.
- **Data.**
  A thread reply is an ordinary `chat_messages` row in its parent's channel carrying `thread_root_id`, the parent's id.
  So access, report, block, masking, retention, edit and delete all apply unchanged, and the reply rides the channel's `chat:channel:<id>` Realtime topic: no new topic, no new presence.
  The parent carries its summary (`thread_reply_count`, `thread_last_reply_at`, up to three `thread_recent_sender_ids`, newest first), kept by the `chat_messages_thread_summary` trigger, so the parent's own UPDATE echo tells every open client "3 replies · last reply 5m ago".
  The count is of replies that aren't deleted ([#6504](https://github.com/frapplive/Frapp/issues/6504)): `chat_messages_thread_reply_count_delete` takes a reply off when it is deleted (and puts it back if one is ever undeleted), `chat_messages_thread_reply_count_purge` when a live reply's row is removed, never below 0, so a thread's count shows only replies a member can see, and a parent whose replies are all deleted shows no thread summary.
  It also carries `thread_last_reply`, its newest reply that isn't deleted (id, sender, text cut to 500 characters, kind, attachment count, time), for the thread's preview on its parent ([#4297](https://github.com/pdcarlson/Frapp/issues/4297)).
  The same trigger sets it, and `chat_messages_thread_last_reply` keeps it when that reply is edited, deleted (falling back to the newest reply left, else none) or re-attributed.
  It is the replier's content on the parent's row, so a read that masks withholds it from a viewer who blocked that replier, whoever wrote the parent: it keeps the reply's id, sender and time with `sender_blocked: true` and no words, the way a masked message keeps its place.
  A client carries that verdict onto the parent's next echo while the same replier's reply is still the latest, Unblock re-reads such a parent as it does a masked message, and each client applies its own list to the echo (`threadPreviewVisible`), showing no preview while the list can't clear the replier.
  Threads as child channels (Discord's model) were rejected: a topic and presence per open thread, every channel query learning to skip children, and access copied from the parent.
- **Where.**
  Channels and group DMs, read-only ones included; not 1:1 DMs in slice 1, and never the audit log (`channelAllowsThreads`).
  A thread never nests: its root is always a timeline message, and a reply cannot itself be a root.
  A thread reply cannot also carry `reply_to_id`, and a timeline quote cannot point at a thread reply.
  Deleting the parent leaves its tombstone, and its replies stay reachable from it.
  An imported archive message cannot be a root in slice 1: the import purge hard-deletes imported rows, and the foreign key would take the members' replies with them.
- **Who may reply.**
  A thread write authorizes as the `thread` channel operation (`canAccessChannel`): anyone who can read the channel, except that an archived channel and the audit log refuse it.
  It skips the read-only gate, so any reader may thread under an announcement (below).
- **The timeline skips thread replies.**
  `GET /v1/channels/:id/messages` never returns one, and a client drops one arriving over Realtime from the timeline cache (`realtime-manager.ts`) without moving the reconnect cursor.
  Replies are read with `GET /v1/channels/:id/threads/:rootId/messages`, paged like the timeline (`before`, `since`); `GET /v1/channels/:id/threads/:rootId` returns the parent and the caller's follow.
- **Following.**
  Posting a reply follows its sender; the first reply follows the parent's author; a reply that @mentions a member follows them.
  A member can also follow, mute or unfollow (`PUT .../follow`).
  Auto-follow never undoes a mute or an unfollow: an unfollow keeps the member's row as `unfollowed`, which only their own reply turns back to following.
  Opening a thread moves its read cursor (`POST .../read`) without following it, and sending in one marks it read through your reply.
- **Push.**
  A thread reply pushes its followers only (`following`; never `muted` or `unfollowed`), never more than the channel's level allows them (`decidePush`'s `skip-thread`), except an @mention, which pushes even through a muted thread, as it does through a muted channel.
  A thread reply is never an announcement push, even under an announcement: any reader may write it, so the channel alone would hand every member an URGENT push.
  The push's target carries `threadRootId`; an app that predates threads opens the channel.
  Presence in the channel still skips the push, as for any message; under an announcement too, since a reply is not an announcement push (§ Two presence topics).
- **Unread.**
  A thread reply never counts toward its channel's unread badge or Chat home preview (keeping the 2026-11-07 rule that a busy channel adds nothing).
  A thread reply that @mentions you counts toward the channel's mention tally until you read that thread or the channel, whichever comes later, so a client without thread UI cannot strand a badge (§ Read Receipts).
- **Notifications.**
  Reading a channel clears its timeline pushes from the inbox, not its threads' (`data.target.threadRootId` set); reading a thread clears that thread's.
  On the phone, a channel at zero unread leaves its thread pushes in the tray.
  `GET /v1/channels/:id/threads/followed` lists your followed and muted threads in a channel with how many replies are new (zero when muted), for the parent's new-reply count and the channel's thread count.
- **Typing** inside a thread names the typists (`Paul is typing…`, `Paul and Shawn are typing…`, `Paul, Shawn and Alex are typing…`, then `Several people are typing…`), never the viewer or a member they blocked, through the one typing-label helper (`typingLabel` in `@repo/chat-core/typing-label`) the channel lines use too.
  A thread's typing broadcast rides the channel topic tagged with its root, and the realtime manager keeps it off the channel's own typing line.
- **Starting and opening a thread.**
  **Start thread** is offered on both apps on a message where threads are allowed (above), not on a deleted or imported message.
  Opening a thread keeps its channel within reach, as Discord's and Slack's do: where there is room the channel stays in view with its composer usable beside the thread (#4297, asked by Shawn); otherwise the thread takes the conversation's place and going back returns to the channel with its scroll kept.
  On web Escape closes it; on the phone the platform's back returns to the channel (`spec/ui/mobile/navigation.md` § Going back).
  A reply being typed in a thread survives the thread closing and reopening until it is sent.
- **The thread's title** is the first line of the parent that says anything, flattened as a quote of it reads and cut at 80 characters (`threadTitle` in `@repo/hooks/chat-row-facts`), with the parent's channel, as Discord names a thread by its first message; while the parent is loading, deleted, or from someone the viewer blocked, it reads "Thread" with the channel's name (Paul, 2026-12-10, [#7602](https://github.com/frapplive/Frapp/issues/7602): "the thread should have a title").
- **The parent's thread summary** opens the thread (#4297, after Discord's), and is the same on both apps, in the same words:
  up to three repliers' faces (photo, else initials in their color; `faceOf`), "3 replies", "● 2 new" when the viewer follows the thread and has replies they haven't read, "last reply 5m ago", and the latest reply's preview: its replier, by first name ("You" for the viewer's own, "Member 2f4a1c" for someone who left), and its words, a file-only reply reading as its quote does ("Attachment", "2 attachments").
  Where space is short, the count and "2 new" always show.
  A thread whose latest reply the viewer can't see (blocked, or every reply deleted) shows the summary without a preview.
  "2 new" comes from `GET .../threads/followed`: read only while the timeline holds a parent with replies, again when one of them other than the open thread gains a reply, when the viewer reads a thread, every 5 s while Realtime is down to polling and once on its return, and once a minute for a thread read on another device.
- **Sending in a thread.**
  Thread replies send optimistically, and a failed one stays with Retry and Delete; there is no offline queue for them, so the thread composer disables offline and says why.
  Every write names the thread, so a reply's lands in the thread's cache.
- **Messages in a thread** are full messages, as in the timeline ([#4034](https://github.com/pdcarlson/Frapp/issues/4034)): attachments, cards, reactions, quotes, the edited marker and a blocked member's placeholder, in the channel's display, and the parent is the channel's live copy while the channel holds it.
  The parent heads the thread, and older replies page in as the member scrolls back.
  Both apps offer the same actions on them: the quick reactions, Copy, Edit (the parent's as a post, a reply's as a thread reply, under the channel's edit rules), Delete, Save, Forward (#7667), Report and Block; not Reply, Start thread, Mention or Important.
- **Opening a thread from a push** (on the phone): a thread-reply push, or its row in the notification list, opens the thread with its channel under it, so back returns to the channel and the channel's realtime topic is attached for the thread's live replies and typing ([#4054](https://github.com/pdcarlson/Frapp/issues/4054));
  a chat push tapped inside a thread opens over it rather than replacing it, except a reply in that same thread, whose tap leaves the member where they are.
- **All threads** ([#4960](https://github.com/pdcarlson/Frapp/issues/4960), asked by Shawn, after Slack's Threads view).
  One list of every thread the member follows or muted, in any channel of the chapter they can still read, newest activity first (the latest reply, else the parent), at most the newest 50.
  Following already covers the threads a member started that got a reply, replied in, or was mentioned in (§ Following above), so an unfollowed thread drops off the list, as in Slack.
  Each row shows the conversation, named as that conversation's own header names it (`#name` for a channel, a group or one-to-one by its name or its people), the parent's author and words, the latest reply's first name and words (the parent's `thread_last_reply`, as the thread summary reads it), the reply count and "Muted" for a muted thread.
  A row with replies new to the member (the thread summary's "2 new" count, from one shared database rule, `chat_thread_unread_count`, so the two never disagree;
  zero when muted) reads as unread;
  the count is in the row's accessible name.
  A message from a member the viewer blocked reads as the tombstone, unnamed.
  `GET /v1/threads` serves it: the API reads which chapter channels hold the member's follows, authorizes them before the limit applies, and masks the parents for blocks.
  A member reaches the full list from chat on web and on the phone, and can tell while any thread has new replies (the phone's way in: Paul, 2026-12-14, #7871); a row opens the thread in its channel, waiting for the channel list when the channel is new to the tab.
  The list is re-read when it opens, once a minute, and right after the member reads a thread.
- **Threads in the channel list.**
  Both apps also list a channel's active threads under it ([#5277](https://github.com/frapplive/Frapp/issues/5277), asked by Paul, after Discord's channel list), and under a group DM or a conversation in the direct-messages list, never under a hidden one ([#5300](https://github.com/frapplive/Frapp/issues/5300), asked by Paul, after Discord's desktop sidebar); the full list above still reaches threads past the quiet window.
  The full threads list stays reachable beside it (Paul said go, 2026-11-17, [#5300](https://github.com/frapplive/Frapp/issues/5300)).
  A thread row is the parent's words, as the All threads row's title reads them; it reads unread (no number) while it has new replies, muted while muted, and as the current row while open, and opening it opens the thread with its channel under it, as a thread push's tap does, so back returns to the channel and its topic carries the live replies.
  Active is one rule in `sidebarThreadsByChannel` (`@repo/chat-core/threads`), over the newest 50 the list holds: every thread with new replies, uncapped, then read ones with activity in the last three days (Discord's default auto-archive; Frapp archives nothing), newest first, up to five per channel.
  Because a thread reply never counts toward its channel, the channel list on both apps counts a channel with an unread thread as unread for arranging only (`withUnreadThreadChannels`, `@repo/hooks`): Unread only keeps it and a folded section keeps it in view, while the row's own badge stays the server's.
  The direct-messages list counts a group DM whose thread has new replies the same way, and search results list no thread rows.
  A channel with no active threads lists none under it; a thread that has dropped off is still reachable from its parent's summary.
  A failed read says so, and the member can read it again.
- **No auto-archive.**
  A thread stays open as long as its parent exists.
- **Slices.**
  Slice 1 is the schema, API, push and unread rules above plus thread reading and writing on both apps; this spec section landed with the backend.
  Slice 2: "Also send to #channel", thread results in search; the cross-channel Threads inbox shipped as All threads (above, #4960).
  Slice 3: Discord import as threads.

**Edit and delete:**

- A sender can edit their own messages.
  Edited messages display an "(edited)" indicator, dropped once the message is deleted (`showsEditedMarker`), and store `edited_at` timestamp.
  The original text is not preserved (no edit history in v1).
- **Which messages offer Edit and Delete is decided once for both clients**, in `packages/chat-core/src/message-actions.ts` (#2775).
  Edit is your own plain-text message only: not a card, not an imported row, and not in a channel where you can no longer post, since an edit authorizes as a post (§ Channels → Channel-access enforcement → Posting).
  The server enforces every half: `ChatService.editMessage` checks ownership and the post rule, refuses an imported row with 403 (#2878, § Imported archive messages), and refuses any card with 400 "A card cannot be edited" ([#2863](https://github.com/pdcarlson/Frapp/issues/2863), closed by the form-card PR, #3926), since a card's `content` is the line a push and the channel preview read for it.
  Delete is your own message, a Frapp Intelligence answer you posted (the row is the Frapp sender's; the server wrote who posted it in `payload.asked_by`, #4713), or anyone's with `channels:manage`.
  Neither is offered on a pending, failed or deleted row.
  Editing never loses the member's unsent draft.
  Both apps confirm a delete with the same words, and neither edit nor delete is optimistic: the server's row is the update.
- **An update to a message the loaded window doesn't hold is not merged in.**
  That covers the answer to an edit or delete, and a Realtime UPDATE echo (an edit, pin or soft delete by anyone).
  Spliced in at its `created_at`, an old message would become the cache's oldest row and the older-page read would skip every message between it and the window.
  Nothing in the timeline shows it, and the new look's pins list reads the server's pins, not the window (§ Pinned messages); legacy web's pinned panel lists only the window's pins, so it can't show one either (#2780).
  The next read of its page brings the change (`mergeHeldServerRow` and `holdsServerRow` in `packages/chat-core/src/cache.ts`, #2871).
  A new message (INSERT) always lands.
- A sender can delete their own messages, and the member who posted a Frapp Intelligence answer can delete it (`isAskAnswerPostedBy` in `@repo/validation`, read by the API and both clients).
  Users with `channels:manage` permission can delete any message in channels they manage.
  The permission is resolved **in the message's own chapter, after channel access is confirmed** — holding `channels:manage` in the caller's active chapter grants nothing over a message in another one.
  A channel the officer cannot read (a DM, or a `PRIVATE` channel they are not in) is out of reach of this route; the only way an officer removes a message there is through an open report naming it (§ Report and block → Officer action).
- Edit, delete, pin and unpin all authorize through the same channel-access lookup as reads: a message whose channel does not resolve within the caller's active chapter returns 404, and sender ownership alone is never sufficient (a member removed from a chapter must not keep editing their history there).
- Deleted messages are soft-deleted: content is replaced with "[message deleted]", `is_deleted = true`.
  Attachments for deleted messages are removed from Storage.
  - **A deleted message leaves the conversation** (Paul, 2026-12-01): neither client shows it in a channel, a DM or a message thread, so the messages either side read as if it was never sent, and one sender's run joins up again across it.
    Two places still say it was deleted, because each would otherwise point at nothing: a reply's quote of it reads "[message deleted]" (and does not jump, since there is nothing to jump to), and a message-thread parent with a reply left to read (`thread.last_reply` not null) stays as the placeholder carrying its thread summary, the only way into those replies.
    One rule for both clients: `drawnInConversation` in `packages/chat-core/src/deleted.ts`, applied before the block list classifies a conversation's messages (in a channel and in a message thread's replies), so a deleted message is neither shown nor counted as held.
    A deleted message is not pinned anywhere: the Pinned lists leave it out, and `GET /v1/channels/:id/pins` and the pin cap skip it.
    A jump to one (a Saved row, a link, a push) says "That message was deleted." on both clients rather than paging history for it; an open form on a deleted form card closes; a loaded window that is all deleted messages reads older pages until there is something to show, rather than showing the channel's start.
    Search, the channel's last line and unread counts already skipped deleted messages.
  - **What a delete removes** (#1575): the text (`content`), the card's data (`payload`: an event's name, times and place, a poll's question and options, a task's fields, for every card kind), `metadata` (except an imported row's `discord_import_id`, which its import purge selects on;
    an imported row's `payload` is its Discord archive sidecar, not a card, and keeps only `source` and `author_username`, the handle the import backfills read), any flag, any Activity link indexed from the text, and the attachments' bytes (below).
    The row stays as a tombstone with its id, `kind`, sender, time, pin and thread counts, so a reply's quote, a thread parent's summary and the counts can still read it; it shows only as a thread parent with replies left (above).
    Every API read serves a deleted message this way whatever the row holds (`redactDeletedMessage`, applied by the shared reader `maskBlockedMessages` and by the unpin, delete and send-retry answers), and the Realtime UPDATE echo of the delete carries the cleared row.
    A deleted message takes no further writes that could carry its data again: no edit, flag, pin, reaction, vote or card response, and a poll close that lands after the delete writes nothing.
  - **What it does not remove:** reactions and card responses (`chat_message_actions`: who reacted, and which option id each member voted, with the options' text gone), `mentions` (member ids), replies (each its own message, deleted on its own), a report's snapshot of the message, which is the officer's evidence (§ Report and block), and a push already delivered to a phone while the phone app stays closed: a push can't be recalled.
  - **The phone takes its push out of the tray** ([#4470](https://github.com/pdcarlson/Frapp/issues/4470)), matched by the push's `messageId` only, never by its channel, when the app learns of the delete: live while it is open, from the realtime inbox's UPDATE with `is_deleted`; when the member loads that conversation and it holds the deleted message; and at launch and each return from the background, once signed in with a chapter, when the phone asks `POST /v1/channels/messages/deleted` about the `messageId`s of the single-message chat pushes still in its tray, and on Android every earlier message a stacked conversation entry shows ([#7079](https://github.com/frapplive/Frapp/issues/7079)), and takes out the ones it answers (a stacked entry goes whole) ([#5154](https://github.com/frapplive/Frapp/issues/5154)). The phone asks per chapter, each push's own (`chapterId` in its data, sent as `x-chapter-id`; the active one for a push without it), at most `MAX_DELETED_MESSAGE_IDS_PER_REQUEST` (`@repo/validation`) ids a request. The route answers only for messages in channels the caller reads now in that chapter, an archived group DM included; a message in a channel they can't read, still live, or unknown is left out of the answer, so it tells them nothing about a message they couldn't open. It changes nothing, so a locked chapter's members get it too (`@SubscriptionExempt()`). A reminder's push is not matched, since its row isn't always tied to the message (§ Reminders (personal)). A delete made while the app is closed leaves the push until the app next comes forward signed in, or later where that check fails (offline, a chapter the member has left); a silent push that would reach a closed app needs a native build and is not built.
  - **Notifications go with it** ([#4418](https://github.com/pdcarlson/Frapp/issues/4418), Paul 2026-11-12): every recipient's in-app notification row that quotes the message (`notifications.chat_message_id`, set on a single-message chat push) is deleted in the same statement as the soft delete, by the trigger `chat_messages_forget_notifications`, whoever deleted it.
    A row the push worker writes for a message deleted meanwhile is dropped on insert, and that recipient gets no push.
    A hard delete (a channel delete, the import purge) cascades.
    A burst bundle ("3 new messages") quotes no message and stays.
    Rows written before this change reached an environment carry no message id and are not matched, so deleting their message leaves their text.
    An **edit** rewrites those rows' body to the new text for members who can still read the channel (`NotificationService.rewriteChatMessagePreview`; a row kept by someone who has since lost access keeps what they were sent), best-effort: a failed rewrite never fails the edit.
    A row the push worker writes after the edit takes the edited text from the database on insert.
  - **Rows deleted before #1575 still hold their `payload`** until the cleanup migration `20261112060000_clear_deleted_message_payloads.sql` runs, which waits on Paul's approval as a data deletion.
    The API never serves it, but a member who can read the channel can still read it straight from `chat_messages` under its read policy (`chat_messages_select`, which does not filter `is_deleted`), and an unpin of such a row sends it in the Realtime UPDATE echo.
    Remove this bullet once the migration has run on production.
  - The purge runs **after** the row is flagged, and is best-effort: flagging the message stops the API minting _new_ download URLs (`GET /v1/channels/:id/messages/:messageId/attachments` 404s a deleted message, and the batched `GET /v1/channels/:id/messages/attachments` answers it with no files).
    A signed URL issued **before** the delete stays valid for the rest of its hour-long TTL regardless — deletion of the bytes is what ends that, and the purge is best-effort, so a Storage failure leaves the object readable to anyone already holding a URL.
    Failures are logged per bucket and never roll back the delete or fail the request.
  - **An object still referenced by an undeleted message is kept.**
    `chat_message_attachments` is unique on `(message_id, bucket, storage_path)` — per message, not per object — so two messages may point at one object: the Discord importer maps every reference to a deduplicated export file onto the same object, and the send-time check validates only the channel prefix, so a client can claim a path another message already uses.
    Only rows of **undeleted** messages count, or two deleted messages would spare each other's object forever.
  - The check covers other chat _attachments_ only.
    `chat_messages.author_avatar_path` and `discord_import_files.storage_path` can resolve to the same imported object and are not consulted.
  - **An object a report holds is kept too**, until the report resolves and releases it (§ Report and block → Report, #2481).
    Unlike a shared object, nothing in chat shows it any more and no new URL is minted for it except through the report, for the officers reviewing it.
    A URL a reader was handed before the delete keeps working until it expires, as the bullet above says; for a held object nothing cuts that short.
  - The attachment **rows** are not deleted.
    They disappear only with the message itself via `ON DELETE CASCADE`; keeping them is what lets the reference check above stay correct, and the read path already refuses them for a deleted message.

**Message links** (#3723): a message's link is `https://app.frapp.live/chat?channel=<id>&message=<id>` (`packages/validation/src/message-link.ts`, on the build's dashboard origin).
A member can copy a channel message's link on web and on the phone, as on Discord; never a thread reply's, whose link would open on a timeline it isn't in (`canCopyLink` in `packages/chat-core/src/message-menu.ts`). A link that does name a thread reply carries its `thread=`, so it opens in its thread.
The web opens it on the message (the same `?channel=`/`?message=` link a notification or a search hit uses; [`../notifications.md`](../notifications.md) § Deep Linking).
The phone opens a link to its own build's dashboard in place when it's tapped inside a message, through the shared address table ([`../../ui/mobile/navigation.md` § Deep links](../../ui/mobile/navigation.md#deep-links), #6050): a `/chat` link or a channel-only link opens its channel, replacing an open channel rather than stacking a second, and a thread link opens the thread over its channel. A proof link on a task keeps opening in the browser.
The app doesn't claim the https path as a universal or App Link yet, so a link opened from another app goes to the web on every phone (#6185); `frapp://chat?…` opens it in the app.
Reading the message still needs access to its channel.

**Pinned messages (chapter-elevated):**

- Users with `channels:manage` permission can pin messages in a channel, and pin and unpin from the message on both apps (#3723).
- Anyone who can see the channel can open its pinned messages, newest pin first.
  That list reads `GET /v1/channels/{id}/pins`, not the loaded window, so an old pin is listed, on both apps in the new look (legacy web's panel lists only the loaded pins: #2780).
- A channel can have up to 50 pinned messages.
  Pinning a 51st requires unpinning an older one.
- Pinning a message sets `is_pinned = true`, `pinned_at` and, since #6449, `pinned_by` (the member who pinned it) on the message; unpinning clears all three.
  A pin made before `pinned_by` existed keeps it null, and a list that names the pinner shows such a pin without one.
  A pin is chapter state, which a block counts rather than hides ([§ What a block does and does not hide](#what-a-block-does-and-does-not-hide)): a message a blocked member pinned stays pinned for the blocker, and the server withholds that pinner's id (`pinned_by: null`) on the reads that mask (the timeline, pins, search, a thread), as it does a flagger's ([§ Message flags](#message-flags)).
  As with the flagger, the Realtime echo and the answer to a pin, unpin or edit carry the raw `pinned_by`, so a client applies its own block list to the name before it shows one.
- Pin is the **chapter-public** elevation: the message becomes durable and prominent for everyone who can see the channel.
  Pinning is the right answer for chapter-wide important content.

**Bookmarks (personal):**

- Any member can bookmark any message they can see.
  Bookmarks are **private to the bookmarker** — no one else (not even channel admins) can see who bookmarked what.
- Bookmarked messages appear in a personal list, Saved, scoped per chapter.
- On both apps a member saves a message or removes it from Saved from the message, in a channel and in a message thread (root and replies), and opens their Saved list from chat (#3723); on the phone Saved and Threads are reached from chat's home and a channel's Links from its details (Paul, 2026-12-14, #7871).
  A row opens its message in its channel, or in its thread at the reply when it is a reply (`GET /v1/bookmarks` carries `thread_root_id` for that); a jump that can't reach it says why; a message from a member the viewer blocked reads as the tombstone and still opens; a row whose channel the viewer can no longer read does not open; and a member can remove any row from Saved.
- A bookmark does not affect the underlying message's lifecycle.
  If the original message is deleted, the bookmark surfaces a "[message deleted]" placeholder.
- Bookmarks are the right answer for "I want to remember this myself" without elevating to chapter-wide visibility.

**How the privacy is enforced (#462).**
Bookmarks live in their own `chat_message_bookmarks` table, unique on `(user_id, message_id)` — not as state on the message, because a bookmark is a fact about a _(viewer, message)_ pair rather than about the message.
Three things make "not even a channel admin can see who bookmarked what" structural rather than a matter of review, and all three have to hold:

- **No route accepts a caller-supplied user id.**
  `ChatBookmarkController` derives the owner from `@CurrentUser('id')` on every route, so there is no parameter to escalate through.
- **`IChatMessageBookmarkRepository` offers no by-message query.**
  There is deliberately no "who bookmarked this" and no count, so the question cannot be asked.
  Adding one is what would quietly make this section false.
- **The table enables RLS with zero policies**, like `channel_read_receipts` and `message_reactions`, so there is no client-reachable read path at all.
  That is not a missing policy — it is the guarantee.
- **`user_id` is stripped in the repository**, by `stripBookmarkRow`, mirroring `stripAttachmentRow`.
  Note _where_: this API registers no `ClassSerializerInterceptor`, so a `@ApiOkResponse` DTO is documentation and does not filter anything off the wire: a DTO that omits a field does not keep it off the response.
  A response-shape guarantee in this codebase has to be enforced by the code that builds the response.
- **Account deletion purges the rows.**
  `anonymize_user` deletes them explicitly, like every sibling per-user table.
  The FK's `on delete cascade` is _not_ the mechanism and never fires: deletion tombstones the `users` row rather than deleting it, so a cascade from `users(id)` is unreachable.

`channels:manage` grants nothing here: a moderator can pin, delete and moderate a message and still cannot learn that anyone saved it.
That asymmetry with pin is the point.

Bookmarking authorizes the message at **`read`**, not `post` — a bookmark authors nothing in the channel, so an announcement in a read-only channel (which is exactly the kind of message members want to keep) stays bookmarkable.
Both write routes are idempotent, so a double-tap or an offline retry is a no-op.

**Losing access to a channel redacts the message, but never removes the bookmark and never blocks removing it.**
The list re-checks channel access on every read, because the query re-reads `chat_messages` live — it returns the message as it is _now_, so without the check a member who left `#exec` would keep receiving edits made after they left.
What they get instead is their own row with the message blanked (`message_available: false`), which does not open but can still be removed — Saved is the only place such a row can be cleared, since the message itself is reachable only from a channel the member can open.

The redaction is built as an **allowlist**: the redacted message is constructed from the three fields that cannot carry a post-revocation signal — the message's `id`, `channel_id` and `created_at`, all fixed at save time — and everything else the endpoint serves is replaced.
A denylist would serve any newly added column to a member who had lost access, with nothing failing.

The endpoint's message projection is a short list of named fields, not the whole row, and that is a disclosure control rather than a size optimization: serving the full row would ship any column a delete didn't clear on an endpoint whose declared type says the message reads `[message deleted]`, as a deleted poll or event card's `payload` once did (#1575).
Three places spell that list — `BOOKMARK_MESSAGE_COLUMNS`, `BookmarkedMessageDto`, and the `BookmarkedMessage` entity — and they must stay in step. A reminder's message reads the same list plus `metadata` (`REMINDER_MESSAGE_COLUMNS`), and Activity's `activity_member_reads` spells that in SQL, so a change to the list changes it there too.
The one read of `metadata` is `gif:metadata->gif`, which the repository turns into `has_gif` (#4657) and never serves.
Two things follow, and both are load-bearing:

- **Un-bookmarking does not authorize the message.**
  It cannot: the row exists precisely because access was lost, so authorizing would make a member's own bookmark permanently undeletable.
  The delete is scoped by `(user_id, message_id, chapter_id)` and always answers 204.
- **An archived Group DM is not a revocation.**
  Archiving freezes posting, not reading, so the access check passes `includeArchived` — otherwise a bookmark in an archived Group DM would be redacted while the member can still open the channel.

The deletion rule above is load-bearing on an implementation detail worth stating: `deleteMessage` soft-deletes, rewriting `content` to `[message deleted]` and keeping the row, so the placeholder _is_ the message's own content.
The bookmarks query therefore must **not** filter `is_deleted` — adding that filter would make the bookmark vanish, the opposite of this rule.

**Forward (#4864, step 4 of #3723):**

Discord, Slack and WhatsApp all let a member pass a message on to another conversation.
Discord's long-press Forward adds an optional message and posts a quote card marked "Forwarded".
Slack's Share message names the author and the channel it came from.
WhatsApp marks the copy "Forwarded".

- **Where.**
  Forward is offered on web and the phone on a message, the viewer's own included, in a conversation and in a message thread (the thread's first message and every reply, #7667); one shared rule places it among a message's actions on both apps (`messageMenuRows`' `forwardIn`).
- **Pick, then go** (Shawn, 2026-12-01, [#6524](https://github.com/frapplive/Frapp/issues/6524), the way Telegram and WhatsApp work; built in the new chat on web in #6524 and on the phone in #7028).
  Forward asks only where: a search over the viewer's channels and direct messages, offering only those whose `can_post` isn't false (the current one included) and leaving out hidden DMs and the audit log (`@repo/hooks/forward-destinations`; the list's state, pending, failed with a retry or empty and with which line, is one hook, `@repo/hooks/use-forward-destinations`).
  Picking one is the commit: that conversation opens with the message waiting above its composer, named by its author and one line of it (`forwardTargetLine`), with a remove. Picking the conversation the message is in, or a thread's own channel, stages it there.
  The member's note is the composer's own text, with every composer rule, so `@` works as in any message and a person picked is sent as `mention_picks`; a draft already waiting in that conversation becomes the note. Send forwards the two together, and it may go with no note, so staging a forward doesn't raise the phone's keyboard.
  A forward carries no photos, GIF or card, so the composer offers none while one waits.
  Removing it, Escape, or leaving the conversation forwards nothing: the message is held in memory for the moment between the picker and the conversation (`@repo/chat-core/staged-forward`), one at a time, and any other conversation opening lets it go; a forward the picked conversation never took (it didn't load) is let go when the member comes back to the first.
  While the forward is on its way the note and the remove wait for its answer, so a remove pressed then never looks like a cancel the request didn't hear. When it lands the message joins the timeline at once and the member is told Forwarded.
  A note over a message's limit is held with the API's own too-long line before anything is sent.
  A forward that fails stays waiting with its note, with why in the picker's own words (`forwardFailureBody`); Send again reuses its idempotency key until the note changes. Offline it is held with a line saying so, since a forward has no outbox.
  The words, the destinations, the staged message, its one line, whether its author is named and the key rule are shared (`@repo/validation`, `@repo/hooks/forward-destinations`, `@repo/chat-core/forward`, `staged-forward`); each app shows the picker and the staged message and sends with its own code, so a change to one is made in both.
  The legacy app, until the cutover's flip, forwards from a picker with an optional comment instead (#4864), whose `@` picks are sent as `mention_picks` (#4907, #6525).
- **What is sent.**
  `POST /v1/channels/messages/{messageId}/forward` with `channel_id`, an optional `content`, the comment's `mention_picks` and an optional `role_picks` (§ Role mentions) creates one ordinary text message in the destination, sent by the forwarder.
  Its `content` is the comment (the note), which may be empty, and its `forwarded_from` is a snapshot of the original: `message_id`, `channel_id`, `sender_id`, `author_name`, `content`, `gif`, `attachment_count`, `created_at` and `deleted`.
  The new message notifies, resolves `@` mentions in the comment and counts as unread like any post.
  Its push reads `Forwarded: <text>` when there is no comment.
- **A copy, not a link.**
  People in the destination may not be able to read the source channel, so the card reads from the snapshot, never from a live lookup.
  It names the source channel only when the viewer's own channel list holds it, so a private channel's name never reaches anyone outside it.
  Edits to the original don't change the copy, as on Discord.
- **Access.**
  The caller must be able to read the original (`assertMessageAccess`: 404 for a message that doesn't exist or is in another chapter, 403 for one in a channel the caller can't read) and post in the destination (`assertChannelAccess(..., 'post')`, 403 or 404).
  That second check covers archived channels, the audit log and the who-can-post list.
- **What can be forwarded.**
  A confirmed, undeleted text message, including a GIF or one with attachments.
  Cards and deleted messages are refused with a 400.
  Attachments aren't copied, because their storage stays with the original, so the card says `1 attachment` or `N attachments`.
  A forward of a forward with no comment passes the inner snapshot on, so cards never nest.
- **The copy follows the original's deletion.**
  When the original is deleted, a trigger blanks every forward's snapshot down to its `message_id`, `channel_id`, `created_at` and `deleted: true`, and the card reads Original message was deleted.
  The same trigger deletes the in-app notifications of a forward that has no comment, since their text quotes the original (a forward with a comment quotes only the comment).
  A forward still in flight when the original goes is stored blank by a before-insert check, and its notifications are not written.
  That keeps the rule below true: a forward is not a third path to durable content.
  Account deletion rewrites a snapshot's `author_name` to "Deleted User" ([`data-retention.md`](../data-retention.md)).
- **Masking.**
  A viewer who blocked the original's author sees the snapshot masked, as they would the author's own message (§ The masking contract).
  A deleted forward loses its snapshot along with its content.
- **Saved.**
  `GET /v1/bookmarks` serves a saved forward's snapshot (`forwarded_from`), so one with no comment previews in Saved as Chat home does ("Forwarded: <text>").
  It is masked when the viewer blocked the original's author, dropped when they blocked the forwarder, and dropped from a row whose channel the viewer can no longer read (§ Bookmarks (personal)) (#4875).
- **Search matches the comment only.**
  `content_search` is built from the forward's own `content`, never the snapshot.
  The snapshot is the original author's words, masked per viewer, so a hit on it would show a member who blocked that author a result for text their card hides; and a search of the source channel already finds the original for anyone who can read it (#4875).
- **Editing.**
  The forwarder can edit the comment, but not to empty: an edit needs some text, as on any message, because the edit re-resolves mentions and rewrites the forward's notifications from the comment.
  To drop a comment, delete the forward and forward again (#4875).
- **Analytics.**
  Each forward records `message-forwarded` ([`observability.md`](../observability.md)).

**Reminders (personal)** (#4957, Shawn, 2026-11-13):

- "Remind me about this" on a message, as Slack's message menu has it, among a message's actions on both apps.
  It offers Slack's presets (in 20 minutes, in 1 hour, in 3 hours, tomorrow, next week; tomorrow and next week land at 9:00 AM in the member's own time zone, next week on Monday) and a custom date and time (`MESSAGE_REMINDER_PRESETS` in `@repo/hooks`).
- **Private to the member,** held up exactly as bookmarks are (above): its own `chat_message_reminders` table with RLS on and no policies, no route that takes a user id, and no by-message query.
  Any member can set one on any message they can read (authorized at `read`, as a bookmark is), including in a read-only channel.
- **One reminder per member per message.**
  Setting it again moves it (`PUT /v1/reminders/messages/:messageId` with `remind_at`, from now to 365 days ahead), and a reminder that already went off goes off again at the new time: that is Activity's snooze.
  `DELETE` on the same path clears it (Done), always 204, and like un-Save it does not check the channel, so a member who lost the channel can still clear their own row.
- **At the time,** a minute sweep (`ChatReminderSweepService`, every replica, each row claimed with a compare-and-set on its time) sends a push and an in-app notification titled "Reminder" that quotes the message as a chat push does, tied to the message (`chat_message_id`), so it opens chat at that message and a delete of the message removes it.
  It is sent under category `reminder`, which no notification switch silences (the member asked for it); quiet hours still make it silent.
  No push goes out for a message in a channel the member can no longer read, a blocked author's message is not quoted (and its in-app row is withheld as that author's chat is), and a deleted one says it was deleted.
  What the push and row carry is [`../notifications.md` § Deep Linking](../notifications.md#deep-linking).
- **On Activity,** the member's reminders, due and waiting, are rows in To do on the day each is for (#5779) until they clear them ([`../activity.md` § Reminders](../activity.md#reminders) owns which and how many).
- **Not a bookmark with a due time.**
  The issue asked whether it should be; it is not, because Save is one idempotent row per (member, message) that un-Save deletes: folded together, un-Save would cancel a reminder and every reminder would sit in Saved.
  A reminder touches the message's lifecycle no more than a bookmark does.
- **Account deletion** deletes the member's reminders in `anonymize_user`, beside their bookmarks.

**No sender-extend on ephemerality.**
Senders cannot extend the lifetime of their own message past channel retention rules.
The two ways content becomes durable are a chapter-elevated **pin** (visible to everyone who can see the channel) or a **bookmark** (private to the bookmarker).
This keeps ephemerality real — there's no third path that lets a sender unilaterally make their own content stick around.

**Typing indicators:**

- When a user starts typing in a channel, a lightweight ephemeral event is broadcast to other channel members via Supabase Realtime Broadcast (not persisted).
- Names the typists, as Discord does and as the thread line does: `Paul is typing…`, `Paul and Shawn are typing…`, `Paul, Shawn and Alex are typing…`, then `Several people are typing…` (`typingLabel` in `@repo/chat-core/typing-label`).
  A typist a loaded roster doesn't hold yet is left off the line, never shown as `Someone`, and so is not counted toward `Several people`;
  one the roster holds with no name set reads as `Member 2f4a1c`, as above their messages, and so does every typist while no roster read has landed (`typistLabelFor`).
  On meeting a typist or a message author it doesn't hold (someone who joined after it loaded), each chat surface (the channel, and the thread, whose replies the channel's cache doesn't hold) re-reads the roster, once per id per chapter across the app, again only if that re-read failed (`useRosterCatchUp` in `@repo/hooks`), so they are named a moment later on the line and above their messages (2026-11-12, #4493).
  A member the viewer has blocked never counts toward it (§ What a block does and does not hide).
- Someone starting or stopping typing never moves the timeline or the composer.
- A sender broadcasts at most once every 3 seconds while typing, and never for an empty box: clearing the composer after a send, or erasing the last character, is not typing.
  A typist expires 4 seconds after their last broadcast, and the indicator catches up on the next sweep of expired typists, which runs every 1.5 seconds, so it clears 4 to 5.5 seconds after that broadcast.
  A message from a typist ends their typing at once, in the channel or the thread it lands in, so the line never says someone is typing under the message they just sent;
  the viewer's own message also resets their 3-second throttle, so starting the next message is announced straight away (`packages/chat-core/src/realtime-manager.ts`).
- The viewer's own typing never counts, including typing from another of the viewer's devices, whose broadcasts do arrive.

**Member list** (web and mobile, [#3536](https://github.com/pdcarlson/Frapp/issues/3536)):

- A channel's member list shows everyone who can read it, by the same rule that admits a read: the whole chapter for a public channel, the holders of a required permission (or the wildcard) for a role-gated one, and `member_ids` for a private channel or group DM.
  A 1:1 DM shows no list.
  Only a member who can read the channel can ask for its list (`GET /v1/channels/{id}/members`).
- Grouped by tier, the chapter's tiers top down (Cabinet, then the chairs, and so on), each reader under the highest tier any of their roles is in; inside a tier, readers in title order (the President first, then the rest of the tier's roles in the order the Roles page lists them), then names A to Z (`groupChannelMembersByTier` in `@repo/hooks`, shared by web and mobile).
  Readers with no role in any tier come last, under **Members** (**Everyone else** when a tier already has that name).
  A role outside the tiers, such as one imported from Discord, never outranks the President, and a tier is one group, not a group per office (Paul, 2026-11-20).
  A member's **title** is their highest-ranked office by one rank everywhere ([`rbac.md` § Rank](../rbac.md#rank), `officeTitle` in `@repo/validation`, #7635): the wildcard role first, then tier position, then the role's order inside its tier, then name, counting offices only (§ Rank says which roles are). It is shown with the name, alongside any custom status line, and is left out when they hold no office or it only repeats the group heading. The same rank picks a member's name color and the Directory's role line.
  Grouping doesn't wait on presence: tiers are known with the first read, so no name moves when presence arrives.
  Presence changes only how a member's status shows: an offline member keeps their place (Paul and Shawn, 2026-11-20: never a separate Offline group).
  Anyone not Online (Idle, Do Not Disturb, Offline) reads as away, and a screen reader hears their status with the name ([`frapp-ui.md` § Face](../../ui/design-system/frapp-ui.md#face), #6680).
  Names take the member's role color, as in the timeline.
  An API that sends no `tier_id` gets one "Members" list in rank order instead; app builds from before the tiers still group by `role_id`/`role_name`, which the API ranks the same way.
- Past 12 readers the list can be searched: every typed word must start a word of the name (split on spaces, hyphens, apostrophes and periods), ignoring case and accents.
  No match reads "No one named “…”".
- Both apps offer the list on every channel but a 1:1 DM, with the same groups, search, presence, offline fade and custom status line; the member profile shows the member's presence and custom line too (#3917).
- A row opens that member's profile on both apps ([#3726](https://github.com/pdcarlson/Frapp/issues/3726)), as § Opening a member's profile says.

**Online/offline presence:**

- Member online status is tracked via Supabase Realtime Presence.
- No liveness heartbeat: an entry lasts as long as its connection (below).
  Web re-publishes activity at most every ~30 seconds, the phone every 2 minutes while open.
- Online status shows in the channel member list, the Directory (`/members`) and the member profile, on web and the phone (#3917). It is meant to show in DM conversations too; the DM view doesn't show it yet.
- Statuses: Online, Idle (app open but inactive for >5 minutes), Offline, plus the two a member can pick (#3845): Do Not Disturb, and Invisible, which everyone else sees as Offline. § Member-set status below.

**Two presence topics, deliberately.**
They answer different questions and must not be merged:

| Topic                          | Scope                                  | Read by                                                                                                                                                                                                      |
| ------------------------------ | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `chat:channel:<channelId>`     | Who has _this channel_ open            | The push worker, via service role, to suppress pushes to members already looking (ADR-10), except in an announcements channel                                                                                |
| `presence:chapter:<chapterId>` | Who is present in the _chapter_ at all | The Directory, Chat's member list and the member profile on both apps, and the API's `ChapterPresenceReader` for `@here` (§ Role mentions; one service-role join per read, same config as the push worker's) |

The chat topic's channel config and its `{ userId, ts }` payload are a cross-service contract pinned by `packages/chat-core/src/presence-contract.spec.ts`.
Re-keying it or widening its payload silently disables push suppression, so a surface needing chapter-wide presence takes the second topic rather than extending the first.
Any reader of a channel may publish on its topic, and the server does not check the `userId` a client puts in its payload, so presence can't prove who is looking. It still quiets every push except a timeline post in an announcements channel (`isAnnouncementChannel`), whatever the post's kind (`decidePush`, 2026-11-17). Elsewhere a forged entry quiets its target's pushes in that channel only while the forger stays joined, and the readers it spares are the reason presence exists (ADR-04); in an announcements channel it could silence the chapter's URGENT push, and announcements are rare enough that a reader who has the channel open loses little by also getting one. @mentions keep the skip on purpose: `@here`, `@everyone`, role mentions and reply pings would otherwise push everyone already reading the channel.

Both are **private** Realtime channels since 2026-09-06 (#1552, migration `20260906203000`), each behind its own predicate on `realtime.messages`: `presence:chapter:<chapterId>` admits any member of the chapter (`realtime_can_read_chapter_scope`);
`chat:channel:<channelId>` admits exactly the members who may read that channel (`can_read_chat_channel` — PUBLIC to the chapter, PRIVATE/DM/GROUP_DM to `member_ids`, ROLE_GATED by permission, and in every case only to a member holding `members:view`, which every chat route requires (2026-11-19) — the same predicate `can_read_chat_message` now delegates to), so who is present in a DM is not visible chapter-wide.
Joining, `track()` and, on the chat topic, the typing `send()` are all gated; `postgres_changes` bound to the chat channel still deliver.
The push worker joins the chat topic privately with the same config, because private and public are separate rooms — a worker left public would see an empty roster and suppress nothing.
It adds `presence.enabled: true`, because realtime-js asks the server for the roster only for a channel that sets it or listens for presence; without it the worker's roster is always empty (#2974).
The clients don't need the flag to `track()`.
An anon-key holder can neither read either roster nor publish to it.
Presence still stays **advisory** and must never be an input to an authorization decision: a member who may read a channel can still publish an entry naming another member, because Realtime policies see the topic and the message extension, not the presence payload.
What each topic exposes is [`docs/security/authorization-model.md`](../../../docs/security/authorization-model.md) § "The policies that do exist".

**`ts` is last activity, not last publish** — this is what makes Idle reachable.
If every publish stamped the current time, `ts` could never age past the 5-minute threshold and every present member would read Online forever.
Instead a re-publish carries the _unchanged_ activity timestamp, and the two signals split the three states: presence membership answers Online-vs-Offline, and `ts` answers Online-vs-Idle.
Activity is approximated from throttled pointer, key, scroll and focus events plus `visibilitychange` — the browser cannot observe attention directly, and the throttle floor is the ~30s cadence, so the worst-case error is one interval against a five-minute window.
A `visibilitychange` to _hidden_ does not count as activity; treating it as such would reset the idle clock at the moment a member walks away.
**On the phone the foreground is the activity** (#3917): the phone has no app-wide touch listener, and the OS locks an untouched phone, which backgrounds the app.
So the return to the foreground stamps activity, and a phone in the foreground re-stamps it every 2 minutes (`FOREGROUND_REFRESH_MS`), so a member reading for longer than five minutes doesn't cross into Idle.
A member who turns auto-lock off and walks away reads Online, as on Slack's and Discord's phone apps.

**Nothing expires a presence entry.**
Supabase Realtime presence is connection-scoped — there is no TTL and no reaper — so an entry goes away when the channel or socket tears down, not when a client stops publishing.
There is therefore no liveness heartbeat to maintain: publishing happens on join, on every re-join (which is what restores a member after a drop), and when activity genuinely advances.
A periodic re-publish of an unchanged payload would broadcast a diff to every subscriber and buy nothing.

**Presence is published from the app shell, not from the screen that displays it.**
A member is present because the app is open, not because they are looking at the Directory — so the tracking half runs for every dashboard route.
Scoping it to the reading screen would make the dot mean "has the Directory open" and render everyone in Chat as Offline.
Both apps run one hook, `@repo/hooks/use-chapter-presence`, each binding its own client and activity source.

**On the phone** (#3917) the hook runs once, app-wide, and holds exactly one extra Realtime channel on the socket chat already keeps open.
It holds it only while the app is in the foreground (`inactive`, the app switcher, still counts).
**Switching away** first publishes the member's entry with `away: true`, which reads **Idle**, then, 1.5 seconds later (`AWAY_RELEASE_DELAY_MS`), releases the topic through the shared `releaseTopic`, which takes the entry off it.
Every member who saw that away entry keeps them Idle for **five minutes** after it leaves (`AWAY_GRACE_MS`, Shawn, 2026-11-11, #3917: people pop into another app and come back), then Offline; coming back inside that time re-joins and reads Online again.
A picked status holds through the grace and wins over away: a DND member who switches away reads DND, not Idle, until it ends.
An entry that isn't away beats an away one for the same member, so a member active in a web tab while their phone says away reads Online.
Two limits, accepted: a member who opens the app after the leave never saw it, so reads that member Offline; and if the OS freezes the app before the away publish goes out, the member goes straight to Offline once their socket drops.
An Invisible member publishes nothing either way, and web never sets `away`, so a closed tab is Offline at once.
Like web it gates on the link, never on `/health` (`realtime-resilience` rule 7): the connection monitor's `linkDown()`, which a confirmed drop sets and the next link-up event clears, whatever `/health` says, so a failing API doesn't make every member read Offline.

Presence is ephemeral per ADR-02: it lives on the Realtime socket and is never persisted, so it costs no Postgres write and leaves no row to reap when a member disconnects.

**Member-set status** (#3845, web and the phone).
A member picks Online, Idle, Do Not Disturb or Invisible, and an optional custom line, from their own account entry on either app.
The choice is stored on their `user_settings` row, so it reaches their other devices (next bullet but two for how soon), and its delivery effect (DND silences every non-URGENT push) is in [`../notifications.md`](../notifications.md) § Do Not Disturb.
How it shows:

- **It rides the chapter presence entry.**
  The entry on `presence:chapter:<chapterId>` is `{ userId, ts }` plus, only when there is something to say, `status` (`idle` or `dnd`), `line` (the custom line) and, from the phone, `away: true` while it lets go of the topic (§ Online/offline presence, On the phone).
  An automatic member's entry is the plain `{ userId, ts }` it always was.
  Carrying them on presence, rather than reading other members' settings, is what makes them vanish exactly when the dot does: offline, or invisible.
  Readers validate the payload like any other: an unknown `status` reads automatic, and a `line` is flattened to one line of at most 80 code points before it renders, because the payload is whatever the publishing client sent.
  **The line inherits presence's advisory status:** the Realtime policies don't bind an entry's `userId` to its publisher, so a chapter member with a modified client can publish an entry naming another member, with a status and line of their choosing, and stamp it newer than the real one, so readers show it for as long as that publisher stays connected.
  Clamping `ts` to the reader's clock was weighed and rejected: a clamped forgery is stamped "now", which still beats the real entry's last activity.
  So a forged entry can put words under someone's name, not only make them look online.
  Serving the line from the server would close that, at the cost of a read per member per surface; it is accepted for now and stated in [`authorization-model.md`](../../../docs/security/authorization-model.md) § "The policies that do exist".
  The **chat-topic payload is not widened**: `chat:channel:<channelId>` stays `{ userId, ts }`, the contract `presence-contract.spec.ts` pins.
- **A picked status beats the clock.**
  A picked Idle stays Idle while the member types, and DND stays DND after five minutes away rather than going Idle.
  Only an Online member is aged into automatic Idle.
- **Invisible publishes nothing to the chapter topic** from the browser or phone where it was picked, at once, and from the member's other open dashboards once they next read their status.
  The client still joins `presence:chapter:<chapterId>`, because it still reads everyone else, but never calls `track()` there, and switching to Invisible while joined calls `untrack()`.
  Once every open dashboard has caught up, no client, modified or not, can learn from that topic that the member is online, and officers can't see through it (Paul's call 2, pending his review on #3923).
  The per-channel chat track is kept, so pushes for the channel the member is reading stay suppressed; the cost is that a member of that same channel, with a modified client, could tell they have it open (Paul's call 1, the same review).
- **Nothing is announced until the member's own status is known.**
  The client waits for `GET /v1/settings` before its first publish, so a member who saved Invisible never flashes Online on load.
  If that read fails, presence does not wait on the API: the client publishes the status this browser last saw for the member (kept in `localStorage`), or automatic Online with none, and keeps retrying.
  **The phone keeps no last-seen status, so it publishes nothing until a read succeeds** (#3917): a failed read there would otherwise put a member who saved Invisible online.
- **How a change reaches the member's other dashboards.**
  Another tab of the same browser is told at once (a `BroadcastChannel`) and refetches.
  Another browser or device re-reads the status every minute while its tab is visible, and as soon as a hidden tab is shown again, so a change made elsewhere is in force within about a minute.
  Until then that dashboard keeps publishing the old status: picking Invisible on a laptop leaves the member visible from an open desktop tab for up to a minute, or until that tab is next shown.
  The phone app re-reads every minute while it is in the foreground, so the same up-to-a-minute window applies to an open phone, and picking Invisible on the phone itself untracks at once.
- **End times are the client's to keep.**
  The server reads a status or line past its end time as gone, but only when asked, so the publishing client re-renders at the end time and re-publishes.
  A DND for one hour ends for everyone an hour later without a refetch.
- **What the member sees of their own status.**
  Their own account entry on either app shows their status, Invisible included, which only they see.
  Their own row in the Directory and the channel member list reads Invisible to them, shown as offline, because that is what the chapter sees.
  The custom line shows with the name in the channel member list and the Directory, and is never shown while its member is invisible or offline, to anyone, the member included, since the line a member sees under their own name is the one the chapter sees.

**Search:**

- Full-text search within a single channel or across all channels the user can access.
- Search returns message snippets with highlighted matches, grouped by channel.
- Search respects permissions: only messages from channels the user can see are returned.

Both scopes are served by `GET /v1/search`; the single-channel form passes an optional `channelId` ([`../search.md`](../search.md#single-channel-scope)).
Message hits can also be filtered by sender, date and content (`fromUserId`, `after`, `before`, `has`), always inside the channels the caller can read ([`../search.md`](../search.md#message-filters), #3958).
Search is reached from the channel's menu (#2142).
Four filters narrow it (#3958, Shawn, 2026-11-10; Slack, Discord and Teams filter search the same way):

- **From**: one member at a time, picked from the chapter roster.
- **In**: one channel out of every channel the member can read, or all of them.
  It starts on the open channel (all channels when none is open), and is the `channelId` above.
- **Date**: any time, today, last 7 days, last 30 days, or a custom range.
  Each is sent as instants at the member's own local midnight: "last 7 days" starts at the midnight seven days ago, and a custom range includes both of its days.
- **Has**: any of file, image, link and poll; a hit carries every one ticked.

Typing `from:` or `in:` at the end of the query offers the same choices as the filter, narrowed by what follows the colon.
Members match as the member list matches names (word starts, ignoring case and accents); channels match anywhere in the name, since a channel name is free text.
On web the arrow keys and Enter pick, and Escape puts the choices away.
What follows the colon may run to several words while it still matches something (`from:ada lov`); once it matches nothing, or when a space follows the colon, the text is searched as typed, so no typed word is dropped unseen.
A set filter shows its value and can be cleared; a custom range with no finished date is not set.
A From, Date or Has filter searches with no text ("everything Ryan posted this week"); one or two characters, or no text with only a channel, do not search, which is the API's own rule ([`../search.md`](../search.md#message-filters)).
Each hit shows its day and time, since hits span days.
Search and its filters are for both apps; the phone's is not built yet: #341.
Picking a hit opens its channel if it is not already open and then jumps, as a `/chat?channel=&message=` deep link does.
On `/chat` and `/messages` a jump into another conversation is a step in the address that Back returns from, and a reload after it doesn't jump again; the history rules are in [`../../ui/web-dashboard/README.md` § Addresses](../../ui/web-dashboard/README.md#addresses) ([#6041](https://github.com/frapplive/Frapp/issues/6041)).

**Three parts of the bullets above are aspirational, and the shipped surface says so rather than pretending otherwise:**

- **Highlighted snippets do not exist**, for this surface or any other.
  `ts_headline` is specced for all four search sources and built for none; see #1356.
  Hits show the message body truncated, not a match-centred snippet.
- **Results are not grouped by channel.**
  They are one list ordered newest-first, each hit outside the channel in view naming its channel.
- **A jump pages back for an old hit, within a bound.**
  A channel opens on its newest 50 messages and loads older ones, 100 at a time, as the member scrolls up, on both apps through `@repo/chat-core/history` (#1571, #2772).
  A hit that is not loaded yet first reads what arrived after the newest loaded message (it may be newer than the cache, not older), then pages back for it, saying "Finding that message..." meanwhile, for up to 20 pages (2,000 messages);
  a notice is the fallback, not the normal path.
  It says the message is further back than that, that the channel's history ran out without it, that loading failed, or that the channel's messages failed to load.
  On web, a refetch (a reconnect, for one) returns the thread to its newest page, and older history loads again as the member scrolls back.
  So does a jump's forward read that comes back full: more arrived than one read returns, so what it read becomes the newest page rather than sit across a gap from the older pages (#2807).
  The target stays pending, so scrolling up still opens it once it loads, and a message that arrives later still gets its jump.
  Landing directly on a hit past the bound needs a window around the message rather than every page between —
  #2785.

### Dictation

On the phone, every chat composer (a channel, a DM, a thread reply, an edit) has Ask's dictation (#5772, Paul, 2026-11-21).
While it listens the member sees the words heard so far, how loud their voice reads and the elapsed time, and can cancel, stop, or send.
Stop lands the words in the box after anything already typed, to read, edit and send; Send stops, waits for the words to land and sends them; speaking alone sends nothing (Paul, 2026-12-14, after Claude's phone app). Stop and Send must never read as one control (Paul, 2026-12-14).
In a channel the words are tidied by Frapp's AI first, with an Original choice that puts back the words as spoken; in a DM or group DM they land as heard.
When they are tidied, what the cleanup needs, its limits and its notices: [`../ai.md` § Dictation](../ai.md#dictation).
Web has no dictation in chat (Paul, 2026-11-21: phone only for now), as web's Ask has none.
At rest and while writing, the plus leads the row its tools sit in and Send ends it, which both apps' state tests hold (`composer-states.ts` in `@repo/chat-core`). Where dictation is offered it sits beside Send; a forward's or minutes' note takes none.

### Link previews and embeds

A message's first link shows a preview card under it, on web and the phone (#4806, asked by Paul 2026-11-11), and a video link's card plays the video in place (#6410).
Slack's and Discord's unfurls and iMessage's link previews are the models.

- **What it shows.** The site's name (its `og:site_name`, or the link's host without `www.`), the page's title as the link, its description, and its image; the card holds its space before the image loads, so the conversation never jumps.
  Opening the title or image opens the link as a link in the body does, and the card never blocks the message's own actions.
- **Which link.** The first `http(s)` link in a member's own text message, measured as `activity_action_links` measures one (a URL ends at whitespace, a bracket or a quote; trailing sentence punctuation is not part of it), by `chat_message_link_preview_url`.
  A URL inside inline code or a code block is not a link on either client, so it is skipped; so is a URL with a port, which is never read.
  No card for a Frapp link (`frapp.live` and its subdomains), a link with a user name or password, a URL over 2,048 characters, an imported archive message, a system line, a card kind, or a GIF.
  Thread replies get cards too.
- **The server reads the page, never a member's client.** No member's address reaches a linked site, before or after the card arrives.
  A `chat_messages` trigger queues the link in `chat_link_previews`, and the API's preview sweep, woken by the send or edit itself (and every 30 seconds for a link the server posted or a read tried again), takes up to five links a run, one chapter at a time in turn so no chapter's burst holds up another's, and reads the page through the guarded fetcher the Activity link title read uses (`apps/api/src/infrastructure/link-title/`): `https` only (an `http` link is read over `https` on the same host), no port, no IP literal or bare host name, no user name or password, every address the host resolves to checked in the connection itself and refused unless public (so no private, loopback, link-local or cloud-metadata address, and no DNS rebinding between check and connect), every redirect held to the same checks and at most three, one five-second deadline over the whole read, at most 512 KB of the page, no cookies or credentials.
  The page's image is read the same way, at most 2 MB, and kept only when its bytes are a JPEG, PNG, GIF or WebP, whatever the site calls them; it is copied into the private `chat` bucket under `chapters/<chapter>/link-previews/` and signed per read for an hour with a forced download, as an attachment is (`GET /v1/channels/{id}/messages/link-preview-images`, up to 50 messages at a time).
- **How it arrives.** The card is `chat_messages.link_preview`, written only by the API, so the message's own Realtime UPDATE echo carries it to every open chat, a few seconds after the send.
  Until then, and whenever there is no card, the link shows plain: a page with no title, a sign-in or error page standing in for it, a 4xx, something other than HTML, a refused address, or a read that failed three times (two minutes apart, within a day of the send). Never a broken card. A video link is the exception: see Video links below.
- **Edits and deletes.** An edit that changes the first link clears the card in the same write and reads the new one; an edit that keeps it keeps the card. A delete clears the card, and the sweep then deletes the stored image.
- **Remove preview.** The sender can remove the card from their own message, for everyone (`DELETE /v1/channels/messages/{messageId}/link-preview`), from the message's actions on both apps, with no confirm, as Slack and Discord have none. The link stays plain; an edit that keeps the link brings no card back, and one that changes it reads the new link.
- **Blocks.** A blocked member's card is withheld with the rest of what they posted: the masked row carries no `link_preview`, and the image read signs nothing for them.
- **Stored images are kept while the card is.** A message's image goes when its card does (a delete, an edit to another link, a removal). A message that is hard-deleted rather than soft-deleted (with its channel, say) leaves its image behind in the bucket.
- **Video links play in the message** (#6410, asked by Winston 2026-11-30). A YouTube, Instagram or TikTok video's card shows its thumbnail, and playing it swaps in the provider's own player in the message, as Discord and Slack play a YouTube link in place.
  - **Which links.** A strict allowlist, `videoEmbedFromUrl` in `@repo/validation` (`video-embed.ts`): `youtube.com/watch?v=<id>`, `youtube.com/shorts/<id>` and `youtu.be/<id>` (with `www.` or `m.`), `instagram.com/reel/<id>`, `/reels/<id>` and `/p/<id>`, and `tiktok.com/@<user>/video/<id>`, each id of its provider's shape. A link that isn't one of these, such as the TikTok app's short link (`vm.tiktok.com/…` or `tiktok.com/t/…`), is checked again against the same list at each address its redirects take the preview read to (#6474): one that reaches a video plays like the full link, even when that page then won't read, and one that never reaches a video is an ordinary card or the plain link. The first video address a read reaches is kept on the link's preview row, so a short link whose last try was cut off after the read (its write failed, or the server stopped) still ends as its video card, without another read; one cut off before any read reached a video ends as the plain link (#7098).
  - **What is stored.** The preview sweep adds `embed: {provider, id}` to the card and nothing else about the video. Each client reads it back through `videoEmbedOf` and builds the player's address from it (`videoEmbedPlayerUrl`), never from the posted link: YouTube's privacy-enhanced `youtube-nocookie.com/embed/<id>`, Instagram's `instagram.com/p/<id>/embed/`, TikTok's `tiktok.com/player/v1/<id>`. A card whose embed isn't a known provider and id draws no player.
  - **When the page can't be read.** Instagram answers most server reads with a sign-in page, and a video's page can time out. Rather than the plain link, such a link gets a bare video card: the provider's name, no title, and a way to play it, which still plays the video. For YouTube the sweep copies the video's thumbnail from `i.ytimg.com` through the same guarded read, when the page gave none or its image wouldn't read.
  - **Nothing reaches the provider before the tap.** The thumbnail is the API's copy, and the player is drawn only once the member asks for it, so scrolling past a reel tells Meta, TikTok or Google nothing. Specs on both apps pin it: no iframe, WebView or provider address in the row until the press.
  - **On web** the player is an iframe with only `autoplay`, `encrypted-media`, `picture-in-picture` and full screen allowed, sandboxed to scripts, its own origin, presentation and pop-ups (so its "Watch on YouTube" opens a tab), never top navigation. The web app's `Content-Security-Policy` is `frame-src` only and lists just the three players and the app's two other third-party frames, Stripe's payment form and Google's Drive folder picker (`apps/web/lib/content-security-policy.js`, pinned by its spec).
  - **On the phone** the player is a WebView (`react-native-webview`). Its top frame stays on the video's own player page (`stayOnPlayer`, with the library's origin whitelist left open so every request reaches it): any other `https` page the player opens, the provider's own site included, goes to the in-app browser, and any other scheme is dropped. Frames inside the player load as they would in a browser, `https` only. A store build without the native WebView opens the link in the in-app browser on the tap.

### GIFs

A member can send a GIF (#4631, Paul picked KLIPY on 2026-11-12).
Tenor, which most apps used, shut its API down on 2026-06-30; Discord moved to KLIPY.

- **Where it starts.**
  A member opens the GIF picker from the composer on both apps, and from a thread's reply, where a GIF is all the composer adds there (#5772). Picking a GIF keeps the conversation in view.
  The picker is the same on both apps (Paul's design review on #6995, 2026-12-06), with Search and Favorites, each GIF at its own shape.
  It shows trending GIFs until the member types, then search results, and loads more on scroll; a failed load of more offers a retry rather than retrying on its own.
  One click or tap sends; there is no preview step and no caption.
  The search field reads "Search KLIPY", which is the attribution KLIPY's terms ask for.
- **Favorites** ([#5772](https://github.com/pdcarlson/Frapp/issues/5772), Paul, 2026-11-20).
  The picker has two tabs, Search and Favorites, on web and the phone.
  A member stars a GIF to add it to Favorites, or unstars it, on both apps (on the phone by press and hold, Paul's design review on #6995), and a starred GIF shows that it is one.
  Favorites are the member's own, the same in every chapter, newest first, up to 200 (`GIF_FAVORITES_MAX`; a star past that is refused with "You can keep up to 200 favorite GIFs. Remove one to add another.").
  They live in `gif_favorites`, one row per member and GIF, which only the API reads, and account deletion removes them.
  A star must carry the result's token, as a send must, so only a GIF this server's search returned can be starred; `GET /v1/gifs/favorites` signs each again, so a GIF sent from Favorites passes the same check. A favorite from a provider the server no longer uses is left out.
  The star turns at once and turns back with the reason if the server refuses.
- **Favorite a GIF from chat** (Paul, 2026-12-04).
  A GIF someone posted can go straight into Favorites from its message's actions on both apps, as "Add GIF to favorites" (WhatsApp's Star and iMessage's Save are the models); it reads "Remove GIF from favorites" once it is one.
  It is offered on a confirmed, undeleted GIF message, and on a forward that shows a GIF, but not where the original was deleted, or a forward whose author the viewer blocked (`messageGifToFavorite` in `@repo/chat-core`), nor for a GIF from a provider the server no longer uses (`useMessageGifFavorite` in `@repo/hooks`).
  A message stores no token, so `POST /v1/gifs/favorites/messages/{messageId}` names the message instead: the API checks the member can read it and reads the GIF from the row, which only the server writes, skipping one whose author they blocked, as a read masks it. A message keeps only the full rendition, so that favorite shows the full rendition. The 200 limit, its wording, and the star turning at once are the picker's. Until the list is read again the new favorite is unsigned, so the Favorites tab shows it only once the refetch signs it.
- **When it is offered.**
  Only when the server has a provider key (`KLIPY_API_KEY`), which `GET /v1/gifs/availability` reports, so a server without one offers no GIFs rather than a broken picker.
  A GIF is sent as a reply when one is staged, and offline a channel GIF waits in the queue like any message, on both apps (not built yet on the phone, which greys GIF offline and while a reply is staged: [#7992](https://github.com/frapplive/Frapp/issues/7992)).
- **Search goes through the API.**
  The clients call `GET /v1/gifs/trending` and `/search?q=`; the key never reaches a client.
  The API sends KLIPY `rating=pg-13` and the provider's medium content filter on every call, so the ceiling is the server's, not a client setting.
  KLIPY sees one fixed customer id for all of Frapp, never which member searched.
  Each API process caches trending for 5 minutes and each search for 10, shared by every chapter, since nothing in them is a member's.
  A sent GIF is reported back to KLIPY as a share, which tunes its results.
  Sentry records no span or breadcrumb for calls to `api.klipy.com`, because the key is part of the request path.
- **A GIF must come from that search.**
  Every result carries a `token`, an HMAC under a key derived from the provider key, over the GIF's id, URL and size.
  A send must bring it back, so a client can't post an item from the provider's media host that the PG-13 search never returned, or an image from anywhere else.
  Changing `KLIPY_API_KEY` voids tokens already handed out: a GIF picked before the change and sent after it is refused, and the member picks it again.
- **What a GIF message is.**
  A plain `text` message with no text and no attachments, and `metadata.gif`: `{provider, id, title, url, width, height}`.
  The server owns that key: a client's own `metadata.gif` is dropped, and clients draw one only from the provider's media host, so a row written another way never loads an image from elsewhere.
  A GIF can't carry text or attachments, can't be edited (deleting works as for any message), and can't be wider or taller than 8 to 1.
  Push and reply quotes read "Sent a GIF" and "GIF".
  A report of a GIF message keeps its title and URL as the reported content, since it has no text.
- **How it shows.**
  The animated WebP is hotlinked from the provider's media host, looping and silent, and holds its space before it loads, so the thread never jumps (`gifBoxSize` in `@repo/chat-core/types`).
  The GIF never blocks the message's actions.
  A GIF queued offline shows as itself while it waits, across a reload.
- **Previews and Bookmarks** ([#4657](https://github.com/pdcarlson/Frapp/issues/4657)).
  A GIF as a conversation's latest message reads "Jake: GIF" in the Messages list, and a saved GIF reads "GIF" in Bookmarks.
  A GIF as a thread's latest reply reads "Jake: GIF" on the parent's thread card.
  None of these reads serves the GIF: `get_channel_latest_messages`, the bookmark projection and the parent's `thread_last_reply` (migration `20261114153147`) each carry a `has_gif` flag, false on a row that is deleted, masked for a block, or redacted for lost access.
- **In message threads** (#4657).
  A thread reply can be a GIF, on both apps; offline it can't be sent, since a reply has no queue.
  A GIF reply leaves the typed draft in place, and a failed one keeps its token, so Retry sends it again.
- **Reduced motion** (#4657).
  GIFs play regardless of the OS's reduced-motion setting; a member turns them still with **Play GIFs automatically** (gampheadband, 2026-11-30, #6329).
  A held GIF holds its first frame with a "GIF" badge.
  On web it plays while hovered or focused; the still is drawn from the same image, so no second rendition is stored.
  On the phone a tap plays it and a second tap pauses it; a long press still opens the message's actions.
  The GIF picker's results hold still too: on web each plays while hovered or focused; on the phone a tap sends, so they stay still.
  The switch is on by default and kept on the account (`user_settings.autoplay_gifs`, served by `GET` and `PATCH /v1/settings`), so it follows the member to every device; it is in Chat settings on both apps, kept apart from reduced motion as Discord keeps its "Automatically play GIFs" apart from its Reduced Motion setting.
  Turned off, every GIF is held as above, in threads, replies, thread replies, forwards and the picker; turning it off stills a playing GIF.
  A held GIF can still be played on demand on both apps, a touch screen included, and the picker fetches a held GIF only once it is near the view (#6817).
  Until the settings read answers, GIFs play, the server's default.
- **Not yet.**
  Phones on builds from before GIFs draw a GIF message as an empty one until they update.

### Scheduled messages

A member can write a message now and have it post later, the way Slack's "Schedule for later" works: an officer writes Monday's reminder on Sunday night and it goes out at 8 AM (Shawn, 2026-11-13, [#4956](https://github.com/pdcarlson/Frapp/issues/4956)).

- **What can be scheduled.**
  What the composer holds, in a channel or DM the member can post in: text with `@` mentions picked in the composer, the files or photos staged with it, and a staged quote reply ([#4971](https://github.com/pdcarlson/Frapp/issues/4971)).
  A message may be files with no text, as a live send may.
  A reply inside a thread too (`thread_root_id`, checked as a thread write, so a read-only channel's readers may schedule one; [#5005](https://github.com/pdcarlson/Frapp/issues/5005)), from the thread's own composer, as Slack's thread pane offers "Schedule for later".
  Not yet: GIFs and cards.
  Scheduling is offered for a new message or a reply, never while editing a message, nor for a forward, minutes or an answer to post.
- **Files.**
  A file is uploaded when it is scheduled, as for a live send (`POST /v1/channels/{id}/upload-url`), and the scheduled message holds its storage path: the uploads must be finished first, so a file still uploading or one that failed is refused, keeping everything.
  When it posts, the message takes the files as a live send's would.
  Deleting a scheduled message deletes its uploads from storage, except any a posted message or another scheduled message also names, or a report holds as evidence, or when the API can't tell, which keeps them.
  The other way round too: deleting a posted message, or releasing a report's evidence, keeps a file a scheduled message still names.
  A failed message keeps its files until it is edited back in line or deleted.
  A scheduled message removed with its author's membership (an officer removes them, or they delete their account) or with its channel goes the same way: the API reads its uploads before that delete and deletes them, under the same checks, once the delete has gone through, best effort (#5017; [`data-retention.md`](../data-retention.md) for account deletion). The read failing refuses the removal or the channel delete, retryably, with nothing changed, so a failed read never strands them. Some files are still left in storage, unreferenced, as an abandoned live upload is: a delete that fails after the rows are gone (logged with the paths); a message being sent at that moment, whose files are kept rather than pulled from under the post; a message scheduled in the moment between the read and the delete; and the deletes with no such step yet, a chapter deleted when its setup failed (nobody can have scheduled anything in it) and an imported Discord channel the import purge drops as empty, which doesn't count a scheduled message as content (#7118).
  The files can't be changed by an edit; the text can, and may be emptied when there are files.
- **Quotes.**
  The quote is checked when it is scheduled by the live send's rules (a timeline message in the same channel).
  At the time, a quoted message that no longer exists at all drops only the quote, and the message posts without it: the text was the point, and its author set it to go out then.
  One its author deleted still exists as a tombstone and is quoted as a live reply would quote it.
  A thread root that is gone refuses the send, so the message fails as `not_sendable`.
- **When.**
  Any time from now to 120 days ahead (Slack's limit too).
  The clients offer In an hour, Tomorrow at 9:00 AM, Monday at 9:00 AM (left out when tomorrow is Monday), and a day and time the member picks ("It posts as you at this time, on your clock."), on the member's own clock: a chapter has no time zone of its own.
  The API takes only a date-time that names its offset, and stores the instant, so it posts at the same moment wherever the member is when it goes.
- **At the time.**
  The API's minute sweep posts it as its author through the same send a live post takes, so it gets the same pushes (an announcement's included), mentions and channel checks.
  It usually posts within a minute of its time: each tick reads due messages 50 at a time until none are left, and stops after 45 seconds, leaving the rest to the next tick.
  Each due message is claimed with a compare-and-set and a two-minute lease counted from its own claim, so on several API replicas only one posts it, and one that died mid-send leaves it for another after the lease.
  The claim only takes a message that is still due, and sends it as it stands then, so an edit just before the time is what posts.
  The scheduled message's id is the posted message's `client_message_id`: a retry after a send that posted and then crashed finds that post and answers it, without sending or checking again.
  A send that broke on the way is tried again, five tries in all.
- **Permission is checked twice.**
  Scheduling checks that the member may post there now; the send checks again at the time, including the chapter's billing lock that a live post meets in `ChapterGuard` (no posts in a canceled chapter, or a past-due one beyond grace).
  If they can no longer post (they lost the role, or the channel's who-can-post list changed), the chapter is read-only, or the send refuses the message, it doesn't post: it stays in their list marked as not sent, with why, and they get a notification ("Scheduled message not sent") that opens the channel.
  A lost-access notice doesn't name the channel, which the member may no longer be able to see.
  Leaving the chapter, deleting the account (which deletes the memberships) or deleting the channel deletes the scheduled messages with it.
- **Scheduling from the composer.**
  With a file still uploading or one that failed, a slash command, a question for Frapp, or no connection, the member is told why it can't be scheduled and nothing staged is lost (`sendLaterRefusal` and `SCHEDULE_COPY` in `@repo/hooks`). In a thread, offline, scheduling isn't offered, since a reply has no outbox.
  The words, their `@` picks, the staged files and the reply clear as it is scheduled and come back if it fails, into a composer nothing new was staged in. A failure that lands after the member left the conversation or the thread tells them why and shows the words, since there is no box to put them back in.
  A refused or failed schedule says why without losing the chosen time.
  While a schedule is out, sending waits for its answer, so nothing it took can go twice, and a second schedule is refused.
  No confirmation says when it goes: the line below names the next time.
- **The Scheduled list.**
  A member sees only their own scheduled messages, per channel (thread replies included, each marked "In a thread") and per thread (that thread's alone, #5005), wherever they can read the channel, so a message that failed because they lost posting there can still be seen and deleted.
  While they have any, a line ("2 scheduled messages · next tomorrow at 9:00 AM", with "· 1 not sent" when any failed) shows wherever they read the conversation, a thread's in the thread, and opens the list, titled "Scheduled messages": soonest first, each with its time, its words, what it carries besides its text ("Reply · 2 photos · 1 file") and, for one that didn't send, why, then "Only you see these. Each posts as you at its time."
  Each offers Edit (text and time), Send now (not for one that didn't send; "Message sent" once it went, or why it didn't in the list) and Delete, which asks first ("Delete this scheduled message?").
  Editing one that didn't send puts it back in line, checked again; it opens with its time empty, and left empty it goes at the next sweep.
  Editing the text works as Edit does, on both apps: `@` offers the composer's member and role list, and a pick is saved with the stored picks the text still writes (#6532, #6644). On web Enter saves, and Escape with the list open closes the list only.
  A message being sent right now can't be edited or deleted (409), since it may already be posting, and one that has already posted can't be edited.
  A member holds at most 50 pending in each chapter (a soft cap: two requests at once may land one over).
  A chapter-wide list (every channel at once) isn't built yet; the API's list takes no channel for it.
  The new look ([`spec/ui/cutover.md`](../../ui/cutover.md); 2026-12-13, #7590 part 7) sends a role picked from the `@` list as its pick (§ Role mentions); the API checks it and keeps nothing, so a scheduled message's role chips come from what it saves when it posts.
- **API.**
  `GET /v1/scheduled-messages` (optionally `?channel_id=`), `POST /v1/scheduled-messages` with `{ channel_id, content, send_at, mention_picks?, role_picks?, attachments?, reply_to_id?, thread_root_id? }` (the files as `SendMessageDto.attachments`; the list answers each file's name and type only, never its path), `PATCH /v1/scheduled-messages/{id}` with any of `content`, `send_at`, `mention_picks`, `role_picks` (checked and not kept, § Role mentions), `DELETE /v1/scheduled-messages/{id}`, and `POST /v1/scheduled-messages/{id}/send`.
  Every route reads or changes only the caller's own rows.
  Stored in `chat_scheduled_messages` (migrations `20261114055810` and `20261114163052`), which has RLS on and no policies: only the API reads it.
  `ChatScheduledMessageService` holds the rules.

### Message flags

_(Shawn asked for it and settled the design, 2026-11-11, [#3921](https://github.com/pdcarlson/Frapp/issues/3921); Paul added the Ask use below.)_
A member can mark a message after it is sent with one **flag**: **Important**, or one of the lighter flags **Funny**, **Interesting**, **Question**, **Hype** and **FYI**.
The set is fixed (`CHAT_MESSAGE_FLAGS` in `@repo/validation`), not chapter-defined, and a message carries at most one flag.
A flag is a label on the message, the same for every reader.
A reaction is each member's own emoji with a count.
The two stay separate.

- **Who may flag.**
  Anyone who can read the channel may flag a message that has none.
  Once it is flagged, only the message's sender, whoever added the flag, or a member with `channels:manage` (an officer, the permission pins use) may replace or remove it.
  This lets anyone catch a flag the sender forgot ("everyone at the kitchen at 5") without letting anyone undo anyone.
  Two shared predicates decide it for the API and both clients: `canChangeMessageFlag` in `@repo/validation` (who may change a flag), and, in the audit log only, `auditLogAllowsChange` beside it (no new flag on any line there, though one already on a line can come off; § [The audit log is system-write only](#the-audit-log-is-system-write-only)).
  The clients read both through `canFlagMessage` in `@repo/chat-core/flags`.
  A flag adds no content, so it authorizes as a `modify` rather than a post (2026-11-17): whoever can read the channel gets past the channel gate, so a member may flag in a read-only channel, and so may an alumnus.
- **Who flagged it is shown.**
  When the flagger isn't the sender, the label reads "· flagged by Name".
- **How it shows.**
  Important marks the whole message as urgent for every reader, with an "Important" label by the time (#4288).
  A lighter flag shows only its label.
  A flagged message always shows its author line, even inside a run.
  A deleted message, and a blocked member's tombstone, show no flag.
- **Important is not an announcement.**
  It sends no push.
  Instead a channel shows "1 important message" until the member has seen each Important message (below).
- **The Important strip** (Shawn, 2026-11-11, [#4186](https://github.com/pdcarlson/Frapp/issues/4186)).
  While the member has unseen ones, the channel shows "1 important message", or "N important messages".
  - **What counts:** the channel's timeline messages flagged Important in the last 14 days that the member hasn't seen.
    Never counted: thread replies, deleted messages, the member's own messages, messages they flagged themselves, and messages from a member they blocked.
    A message whose _flagger_ they blocked still counts, since a flag is chapter state (Blocks, below).
    The 14 days keep a new member, or one back from a break, from being greeted by stale ones.
  - **Seen:** a message is seen once the member jumps to it from the strip, scrolls it onto their screen, or dismisses the strip with ×, which marks every one in the channel seen.
    Seen is stored per member and per message (`chat_message_important_seen`, migration `20261111235900`), not as one timestamp per channel: a timestamp would let scrolling a newer Important message into view also mark an older one the member never saw.
    Once seen, a message stays seen, even if its flag is taken off and put back.
    Seen follows the member across devices.
  - **Opening the strip** jumps to the oldest unseen one, through the jump search and pins use, and marks it seen; with several, each one goes to the next.
  - **API.**
    `GET /v1/channels/{id}/important` answers the unseen ones, oldest first (at most 50, each with its id, `created_at`, `flagged_at`, sender, and first 140 characters on one line), and `total`, which counts them all.
    `POST /v1/channels/{id}/important/seen` with `{ "message_ids": [...] }` (up to 100) marks those seen; ids the strip doesn't count for the caller are ignored.
    `POST /v1/channels/{id}/important/dismiss` marks every one seen.
    Both writes answer the strip's new state.
    All three need read access to the channel, and leave a blocked sender's message out entirely (§ What a block does and does not hide).
    One request reads at most 1,000 Important messages from the window; a channel past that has its oldest flags uncounted.
    `ChatImportantService` holds the rule.
  - **Clients** (#4186).
    Web and the phone read and write through one hook, `useImportantMessages` in `@repo/hooks`, and never count from their own cache, which may not hold older pages.
    It re-reads when a loaded message's Important flag changes, by the member or by the Realtime echo of someone else's flag, and on the query's usual refresh.
    A jump marks its message seen at once.
    Messages scrolled onto the screen are reported in batches: a message counts once at least half of it is on screen, and nothing counts while the timeline isn't in front of the member: a browser tab in the background, the channel list covering the timeline, or on the phone another screen over the channel or the app in the background.
    A message flagged while it is already on screen counts once the strip learns of it.
    Every id the member jumped to, scrolled past or dismissed stays off the strip whatever an older answer says, until its write fails; a failed write puts it back and pauses scroll reports for 30 seconds, so a refused write isn't retried every second.
    A jump pages back through older history the same way as search and bookmarks, on both apps.
    Not built yet in the new look's web chat (#7590): it does not report messages scrolled onto the screen, so there only a jump or × marks a message seen.
- **Stored on the message.**
  `chat_messages.flag`, `flagged_by` and `flagged_at` (migration `20261111170000`) hold it, all null together, and a CHECK holds the flag to the fixed set.
  The row's Realtime UPDATE echo carries a change to every open timeline, as an edit or a pin does.
  Deleting a message clears its flag.
  Paul's intent (2026-11-11): a later reader such as Ask can use the stored flag as a pre-classification, telling a joke from reliable information without classifying the message again.
  A member's flag is a human judgement, so a reader weighs it as a hint, with `flagged_by` saying whose.
- **API.**
  `PUT /v1/channels/messages/{messageId}/flag` with `{ "flag": "important" }` sets or replaces a flag, and `DELETE` on the same path removes it.
  Both answer the message, masked for the caller.
  Setting the flag a message already carries succeeds and changes nothing, whoever asks.
  The write is a compare-and-set on the flag and flagger the permission check read, and on the message still being live, so of two members flagging one unflagged message at once, one wins and the other gets a 409, rather than replacing a flag they may not change.
  Flagging a deleted message is a 400, or a 409 when the delete lands mid-request.
- **Blocks.**
  A flag is chapter state, which a block counts rather than hides ([§ What a block does and does not hide](#what-a-block-does-and-does-not-hide)).
  An Important message stays Important for a member who blocked whoever flagged it.
  The server withholds that flagger's id (`flagged_by: null`) on the reads that mask (the timeline, pins, search, a thread, and the flag routes' own answers), and the row shows no "flagged by".
  A masked row carries no flag.
  Unlike a reaction, which the database withholds from the blocker, the flagger is not withheld everywhere: the Realtime echo, and the answer to a pin, unpin or edit, carry the raw `flagged_by`.
  So a client applies its own block list to the name before it draws one.

## Report and block

Signet ships chapter channels, **direct messages**, and file uploads.
That is user-generated content, and **App Store Review Guideline 1.2** expects a UGC app to give a member a way to report objectionable content and to block an abusive user.
Officer moderation (`channels:manage`, above) is real but on its own does not reach a private DM, which is the surface a reviewer probes and the one a harassed member actually needs.
These two controls are the member-side answer (#2257); a report is also what lets an officer remove the one message it names, DM or not (§ Officer action below, #2311).

**Status: schema, API, the member half in both apps, and the officer queue.**
The tables exist (`20260915210000`) and the API is live: `POST|GET|PATCH /v1/chat/reports`, `GET /v1/chat/reports/{id}/attachments`, `POST /v1/chat/reports/{id}/remove-message`, and `GET|POST|DELETE /v1/chat/blocks` (`ChatReportController` / `ChatBlockController`, both `@SubscriptionExempt()`), and the API applies the caller's block list to the chat messages, reactions and attachments it serves and to whom chat notifies.
The `chat_message_actions` read policy withholds a blocked member's reactions from the member who blocked them (`20260924170000`, #2494).
[`chat-read-surface-ledger.spec.ts`](../../../apps/api/src/application/services/chat-read-surface-ledger.spec.ts) is the one list of where that holds and where it does not yet.
It fails on anything it enumerates and has not classified: every route on the chat controllers, every RLS policy a client could read through, every notify-named call in the API, and every Realtime `postgres_changes` subscription the API opens.
What it cannot see is listed at the top of that file; read that before treating a green run as coverage.
Its `open` entries are the known gaps, server and client, each with its tracking issue.
**The member half, on web and the phone** (#2313, #2687): a member can report someone else's message or card of any kind (a poll, an event, a task, a rush candidate), from its message actions, and assistive technology reaches the same actions.
Filing a report offers Block.
Report and Block follow one set of rules in both apps (`canReportMessage` and `canBlockSender` in `packages/chat-core/src/message-actions.ts`): Block is offered for every sender who can be blocked at all — not the system actor or an imported row nobody has linked (§ Linking a member's Discord history) — unless a block attempt this session already came back as the API's 404 `Member not found`.
A sender the cached roster does not list still gets Block: that is what a brand-new member looks like, and opening the message's actions re-reads the roster.
The thread tombstones a blocked member's messages, quotes and reactions, and holds unmaskable rows while the list is **loading or unavailable**, per § The masking contract (`packages/chat-core/src/blocks.ts`, which both clients classify through), and the tombstone offers Unblock.
A member can undo a block from their blocked-members list and from the member's profile.
**The officer queue** (gated on `members:view` and `channels:manage` like the routes) shows each report's evidence snapshot, filters by status, and lets an officer mark a report reviewed, dismiss it, remove its message (below), or mark it actioned where the message no longer exists.
**Still owed:** the server-side gaps, which are the ledger's `open` entries.
Whether a block hides a blocked member's words _quoted in someone else's reply_ (#2312 §1) is settled by the fail-closed rule in the table below.
Where the sections below describe the owed parts, they describe what is owed — [`AGENTS.md`](../../../AGENTS.md) § Spec vs code.

### Report

- **Any member can report any message they can see**, in a channel or a DM.
  Visibility is the existing `canAccessChannel` predicate — reporting is authorized as a **read**, so it reaches exactly the messages the member could already render, and no more.
  A message that is already deleted cannot be reported (409, and no one is notified): its content is gone for everyone, so there is nothing left to act on.
  Two orderings keep that honest.
  A report the member **already has open** on the message is returned instead, as the idempotent replay (below) — the replay is checked before the refusal, so a retry of a report filed while the message was live is not told its report was never taken.
  And a removal can land between the check and the write, so a newly written report is checked again: if its message is gone by then, the report is closed as `actioned` at once (with no reviewer stamped — nobody decided it), no one is notified, and the answer is the same 409.
- **A report is filed as the caller, never with ambient service authority.**
  The reporter is the authenticated caller; a member cannot report as someone else.
- **Reports land in a per-chapter officer queue** readable by members holding `members:view` **and** `channels:manage`, or `*` — the same union every officer route requires, spelled once as `CHAT_REPORT_QUEUE_PERMISSIONS` in `@repo/validation` — newest first.
  A report also records the channel its message was in (`channel_id`, an id that opens nothing, null once the channel is deleted), so a channel's own Chat admin page lists just that channel's reports (`GET /v1/chat/reports?channel_id=`);
  the chapter-wide queue still holds every report, including those about DMs.
- **A report about a queue holder is reviewed by the other holders.**
  An officer can be reported like anyone else, and the queue leaves out every report whose reported sender is the viewer: it is not listed for them, and resolving or removing through it answers 404, the same as another chapter's report, so its existence is not confirmed either.
  Stripping the reporter's id is not enough on its own — the reporter's note can name them, and a report on a DM message has exactly one possible reporter.
  If the reported sender is the chapter's **only** queue holder, nobody can review the report yet: it is not lost, it stays `open` and appears to whoever next holds the queue permissions, and the API logs a warning that a report was filed with no reviewer (no one is notified, since the one holder is the reported sender).
  That is the only case logged: a reporter who is the one other holder has nobody to notify, but is a reviewer.
  The chapter's remedy is to give a second member the queue permissions; the reporter can block in the meantime.
- **Resolution is one-way.**
  An open report is resolved as `reviewed`, `actioned` or `dismissed`, stamped with the officer, and a report that is no longer open answers 409 — the write is conditional on `status = 'open'`, so a stale client cannot overwrite another officer's decision (a Dismiss landing on an `actioned` report would rewrite what the record says happened to the message).
- **Officers are told when a report arrives.**
  Filing a _new_ report sends an in-app notification (and push) to every member the queue admits — `members:view` **and** `channels:manage`, or `*` — except the reported sender and the reporter.
  It is content-free: no message text, no reporter, no reported member, only that a report is waiting, with a `chat_reports` target that opens the queue (`spec/behavior/notifications.md` § Deep Linking).
  The reported sender is excluded even when they are an officer, because paging them is telling them they were reported; the queue does not show it to them either (below).
  A replayed report (the idempotent path below) notifies no one, so re-filing cannot re-page the moderation team, and a notification failure never fails the report.
  A report closed on the spot because its message was removed as it landed (above) notifies no one either.
  Category `admin`, priority NORMAL — the trigger is listed in [`notifications.md`](../notifications.md#notification-triggers-complete-list).
- **The reporter is never disclosed to the reported member.**
  There is no surface, API route, or repository method that answers "who reported me".
  The tables' zero-policy RLS (below) is what makes that structural rather than a matter of review.
  - **One inference is accepted rather than prevented** (owner decision 2026-09-22, taken with § Officer action's option 1).
    When an officer removes a reported message from a **1:1 DM**, its sender sees the message disappear — and a 1:1 DM has exactly one other reader, while no officer can reach a DM any other way.
    So the sender can deduce who reported it.
    Nothing names the reporter; the removal itself is the tell.
    It is the price of letting the chapter act on a DM report at all: the option that avoided it (no officer removal in DMs) left the harassing content in the recipient's history.
    The officer is told before they remove (the confirmation, [`writing.md`](../../ui/design-system/writing.md) § Chat Admin — reported messages), so the choice is theirs to weigh — the reporter can also block.
    A group DM or a channel has more readers, and the inference weakens with each.
- **A report on a forward carries the copy.**
  The snapshot adds the forwarded text after the comment (`Forwarded from <name>: <text>`), unless the original has been deleted.
- **A report carries its own evidence.**
  The reported content and sender are snapshotted into the report row at file time.
  This is not belt-and-braces: a sender may soft-delete their _own_ message, which overwrites its content with `[message deleted]`, so without the snapshot every reported member would have a one-tap way to blank the evidence and leave an unactionable report behind.
  The snapshot is everything the member wrote on the message, not only `content`: a **poll** snapshots its question and then one `- label` line per option, since the options are member-written text that lives only on the card, and a question alone would make an innocuous question with a harassing option unreportable (#2724).
  When the card's question differs from `content`, both are kept.
  Both poll shapes are read: `kind: 'poll'` with `payload.options`, which both apps post, and the older `type: 'POLL'` with `metadata.options` from `POST /v1/channels/{id}/polls`.
  The officer queue shows the snapshot with its line breaks.
  For the same reason the report's `message_id` is nullable and does **not** cascade — a channel delete hard-deletes its messages, and an officer must not be able to erase reports against themselves by deleting the channel.
- **A report keeps the reported message's attachments until it is resolved and they are released** (owner decision 2026-09-30, #2481).
  Deleting a message purges its files (§ Edit and delete), so a sender could otherwise delete a reported photo and leave the officer an empty snapshot with nothing to review.
  Three options were weighed: keep the files while the report is open (chosen), copy them to a moderation bucket at report time, or accept the loss and say so in the queue.
  The rules:
  - **Filed:** the report snapshots each attachment's object (bucket and path) with what the member saw of it (file name, type, size), from the message it was authorized to read.
    A failed read fails the report before anything is written, so a retry files it whole.
  - **Held by object, not by message, until the report's release finishes.**
    No purge deletes an object a report holds: not the sender's delete, not an officer's ordinary delete, not the Discord import's deletion.
    A report holds from filing until its release (below) finishes, not only while it is `open`, because a removal claims its report (`actioned`) before it deletes the message and withdraws the claim if the delete fails: a delete landing while the claim is in flight must not purge the evidence of a report that then reopens.
    One object can be reached from two messages (a claimed path, [#1622](https://github.com/pdcarlson/Frapp/issues/1622); the importer's deduplicated media), so the hold covers the object whichever message's delete reaches it.
    A hold that cannot be read keeps the objects, as the shared-object check does.
  - **Kept bytes keep old links alive.**
    Deleting a message stops the API minting new download URLs for it, but a URL a reader was handed before the delete stays valid for the rest of its hour (§ Edit and delete).
    For an unreported message the purge ends that by deleting the bytes; for a held one it doesn't, so anyone who already had the photo's link can still open it for up to an hour after the sender deletes it.
    That is the accepted cost of keeping the evidence: the link was already theirs, and no new one is issued.
  - **Reviewed through the report.**
    `GET /v1/chat/reports/{id}/attachments` (the queue's permissions, the same 404 for another chapter's report or one about the caller, 409 once the report is no longer open) answers a forced-download signed URL per held object, whether or not the message still exists.
    It is the report's own evidence, like the text snapshot: it opens no channel, thread or message, so a report about a DM still does not open the DM.
    The queue names the files from the report row, which carries each one's name, type and size but never where it is stored, and loads them only when the officer asks.
  - **Released when the report resolves.**
    Once a report stops being `open` (resolved, removed with its message, or closed as it landed on a deleted message), each object it held is deleted unless an undeleted message still references it (so a report dismissed over a live message deletes nothing) or an open report holds it.
    The reports one resolution closes (a removal and its siblings) release together, so they don't hold against each other.
    An object another unreleased report resolved **within the last 15 minutes** also holds is kept for now, because that report may be a removal's claim that is about to be withdrawn back to `open`; a report resolved longer ago can't reopen, so its unfinished release holds nothing back.
    Each report is then stamped released on its own outcome, which ends its hold: one that had to wait, or whose Storage delete failed, stays unstamped for an hourly sweep while the others are done.
    Each tick the sweep takes up to 100 unstamped reports resolved more than 15 minutes ago, in id order from where its last tick stopped, starting over once it reaches the end, and releases them a chapter at a time.
    Carrying on rather than re-reading the same first reports is what keeps reports that keep failing from crowding out the rest.
    A claim withdrawn back to `open` clears the stamp.
  - **Reports filed before this shipped hold nothing.**
    Their rows have no snapshot, and nothing backfills one.
- **One _open_ report per member per message.**
  A double-tap or an offline retry cannot queue the same message twice: it is answered with the report already open, and notifies no one — including after the message was deleted, since the replay is checked before the deleted-message refusal (above).
  Once a report is resolved the message can be reported again — a message dismissed as spam and then edited into harassment is a new report, not a duplicate.
- **Reports survive the reporter's account deletion**, rendering as "Deleted User".
  They are moderation history: a member must not be able to erase the record of a report by closing their account.
  See [`data-retention.md`](../data-retention.md).

### Officer action: removing a reported message

**Decision (#2311, option 1 — owner, 2026-09-22): an open report lets a `channels:manage` holder remove exactly the message it names, and nothing else.**
The report row is the capability.

Without this the queue was read-only for the case it exists for.
A member harassed in a DM reports the message; an officer can read the reported text in the queue, but `DELETE /v1/channels/messages/{id}` answers 403, because a DM admits only its two members and `channels:manage` — even `*` — does not reach one.
The reporter could block; the chapter could do nothing to the content.
Three answers were weighed:

1. **Report-scoped removal** — chosen.
   The narrowest expansion that makes the queue actionable, and it keeps "no officer reads the thread" true.
2. **No officer deletion in DMs; the remedy is the member** (block, or `members:remove`).
   No code, but the queue would then have to say plainly that a DM report is a signal for member action rather than a delete affordance, and the harassing content would stay in the recipient's history.
3. **Reported DM messages become officer-visible wholesale.**
   Rejected: it converts a report into a warrant over a private conversation.

The rules, `POST /v1/chat/reports/{id}/remove-message` (`channels:manage` on top of `members:view`, `@SubscriptionExempt()` with the rest of the controller):

- **A report about a DM does not open the DM to officers.**
  The capability authorizes one soft delete.
  It never opens a channel read, a thread, a pin list or the channel row: `assertChannelAccess` and every list surface take no report, and the route returns the resolved report, never the message.
  What an officer knows about the message is the evidence snapshot the report already carried.
  The response does carry the message's `channel_id` — an id, which every channel route still refuses — so the client can blank that one cached timeline instead of refetching every timeline it holds.
- **Not one of Frapp's entries in the audit log** (2026-11-17; the channel was removed on 2026-11-21, so this has nothing to apply to now): a report on an entry Frapp wrote in `#chapter-audit` can't remove it (403), as no delete can (§ [The audit log is system-write only](#the-audit-log-is-system-write-only)), and the queue offers no Remove on one; the officer marks it reviewed or dismisses it.
  A report on a member's post there, from before the channel was read-only, removes it as anywhere else.
- **In a 1:1 DM the removal can reveal the reporter to the sender** — the one inference § Report accepts.
  The sender sees their message removed, and the DM's other member is the only person who could have reported it.
  Accepted with this option (owner, 2026-09-22) as the cost of the chapter being able to act on a DM at all; the confirmation tells the officer before they remove: "The sender will see this message was removed.
  In a direct message they may be able to tell who reported it."
- **The route takes a report id and nothing else.**
  The report names the message; the client never does, so there is no second identifier to point at a sibling message.
  The grant is checked inside the shared predicate — `ChannelAccessService.assertMessageAccess` with an explicit `ReportedMessageGrant`, not a second authorization path — against the message it names, the caller's chapter, the message's channel resolving inside that chapter, and the caller's membership.
  The removal names itself to the predicate as a `delete` (a `modify` of the message); the grant takes a `read` or a `delete` and nothing else — never a post, thread reply, vote, close, answer, pin or flag — and a report never authorizes an edit or an upload.
- **Only an open report in the caller's chapter, and not one about the caller.**
  The report is read scoped to the chapter and without the reports about the caller (§ Report), so another chapter's report and a report about the officer are the same 404 as none.
  A report that is `reviewed` or `dismissed` grants nothing (409); an `actioned` one is answered by the report-level replay below, and never removes anything itself.
- **The report is claimed before the message is touched.**
  The named report moves `open` → `actioned` in one update conditional on `status = 'open'`, and only if that lands is the message removed — so the capability is checked when it is used, not only when it is read.
  A Mark reviewed or Dismiss that got there first leaves nothing to claim: 409, and nothing is removed.
  One that arrives after the claim is refused by its own conditional write (§ Report, Resolution is one-way).
  Every 4xx this route answers is therefore decided before the message changes.
- **The removal is an ordinary soft delete** — the same tombstone, `metadata` wipe and attachment purge as any delete (§ Edit and delete).
  Like every delete it clears the card's `payload` too, so a removed poll's options go with it (#1575).
  If it fails after the claim, the error is always returned, and what the report says depends on the failure.
  A 4xx is the access check refusing this officer before anything was written (for example, removed from the chapter after the request was admitted), so the claim is withdrawn — the report goes back to `open`, conditional on still carrying this request's own stamp — whatever state the message is in: a refusal is never reported as "already removed".
  Any other failure does not prove nothing was written, because the tombstone can commit and only the answer be lost, so the message is read again first.
  While it is still there (or the read fails too), the claim is withdrawn the same way, so a failed removal does not leave an `actioned` report over content that is still there, and the report is open for a retry.
  If it is gone, this request's own write may be what landed: the claim stands, the attachment purge the failed delete never reached runs, and the sibling sweep runs, so no report reopens over a removed message.
  The error is returned as an unknown outcome, and a retry gets the report-level replay's 200.
  A withdrawal that itself fails is logged as an error for a person to look at.
- **Every open report on the message closes with it.**
  Several members can report one message; once it is removed, all of their reports have been acted on.
  After the removal, one conditional update marks every open report on that message in the chapter `actioned`, stamped with the officer and the claim's timestamp, so no sibling is left open over a message that is gone.
  Running it after the delete also catches a report filed while the removal was in flight.
  If that update fails, the removal stands and the route answers 500; a retry takes the report-level replay below, which runs the sweep again.
- **Idempotent on the message.**
  A message that is already soft-deleted — by its sender, an officer's ordinary delete, a sibling report's removal, or an earlier attempt that failed after the delete landed — is not an error: nothing is written to it, the reports still close as `actioned`, and the response says `message_already_deleted: true`, so the queue reports "already removed" rather than claiming a removal it did not make, and without saying who removed it.
- **Idempotent on the report.**
  A report that is already `actioned` over a message that is gone — a sibling report's removal swept it, or this is a retry after a lost response — answers the same 200 with `message_already_deleted: true` (and sweeps the siblings again), rather than a 409 whose appearance would depend on which request got there first.
  A report that is `actioned` over a message still in place — closed with Mark actioned, or claimed by another officer's removal that has not yet deleted — is a 409: a resolved report grants nothing.
- **A hard-deleted message (`message_id` went NULL, by a channel delete or the import purge) on an open report is a 409.**
  The sibling sweep keys on `message_id`, so once it is NULL the other reports on that message cannot be found, and closing one alone would leave the rest open; there is also no removal to record.
  The officer closes each such report explicitly, as `actioned` (the queue's Mark actioned) or otherwise.
- **It applies to any channel type**, not only DMs: a reported message in a `PRIVATE` or `ROLE_GATED` channel the officer is not in is removable the same way.
  In a channel the officer can already read, the ordinary delete route does the same thing without a report.

### Block

- **A block is scoped to one chapter.**
  A member can belong to more than one chapter ([`multi-tenancy.md`](../multi-tenancy.md)), and blocking someone in one chapter says nothing about another chapter they may both belong to.
  Blocks are keyed on user ids, matching `chat_messages.sender_id`.
- **Blocking is silent, and nothing may become an oracle for it.**
  The blocked member is not told and must not be able to discover it.
  This is the whole point of the feature, and it is why the block table carries no RLS policy: a "read your own block list" policy scoped `blocker_user_id = auth.uid()` is one edit away from a symmetric version that tells an abuser exactly who has blocked them.

  The rule binds behavior, not just storage.
  **Any surface that refuses an action _because_ of a block leaks the block** — a distinct error on DM creation is enough to binary-search the roster and enumerate exactly who has blocked you.
  So a block is enforced by **not delivering**, never by refusing: the blocked member can still open a thread and send into it, and sees the ordinary success they would see anyway.
  Nothing they send reaches the blocker.

- **A member cannot block themselves, nor the system actor.**
  Blocking the system sender would silently mask the chapter welcome post and the poll-expiry notice, with nothing rendering as "blocked" to explain why — chapter features would simply appear broken.
  (A poll and its tally are _not_ in that set: `poll` is not a server-only kind, so they are authored by the member who created the poll.)
- **Blocking is reversible, and the unblock affordance is durable.**
  The blocked-members list, in the member's own settings in both apps, is the one place a block can always be undone; a tombstone in a thread the member may never reopen is not sufficient.

#### What a block does and does not hide

| Surface                                                                                                                                                                                                                                                                                                     | Blocked member's content                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Channel messages                                                                                                                                                                                                                                                                                            | Hidden — replaced by a tombstone ("Message from a member you blocked") whose only action is **Unblock** (owner, 2026-09-22). It does not expand in place: a server-masked row arrives with its content already withheld (§ The masking contract), so "expand" could only ever work on rows that happened to arrive over the live echo — a control that works on some rows and not others. Unblocking re-reads each cached thread that holds a masked copy of that member's messages (a channel's timeline, each message thread's replies, and an open thread's parent, #4451), newest page first and back page by page to the oldest masked copy the thread holds (a client holds the older pages a member scrolled through until the thread next reads its newest page from scratch, #1571), and swaps only those copies for the clear rows, into the cache as it stands when the response lands — never by re-running the thread's query, which would overwrite a message that arrived meanwhile. It reads at most 50 pages of 100; rows beyond that are dropped from the thread, masked copies with them, and load again, unmasked, when the member scrolls back to them (in a message thread's replies, once the thread is reopened). The re-read retries from the page it failed on before giving up, and if it still fails those copies offer **Reload**, which runs it again — never a tombstone with no way back                                                                                  |
| Direct messages                                                                                                                                                                                                                                                                                             | Hidden. The blocked member can still open a thread and send — refusing would be an oracle, see above — but nothing they send reaches the blocker, and nothing they send brings back a 1:1 DM the blocker hid (§ Direct Messages)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| The **pinned list, search results and bookmarks** (`GET /v1/channels/{id}/pins`, `GET /v1/search`, `GET /v1/bookmarks`)                                                                                                                                                                                     | Hidden, by the timeline's rule. The API masks the pinned list and search's message hits with the function it applies to channel messages (`maskBlockedMessages`), and bookmarks with its sibling over the bookmark projection (`maskBlockedBookmarkMessage`; both in `chat-block-mask.ts`, and bookmarks deliberately not through the first). Each reads the block list once per request. Every message row they serve carries `sender_blocked`; search's other sections carry no message and no flag. A masked row keeps its ids and time, so a search hit or a bookmark still opens its thread, where the message is a tombstone. It also keeps `is_pinned`, used only to count a hidden pin: no tombstone shows a pin. A masked search hit or bookmark shows the API's fallback text in place of the words. The pinned list leaves a blocked member's pins off and says how many it left off ([`writing.md`](../../ui/design-system/writing.md) owns the wording); it covers every pin in the channel, including one older than what the timeline has loaded (not built yet on web, which lists only the loaded timeline's pins: [#2780](https://github.com/pdcarlson/Frapp/issues/2780), which also covers the officer chat-admin page). A member can reach all three on web and on the phone. The pinned list is masked, not treated as an officer surface, because every member of the channel reads it, although only an officer can pin ([#2310](https://github.com/pdcarlson/Frapp/issues/2310)) |
| Reactions on the blocker's messages                                                                                                                                                                                                                                                                         | Hidden — **and on every other message the blocker sees**, since a reaction is its author's own text (`reaction:` plus up to 41 characters). Clients read reaction chips from `chat_message_actions` directly, so its SELECT policy does the hiding: it withholds a blocked member's `reaction:*` rows from the member who blocked them, over PostgREST and the Realtime echo alike, and changes nothing the blocked member reads (`chat_viewer_has_blocked`, `20260924170000`, #2494). Rows a client cached before the block can stay in its cache until the thread is next read from scratch (#1571, #6862), so both clients also drop a blocked reactor from every chip against a ready list (`visibleReactions`). While the list is loading or unavailable a chip shows only the viewer's own reactions and those of a member this client just unblocked (a confirmed change applies in every list state, below), failing closed the way held messages do. A chip therefore counts the reactors the viewer can see, not every reactor. The other way round, a thread read while the block stood holds none of that member's reactions, so after an unblock their earlier chips return on the thread's next read from scratch, not at once; new ones arrive live (#2632)                                                                                                                                                                                                                                |
| The **Important strip** (`GET /v1/channels/{id}/important` and its two writes)                                                                                                                                                                                                                              | Left out. A message the blocked member sent never counts toward the strip, and its excerpt and sender are never served, so the strip neither names them nor jumps to their tombstone. A message they only _flagged_ still counts, since a flag is chapter state (§ Message flags, Blocks), and the strip never says who flagged it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Unread and @-mention badges                                                                                                                                                                                                                                                                                 | Not raised. `get_channel_unread_counts` skips the blocked member's messages and mentions in that chapter, so they move neither a channel's unread and mention counts nor the app-icon badge (§ Read Receipts, #2521). Both clients re-read the counts when a block or unblock is confirmed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Chat rows in the **in-app notification history** (`GET /v1/notifications`)                                                                                                                                                                                                                                  | Hidden, including rows written before the block. No row is written for a message sent after it: the push worker leaves the blocker out of that message's audience, so there is no push either. A row written before it is withheld when the list is read, so the history agrees with the thread, which shows the same message as a tombstone; an unblock brings the rows back. Each chat row records its sender (`data.senderId`), and the list leaves out the chat rows of every member the caller has blocked in that chapter. A chat row written before rows recorded a sender (#2715) can't be traced to one, since it names the channel, not the message, so it is withheld from a member who has blocked anyone in that chapter: a list that can't be evaluated isn't an empty one. So is every chat row once the caller's block list is too long to name in one query (about 80 members). A block list that can't be read fails the request rather than serving the history unfiltered. Marking a withheld row read (`PATCH /v1/notifications/{id}/read`, for an id a client held from before the block) returns it without its title and body. Clients re-read the list when a block or unblock is confirmed. A push already delivered to the lock screen stays there. Non-chat rows are not hidden (the non-chat notifications row below). (Owner, 2026-09-27, [#2715](https://github.com/pdcarlson/Frapp/issues/2715#issuecomment-5858267138): mask on read)                                    |
| The **typing indicator** ("Paul is typing…")                                                                                                                                                                                                                                                                | Hidden. `typing` is a Broadcast on `chat:channel:<id>` that anyone who can read the channel may send, so the server delivers a blocked member's too. Both clients drop it before the indicator counts it (`visibleTypingUsers` in `@repo/chat-core/blocks`, #2496): it names the typist, and even an anonymous one in a two-person DM would tell the blocker, live, that the member they blocked is writing to them. The list rule is the reaction chips' rule: while the list is loading or unavailable, only a member this client just unblocked counts, and nobody else. The rule trusts the `userId` the sender's client puts in the broadcast, which the server does not check yet ([#2725](https://github.com/pdcarlson/Frapp/issues/2725)). Presence on the same topic isn't shown to members at all: only the push worker reads it ("Two presence topics" under § Messages)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Attachments on the blocked member's messages                                                                                                                                                                                                                                                                | Hidden, and not reachable. The attachments route answers as it does for a deleted message, so the tombstone leaves no download path behind it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| A blocked member's message **quoted in someone else's reply**                                                                                                                                                                                                                                               | Hidden. The quote reads "Message from a member you blocked" in place of the parent's author and text, whoever wrote the reply; a parent held while the list is loading or unavailable quotes as "Message hidden". A block that hid the message but let a reply print it would hide nothing (fail-closed rule, 2026-09-22, #2312 §1)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| A blocked member's message **forwarded in someone else's message** (#4864)                                                                                                                                                                                                                                  | Hidden; the forwarder's own comment is not. The forward keeps "Forwarded" and reads "Message from a member you blocked" in place of the original's author, text, GIF and file count ("Message hidden" while the list is loading or unavailable), and the API serves the copy masked (`sender_blocked`). Every other place that reads the copy goes through the same mask (`withForwardedMasked`): Chat home's preview, a push and its in-app row, a reply's quote and the reply being composed, and the thread header read "Forwarded a message" for a forward with no comment, and Copy text and Add to agenda offer nothing of the copy, in every app (one rule in `messageMenuInputFor`, #6997). A copy whose original was deleted holds nothing to hide and reads Original message was deleted                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| A blocked member's **link preview card** (#4806)                                                                                                                                                                                                                                                            | Hidden with their message: the masked row carries no `link_preview`, and the preview image read signs nothing for them.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Poll votes                                                                                                                                                                                                                                                                                                  | **Counted, not hidden.** A poll tally is chapter state, not a message; suppressing one vote would misreport the result to everyone                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| A **form's answers** in its creator's responses view (`GET /v1/channels/messages/{messageId}/form-responses`, #3926 step 4)                                                                                                                                                                                 | **Not hidden.** A member's answers are written to the form's creator, as a questionnaire's go to its owner, so a responder the creator blocked is still listed with their answers; leaving them out would misreport who answered, as hiding a vote would misreport a poll. A sign-up card names a blocked member's claim for the same reason ([integrations.md § Sign-up sheet cards](./integrations.md#sign-up-sheet-cards))                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| The blocked member's **polls on the poll routes** (`GET /v1/polls`, `GET /v1/polls/{messageId}`)                                                                                                                                                                                                            | Question and option text hidden, the poll itself kept. Each is masked in place, with its ids, timing, expiry and tallies intact and `sender_blocked` set, rather than left out of the list, since leaving it out would change the page's counts. The poll-expiry notice replies to the poll instead of quoting its question, so it does not bring the question back under the system actor, which cannot be blocked (#2495). Details: [`../polls.md`](../polls.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Points / task / event / service-hours / recruitment cards **authored by** the blocked member                                                                                                                                                                                                                | Hidden, like any other message they sent. These carry the acting member's `sender_id` (`PointsService`, `TaskService`, `EventService` through `EventAnnouncementService`, `ServiceEntryService` and `RushService` each pass the actor, not the system id), so they are masked by the same `sender_id` predicate as ordinary text. That is deliberate: their templates interpolate member free text — a task title, an event name, a points reason, an hours description, a candidate's name — so exempting them would hand a blocked member an unmaskable channel into the blocker's timeline. The chapter record itself is unaffected; chat is a notification surface for it, and the points, tasks, events, service hours and recruitment records remain the system of record                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Notifications from **non-chat modules** that quote the blocked member's text: a fine reason, a task title or rejection comment, a service-hours review comment, an event or invoice name, and the reminders built from them. Also the [Activity page](../activity.md)'s task, hours-approval and event rows | **Not hidden.** They arrive in full, as a push and as an in-app row, the same way the records themselves stay visible. A block is a chat control, and the chapter's own actions and records are unaffected by it. The cost is known: an officer a member has blocked can still reach them through a fine reason or a task title. The chat cards for those same actions are hidden (the row above), because chat is the surface a block governs. The Activity page's poll rows are chat, and are hidden: a blocked member's poll is left out (#3897). (Owner, 2026-09-23, [#2498](https://github.com/pdcarlson/Frapp/issues/2498))                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Messages from the **system actor** that merely name the blocked member                                                                                                                                                                                                                                      | Not hidden. `SYSTEM_SENDER_ID` is not blockable at all (above)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Officer moderation surfaces                                                                                                                                                                                                                                                                                 | **Not hidden.** A `channels:manage` holder reviewing a report sees the content as filed; a personal block must not blind an officer acting in their role                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Directory                                                                                                                                                                                                                                                                                                   | Not hidden. Blocking is a chat control, not a chapter-membership one                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |

### The masking contract

**The client applies its own block list.**
The server masks what it serves, but that is not sufficient on its own: the mobile and web chat threads also receive rows over a Supabase Realtime `postgres_changes` echo, which delivers the raw row.
Realtime does evaluate the subscriber's `SELECT` policy before delivering it, but a policy can only drop a row or deliver it whole, never swap in the API's tombstone and `sender_blocked`, and `chat_messages_select` carries no block clause.
A client that trusted only the server's projection would render a blocked member's _live_ messages in full.

Two rules follow, and both are load-bearing:

- **Nothing may key off the server's masking sentinel.**
  The sentinel is a rendering detail of one code path; a client that pattern-matches it inherits a contract the server never promised, and silently stops masking the day that string changes.
  What the server _does_ promise is a boolean: every message row `GET /v1/channels/{id}/messages` returns carries `sender_blocked`, set on every row rather than only the masked ones, so "this server does not mask" and "this message is fine" cannot be confused.
  The list itself is `GET /v1/chat/blocks`.
- **A block list that cannot be read is not an empty block list.**
  The read must be tri-state — ready, loading, unavailable — because a failed fetch that reads as "nobody is blocked" fails open on a safety feature.
  **While the list is loading _or_ unavailable**, messages that arrived by a path the server could not mask are held rather than rendered, and so are other members' reactions; a loading list is no more current than a failed one.
  When the list is unavailable the member is told so; while it is loading they are told only if something is actually held, since the first read usually lands first.

Holding the right messages requires knowing **how each row reached the cache**, which is provenance, not timing.
A `created_at` watermark cannot express it: the timestamp says when a row was _written_, never how it arrived, and an UPDATE echo re-delivers a row under the same `created_at` it was read with.
See #2315.
The shared normalizer records it directly: a row is server-evaluated exactly when it arrived carrying `sender_blocked` (`ChatMessage._blockEvaluated` in `@repo/chat-core`), and the realtime manager strips that field off every echo, so a Realtime row can never claim it.
Because a merge replaces the cached row, a later Realtime echo of it (an edit, a pin) makes it unevaluated again.
If the row it replaces was server-_masked_, the merge carries that verdict (`sender_blocked`) onto the echo, and the client tombstones it unless it has confirmed unblocking the sender.
The echo's body is exactly what the mask withheld, and a list that reads ready may predate a block made on another device.
Nothing dates the carried verdict against that unblock, so a member unblocked here and blocked again elsewhere shows when their masked row is echoed, until a list read succeeds — for a whole outage if the list is unavailable (#2499).

> **Corrected 2026-09-23 (#2315).**
> This paragraph used to argue first that REST and Realtime serialize `timestamptz` differently, so string-comparing them misclassifies.
> `@supabase/realtime-js` does pass `timestamptz` through untouched (`transformers.js`), but the Realtime server already sends ISO.
> A `postgres_changes` subscription on `chat_messages` against the local stack (Realtime `v2.113.4`, realtime-js `2.116.0`) delivered an inserted row's `created_at` as `"2026-09-23T01:49:55.661142+00:00"`, the same shape as `to_json(created_at)`.
> The provenance argument never depended on the format.

Three client rules complete the contract, each closing a way the rules above would misfire:

- **An echoed row is never re-evaluated by the server**, because the reconnect backfill and the polling fallback read only rows after the last-seen cursor, which every new-message (INSERT) echo advances; an UPDATE echo leaves it where it is (ADR-05).
  So a client remembers, for the session, which rows it already showed against a _ready_ list, and which server-cleared rows it showed while the list was loading or unavailable.
  Server-evaluated rows are included because an UPDATE echo of a REST row (a pin, an edit, a soft delete) replaces it unevaluated.
  A later outage does not take any of those back; only an unevaluated row that first arrives during the outage is held (`blockClearance` in `packages/chat-core/src/blocks.ts`).
  A block always outranks that memory.
  On web, the dashboard's cached first chunk keeps each row's server verdict so a cold load can paint, and a verdict is only as old as the read that produced it, not the cache write.
  So the cache also keeps the ids the last ready list read named, and a cold load applies them as a floor until the live list has been read (#2688).
  Anyone blocked as of that read is a tombstone in the cached rows from the first paint.
  The residual is a block made on another device after the last ready list read web made while `/chat` was open (a read by `/profile`'s Blocked members card alone is not persisted): it shows in the cached rows until the list or a live read of the channel lands, and for the whole session with the list unreadable, the same shape as #2499.
- **A block or unblock the server confirmed applies at once, in every list state** — a blocked member's rows tombstone, and an unblocked member's rows and reactions show, even while the list is loading or unavailable.
  It is kept beside the list rather than written into it, so it can neither flip an unavailable list to ready nor be undone by a read that was already in flight when it was made; a read that started after it is the server's answer again (`useBlockedUserIds` in `@repo/hooks`).
- **A ready list contradicted by the server is re-read.**
  A REST row masked for a sender the ready list does not name is what a block made on another device looks like, so the client re-reads the list once per such set of masked rows, and forgets the set once a ready list stops being contradicted.
  A sender this client unblocked still counts: a masked row that arrives after the unblock is what the same member blocked again elsewhere looks like.
  A tombstone keeps offering Unblock unless this client itself confirmed the unblock.

### Timeouts

**Decision (Paul's go, relayed by Shawn, 2026-11-25, #6006: against spamming):** an officer can stop a member posting for a while, as Discord's Timeout does. Automatic spam detection that would suggest one is [#3791](https://github.com/frapplive/Frapp/issues/3791).

- **Who.** Holders of `members:timeout` (or `*`), a permission of its own switched on per tier or role in Roles ([`rbac.md`](../rbac.md#permission-model)), in a chapter or a council (a council's catalog shares it). New chapters give it to the top two starting tiers, the officers who manage channels; migration `20261125014212_chat_timeouts.sql` gave it to every existing tier and role holding `channels:manage`. **Rank:** only on a member ranked below the caller, never yourself, and never a `*` holder (the President), whoever asks ([`rbac.md` § Rank](../rbac.md#rank)). Lifting one early is under the same rule.
- **What it stops.** For 5 minutes, 1 hour, 1 day or 1 week, the member can't post or react in the chapter's channels, threads included: a message, an edit, a file, a card or poll posted into a channel, a forward into a channel, and a scheduled send (one due during the timeout fails and stays in the member's list, "didn't send", to edit or send again). Each refusal is a `403` with code `chat.timed_out`, which the clients word ("You're timed out, so you can't post or react in channels right now."); while it runs, the clients don't let the member post, run a `/` command or add anything to a message in a channel. A record a `/` command makes outside chat (`/points`, `/hours`, `/task`) is not a channel write: sent straight to the API it is still made, and only its card in the channel is refused, as when a card can't post for any other reason (`card_posted: false`).
- **What it leaves alone.** DMs and group DMs, which a timeout doesn't reach. Reading everything. Voting in a poll, answering a form, claiming a sign-up and RSVPing: they add nothing anyone can be spammed with. Deleting their own messages, and closing their own poll.
- **Where it's enforced.** `ChannelAccessService.assertChannelAccess`, the one channel check every write path calls, refuses a `post`, a `thread` reply and a `react` (an emoji reaction, a read to the channel predicate otherwise) in a channel while `members.chat_timeout_until` is still ahead. It reads the member row it already fetched, so the hot path pays no query. The time passing is the end: nothing has to run for the member to post again.
- **Where an officer does it.** From any of the member's messages and from their profile, on web and on the phone. The officer picks how long (one of the four, 1 hour by default) and may add a reason up to 200 characters the member sees; for a member already timed out they see until when and can lift it instead. The member's profile is read first (`viewer_can_timeout`), so an officer who picks a member ranked too high is told "You can only time out members ranked below you." before anything is sent. Giving a new timeout replaces the running one.
- **What the member sees.** In a channel, where they would post, "You're timed out until 3:40 PM" ("tomorrow at …", the weekday within the week, else the date) with "Reason: …", as for any channel the member can't post in. Their own profile, and the profile to an officer who can time out, says "Timed out until …". `GET /v1/chat/timeout` is the member's own read: the apps re-read it the moment a write comes back `chat.timed_out`, every minute while one runs (so a lift reaches the composer within a minute), and otherwise on focus and every five minutes.
- **Push.** The member is pushed when it starts ("Timed out for 1 hour" / "Paul Carlson timed you out of the chapter's channels. Reason: …"), when an officer lifts it ("Timeout lifted"), and when it runs out ("Timeout over", from a one-minute sweep, so up to a minute after it ends). They go out under `moderation`, which no notification switch silences, as a reminder's doesn't.
- **Record.** Each timeout and each lift writes a chapter audit row (`member_timed_out`, with the length and the end; `member_timeout_lifted`), which the chapter's Logs list under Members. The row carries no reason: Logs is read by `chapter-config:view` holders who may not be able to time out.
- **Who sees the reason.** The member and anyone who can time out. The columns live on `members`, which no member's token reads; the API strips them from the Directory and from a role save, and serves them only on a profile read to those two.

### Mutes

**Decision (Winston's ask and picks, 2026-11-30, #6334):** an officer can stop a member posting in one channel, or in all of the chapter's channels (a timeout with no end), until they unmute them, beside the chapter-wide, timed [timeout](#timeouts). Slack's channel posting restrictions and Telegram's restrict-member are the models; Discord does the same with a per-channel permission override.

- **Who.** Holders of `members:mute` (or `*`), a permission of its own beside `members:timeout` ([`rbac.md`](../rbac.md#permission-model)), in a chapter or a council. New chapters give it to the top two starting tiers, with `members:timeout`; migration `20261130215135_chat_mutes.sql` gave it to every existing tier and role holding `members:timeout`. A chapter can also hand both to anyone, cabinet or not, with the seeded **Moderator** role, which has a tier of its own between the chairs and the members ([`rbac.md` § Permission model](../rbac.md#permission-model)). **Rank:** a timeout's rule, one function for both (`chatTimeoutBlock`): only a member ranked below the caller, never yourself, never a `*` holder (the President). Unmuting is under the same rule. Both the officer and the member must read the channel, so a mute never names a channel to someone who can't see it ("They can't see this channel, so there's nothing to mute."); a member who has since lost access is still unmuted, without a push.
- **Where.** One channel, or all channels: a mute on all channels reaches every chapter channel, threads included, including channels made after it, and never a DM. A member can have one mute per channel and one on all channels at once; each is lifted on its own.
- **What it stops.** Where it reaches, threads included, the same writes a timeout stops: a post, a thread reply and a reaction. Each refusal is a `403` with code `chat.muted`, which the clients word ("You're muted in this channel, so you can't post or react here."); a scheduled send due there fails and stays in the member's list, as under a timeout. It has no end of its own: it holds until an officer unmutes them.
- **What it leaves alone.** For a channel mute, every other channel. DMs and group DMs, which can't be muted. Reading the channel. Voting, answering a form, claiming a sign-up and RSVPing there, and deleting their own messages, as under a timeout.
- **Where it's enforced.** `ChannelAccessService.assertChannelAccess`, after the timeout check: on a `post`, `thread` or `react` in a channel (never a DM), one read of `chat_mutes` for a mute on this channel or on all channels (`channel_id` null). A mute never holds on a `*` holder. Reads and DMs pay nothing. The table has RLS on and no policy, so only the API reads or writes it; deleting the channel or the membership deletes the mute.
- **Where an officer does it.** On web and on the phone. From any of the member's messages: where (the message's channel, or all channels) and an optional reason up to 200 characters the member sees; a member already muted there shows as muted and can be unmuted instead. From the profile: mute in all channels, while there's no such mute, and unmute each mute the member has (all channels first, then each channel). As for a timeout, the member's profile is read first (`viewer_can_mute`) and the officer is told "You can only mute members ranked below you." before anything is sent. Muting again with a new reason replaces the reason, and logs and pushes nothing new.
- **What the member sees.** Where the mute reaches, where they would post, "You're muted in #general" (or "You're muted in all channels"), with "Reason: …"; a running timeout's line wins, since it reaches every channel. `GET /v1/chat/timeout` carries their mutes beside their timeout (`mutes: [{ channel_id, reason }]`, `channel_id` null for all channels), re-read the moment a write comes back `chat.muted`, and every minute while any mute holds, so an unmute reaches the composer within a minute. Their own profile, and the profile to an officer who can mute, lists "Muted in all channels · reason" and "Muted in #general · reason" for each channel the viewer can see: the read serves channel ids (`chat_mutes`) and each client names them from its own channel list, leaving out any it doesn't have.
- **Push.** The member is pushed when muted ("Muted in #general" / "Paul Carlson muted you in #general. Reason: …"; "Muted in every channel") and unmuted ("Unmuted in #general"; "Unmuted everywhere"), under `moderation`, which no notification switch silences.
- **Record.** Each mute and each unmute writes a chapter audit row (`member_muted`, `member_unmuted`, with the channel's name or "every channel"), which Logs lists under Members, naming the member and the channel. As for a timeout, the row carries no reason; Logs also shows a timeout's length.

### No pre-post content filter

**Decision (owner, 2026-09-28): nothing screens a message before it posts.**
Guideline 1.2 lists "a method for filtering objectionable material from being posted" beside report and block.
Frapp's answer is the combination it already ships, not a filter:

- the Terms' zero-tolerance clause (#2302), which a member must accept to join a chapter.
  Members from before #2302 are asked by an in-app prompt that the server doesn't enforce ([`legal.md`](../legal.md#acceptance-record) § Acceptance record);
- report (§ Report);
- block (§ Block);
- officer removal of a reported message (§ Officer action).

The owner's reason: Frapp is chat for fraternities and sororities, and swearing is normal there.
The App Review note states this answer ([`apps/mobile/store/README.md`](../../../apps/mobile/store/README.md) § Review notes).

### Retention and authorization

- `chat_message_reports` and `chat_member_blocks` both have RLS enabled with **zero policies**.
  No client reads either table directly; the API reaches them with the service-role key.
  For these two tables that default-deny is the safety guarantee rather than the convention — see the argument in `20260915210000_chat_reports_and_blocks.sql`.
- Account deletion purges a member's **own** block list and keeps everything else — blocks against them, reports they filed, and reports about them.
  The reasoning is in [`data-retention.md`](../data-retention.md#individual-account-deletion) § Individual Account Deletion, which owns the erasure contract; read it there rather than here, so the two cannot drift.

## Announcements

- The `#announcements` channel is special: everyone reads it, and only the tiers and roles on its who-can-post list send messages (the top two starting tiers in a new chapter).
- Posting to `#announcements` pushes every chapter member once, through the chat push worker (the only chat push path since #2771), at `URGENT` and titled `Announcement from <Sender>`.
  It respects each member's own level for the channel or kind, skips members who have the channel open, and leaves out those who have blocked the author (§ [What a block does and does not hide](#what-a-block-does-and-does-not-hide)).
  `URGENT` is exempt from the quiet-hours downgrade, so the announcement default of `all` is only sound where every member can already read the channel and not just anyone can post to it: a channel counts as announcements only when it is **PUBLIC and `is_read_only`** with `announcements` in its name, the seeded `#announcements` included (`isAnnouncementChannel` in `@repo/validation`).
  A `PRIVATE`, `ROLE_GATED` or group-DM channel whose name contains `announcements`, or one anyone can post in (`#announcements` with read-only switched off included), gets ordinary channel pushes instead (#1008, #2771).
  The full rule chain is in [`../notifications.md`](../notifications.md#chat-notification-preferences).
- **A quote reply is a post** (#3722, 2026-11-11).
  Whoever may post in a channel may quote-reply there (`reply_to_id`), and whoever may not is refused at the same gate: `ChatService.sendMessage` authorizes the send as a `post` and has no separate reply rule.
  So in `#announcements` the tiers and roles on its who-can-post list may quote each other, and every other member still cannot post there at all.
  Both clients offer Reply exactly where `can_post` is true (`channelAllowsReplies`).
  ("In-thread reply" in older text means this quote-reply; message threads are a separate shape, below.)
  Two server-side writers store a reply where the reader could not: the poll-expiry notice (`PollService.announceExpiry`), which replies to the poll it announces because the quote is the only thing that names the poll without re-posting its author's text under the unblockable system actor ([`../polls.md`](../polls.md), #2495), and the Discord archive importer, which carries over the reply links in the history it imports.
  - Until #3722 the rule was: "Announcement messages cannot be replied to in-thread", keyed off `is_read_only` and holding for a member on the posting list and the President's `*` alike (`allowsInThreadReplies`).
    #3722 made a who-can-post list the only posting restriction, and a channel the Alumni role reads without posting now carries one, so keeping the old rule would have taken quote replies away from every member there.
    Changed in #3722 by Claude for pdcarlson, 2026-11-11; pending Paul.
- **Message threads are allowed under announcements** (#3785, Winston's pick 2026-11-10).
  Any member who can read the channel may start a thread on an announcement or reply in one; only officers still post top-level, and quote replies follow posting, as above.
  Discord's announcement threads and Telegram's channel comments work the same way.
  Paul's recorded rule was that no member threads an announcement.
  - Overridden in #4027 by whewitt-frapp, 2026-11-10; pending Paul.
- **A refused quote reply gets 403**, the same answer as a refused top-level post ("You do not have access to this channel"), because it is refused by the same channel-access gate.
  A cross-channel `reply_to_id` is still a 400 (above).

### The audit log is system-write only

**Removed 2026-11-21.** `#chapter-audit` no longer exists: migration `20261121001755` deleted every channel flagged `is_audit_log` and dropped the `chat_channels_flag_audit_log` trigger, new chapters are not seeded one, and the audit mirror (`ChatBridgeWorkerService`) is gone. Officers read `chapter_audit_log` on the Logs page in Chapter settings instead ([`../settings/README.md` § Audit Rules](../settings/README.md#audit-rules)). The `is_audit_log` column and the code that reads it are still in place, unreachable, until #5808 removes them (along with the name-keyed `chapter-audit` checks: `builtInChannelDefault` and `isSystemChannel` still treat a channel by that name as the old one); the rules below describe that code and are kept as history.

`#chapter-audit` is the chapter's record of officer changes, so only Frapp posts in it (#3909).

- **The channel is marked by `chat_channels.is_audit_log`**, set when the chapter is created (`DEFAULT_CHANNELS`) and backfilled onto existing chapters' seeded `#chapter-audit` (migration `20261109210000`).
  At most one per chapter (a partial unique index).
  What it gates on is the flag, not the name: the post gate, the Chat settings locks and the audit mirror's lookup (`findAuditLog`) all read `is_audit_log`, so a second channel that only shares the name can't move the feed or take the lock.
  The name still decides two things: a `#chapter-audit` seeded into a new chapter (one under an hour old) with no flagged channel is flagged at insert (the `chat_channels_flag_audit_log` trigger, so an older API's seeding is covered;
  a channel an officer or an import makes later with that name stays ordinary), and the push default (`builtInChannelDefault`) and the clients' system-channel treatment (`isSystemChannel`) still match the name ([#3910](https://github.com/pdcarlson/Frapp/issues/3910)).
- **No member writes in it, whatever they hold.**
  `canAccessChannel` refuses every `post` and `vote` in a flagged channel ahead of the read-only gate, so `*` and every posting list are refused too (403, a quote reply included), and so are an upload URL and a poll.
  Frapp's record there can't be altered or erased (2026-11-17), `channels:manage` and the President included: nobody deletes one of the entries Frapp wrote (a `system_audit` row, or anything the system actor sent), even through a report, and nothing in the channel takes a new pin or flag, since either would raise one line over the rest of the record (403 "The audit log is read-only. Only Frapp posts in it, its entries can’t be removed, and nothing in it can be flagged or pinned.").
  Taking a pin or a flag off is allowed, so one added before the channel became read-only can still go.
  A member's post from before then is not part of the record: its author, a `channels:manage` holder, or an officer acting on an open report can still delete it, as in any channel.
  The rule is `auditLogAllowsChange` in `@repo/validation`, which `ChannelAccessService.assertMessageAccess` applies with the message in hand and both clients read to decide what they offer: no Delete on an entry, Flag only to take one off, Pin only to unpin, and no Remove in the report queue on a report about an entry.
  Reads and reactions are unaffected.
  The audit mirror (`ChatBridgeWorkerService`) inserts its `system_audit` rows through the message repository and never passes this gate, which is what leaves it the only writer.
  The Discord importer, the other server path that inserts history directly, refuses the audit log as a merge target (the mapping save and the import worker both check, and the worker also stops if a channel it creates turns out to be the audit log), and the import wizard never offers or defaults to it.
  Its name still counts as taken, so a new channel that would share it is flagged as a clash.
- **Chat settings lock it.**
  `PATCH /v1/channels/:id` refuses switching its read-only off (400 "The audit log channel is always read-only") and a rename (400 "The audit log channel can't be renamed"), and `DELETE /v1/channels/:id` refuses it (400 "The audit log channel can't be deleted");
  its description, category and push default stay editable.
  Chat settings offer neither renaming it nor switching its read-only off, and say why.
- **No member can post there**, on web or the phone; they are told `Only Frapp posts here: it's the chapter's audit log.` (`@repo/chat-core/audit-log-copy`) The clients read the flag off the channel row (`is_audit_log`), and also get `can_post: false` from the server.

## Slash Commands and Integrations

Slash commands turn chat into the dispatcher for the ops modules that have a message-shaped action.
The full command catalog, slash-command dispatch path (simple vs heavy commands), announcement gating, vote-change semantics, and the rich-message renderer registry are specified in [integrations.md](./integrations.md).
Push-notification behavior for chat lives in [../notifications.md](../notifications.md).

## Message Persistence

Every message is written to `chat_messages` in Postgres **first**, and reaches connected clients only as a consequence of that write — Realtime replicates the row to the channel's Postgres Changes subscribers.
The API performs no separate publish step (ADR-02; see `spec/ui/resilience/message-delivery.md#receiving-messages-realtime`).
If realtime delivery fails, the message is still persisted and will appear on the next history fetch or page refresh.

## Read Receipts

Each user's last-read timestamp per channel is tracked in a `channel_read_receipts` table.
It drives the member's own unread counts, and, in a direct conversation, whether the people in it have read what they sent (§ Shown to the sender).
Opening a channel stamps the cursor to server `now()`, and so do hiding a 1:1 DM (§ Direct Messages), Mark as read in the row menu (§ Sidebar arrangement), leaving the channel again, a message from someone else arriving in the thread the member is looking at (its thread focused, the app or tab in front of them;
at most once every 8 s per channel while they stay, the newest message always stamped, and at once when they leave or the tab or app goes out of view, #5937), and the app coming back to the foreground or its realtime connection recovering while they look at one (#3698, [§ Channel list previews](#channel-list-previews) "Freshness");
there is no mark-read-to-a-specific-message.
A DM the member has hidden has no row in `GET /v1/channels/unread` at all while it stays hidden, so it lights no badge.

**Mark unread** (#3723) moves the cursor the other way: `POST /v1/channels/messages/{messageId}/unread` sets it to one millisecond before that message, so the message and everything after it count again, as Discord's and Slack's Mark unread do.
It needs only read access to the channel, refuses a thread reply (which never counts in its channel) and a deleted message, and clears no notification.
A member can mark someone else's message unread on web and on the phone (never their own or an imported row, which never count).
On the phone, marking unread leaves the conversation, as Slack's phone app does (web stays on it); either way it holds the channel unread until it is next opened: no stamp on leaving, and none from the app-wide activity handler, even one it had queued (`holdChannelUnread`).
The unread write is also ordered after any read stamp still pending: Mark as read and Mark unread share one mutation scope, and Mark unread waits for the activity handler's round in flight.
A failure is an alert.

Unread count per channel = messages created after that cursor, **excluding the cases that would otherwise make the badge wrong**:

- **The viewer's own messages never count.**
  Otherwise posting would light up your own badge until you reopened the channel you had just posted in.
- **Deleted messages never count.**
  A badge that survives the deletion of the only message behind it cannot be cleared by reading.
- **Messages from a member the viewer has blocked in this chapter never count** (#2521).
  Nothing a blocked member sends reaches the blocker (§ What a block does and does not hide), and a badge that rises for a thread that opens onto tombstones is exactly that signal.
  Only the viewer's own block rows are read, so the blocked member's counts do not change; and since the cursor does not move while the block stands, an unblock puts those messages back on the badge.

A member with no receipt for a channel has never opened it, so **every** message counts rather than none.

- **`kind = 'imported'` never counts.**
  An archive is history the chapter imported, not messages anyone sent them, and the rule above would otherwise hand every member a badge the size of the import that no amount of reading could clear.
  This is stated explicitly in `get_channel_unread_counts` rather than left to fall out of the nullable-sender comparison, which excluded it only as an artefact of `NULL <> uuid` being NULL.

- **`#chapter-audit` entries never count** (owner decision, 2026-11-06: audit entries arrive silently). The channel and its mirror were removed on 2026-11-21 (§ [The audit log is system-write only](#the-audit-log-is-system-write-only)), so no new mirror row is written; this bullet describes the rule while its code remains.
  A `system_audit` row the audit mirror wrote, keyed `client_message_id = 'audit:<id>'` (`auditMirrorClientId`), is a log line, not a message to anyone.
  The server's other `system_audit` notices (a poll closing, the chapter welcome) are addressed to members and still count.

Mention count is the subset of that same set which mentions the viewer, plus every message-thread reply in the channel that mentions them and is newer than both the channel's cursor and their read of that thread (§ Messages → Message threads).
A thread reply is never in the unread set itself.

Both are computed server-side by `get_channel_unread_counts` and served from `GET /v1/channels/unread`, which returns one row per channel the caller can read — including channels with nothing unread, as zero.
Clients MUST NOT re-derive either number locally: a second definition would disagree with this one on exactly the cases above.

### Shown to the sender

(Paul, 2026-11-18, [#5519](https://github.com/pdcarlson/Frapp/issues/5519): "just for DMs".)

In a DM or group DM whose last message is the viewer's own, the conversation's row in the list shows whether that message is **sent** or **read**, on web and on the phone; a screen reader hears "Sent" or "Read".
Someone else's last message, a channel, an audit line and an imported message show neither.
This follows WhatsApp's ticks; iMessage says the same in words under the bubble.

- **Read** means the other member's read cursor is at or after the message (anything that stamps it, listed above: opening the conversation, Mark as read, hiding a 1:1 DM).
  Mark unread moves it back, and the row says sent again.
- **A group DM** is read only once **every** other member has read it, WhatsApp's group rule.
  iMessage and Slack draw nothing in groups, and Messenger draws each reader's face, which would expose who read what; neither was chosen (Paul, 2026-11-18).
- **The Read receipts switch** (`user_settings.read_receipts`, on by default) is two-way, as Paul picked: off, a member's reads are never reported to anyone, and they are told about no one's, so their own messages say sent only.
  A member with it off never counts as having read a group's message, so that group stays at sent.
  A member sets it in the chat settings on both apps, and it follows them across devices (`PATCH /v1/settings` `read_receipts`; `useReadReceiptsSetting` in `@repo/hooks`).
- **A member who blocked the sender** never counts as having read it: a block withholds the sender's messages from them, so their cursor passing it says nothing.
- **What leaves the server** is the one word, on the caller's own last message: `read_status` on `GET /v1/channels/latest`, decided in `get_channel_latest_messages` (`20261118173407`).
  No read time is ever served, and the read is filtered to channels the caller can read like every other preview, so nobody outside a conversation learns anything about it.
  An older server sends no `read_status`, and the row then shows neither sent nor read and keeps "You:".
- **Freshness.**
  The check refreshes with the previews (§ Channel list previews, "Freshness"), and once a switch change has saved.
  It does not flip the moment the other member reads, since nothing pings the sender then; that, and "Read" under the viewer's own message inside the open conversation, are [#5532](https://github.com/pdcarlson/Frapp/issues/5532).
  A message still queued in the outbox is not on the row at all yet (the row is the server's latest), so there is no "sending" mark ([#5533](https://github.com/pdcarlson/Frapp/issues/5533)).

### Where the unread start

(Paul, 2026-11-25, [#6052](https://github.com/pdcarlson/Frapp/issues/6052), from Winston's feedback: "like discord".)

A channel or DM opened with unread messages shows where they start, as Discord and Slack do, on web and the phone alike.
The look is [`components.md` § New messages divider](../../ui/design-system/components.md#11-signature-surfaces) and the words [`writing.md`](../../ui/design-system/writing.md); the rules are `new-messages.ts` and the per-visit state `useNewMessages`, both in `@repo/hooks`, which both threads use.

- **Taken once a visit, as the channel opens.**
  Opening stamps the cursor to `now()` (above), and so does every message that lands while the member looks, so the thread does not read the live cursor.
  It takes the count and the cursor from what `GET /v1/channels/unread` said as the channel opened (`last_read_at` on each row since `20261126001026`, the cursor the count was taken from), the answer the app already holds for the channel list, and keeps both for the visit.
  No stamp after that moves the divider or changes the pill's count while the member reads.
  A visit is an open of the channel: switching to it, or the conversation coming back into view after the member left it, since leaving stamped it read.
  Coming back from a screen opened over the conversation, without leaving it, is the same visit.
  The stamp that opens a visit asks for what it replaced (`POST /v1/channels/{id}/read?previous=true`, 2026-12-03, [#6081](https://github.com/frapplive/Frapp/issues/6081)): the cursor and counts just before it, by the counts' own rules. A visit whose counts mark nothing takes that answer instead: a channel opened before the counts first answer (a web reload, whose first answer may already include the open's own stamp), a phone launched cold from a push (no counts held), and one resumed from a push on counts it held from before, that said nothing new. Counts that mark something are kept, since they are what the member saw on the channel list, so a phone resumed on stale counts that did mark something still shows a pill count from before; the line itself lands right, as it is placed by the cursor and the first unread's time. Only that stamp asks: the re-stamps as messages land, and the stamp on coming back from a screen opened over the conversation, don't.
- **The divider** goes above the first message after that cursor that is someone else's and has something to read: the viewer's own messages, deleted messages, a blocked member's tombstones, imported archive messages and `#chapter-audit` entries are skipped, as they never count.
  The first unread message always names its author, as after a day divider.
  Nothing is drawn when the count was zero, or for a channel the member never opened (no cursor): the server counts a never-opened channel's whole history, and a line above its first message would send a new member to the start of the channel, so it opens at its newest message as Slack does for a channel just joined.
- **Opening** lands at the divider, so a long stretch of unread is read from where it starts, and a stretch shorter than a screen sits at the newest message (the list cannot scroll past its end).
  When the unread start further back than the loaded history, the thread reads older pages for the first one (up to ten pages of 100) and lands there, as Discord and Slack open on the first unread however far back.
  The counts also say when the first unread message was sent (`first_unread_at`, 2026-12-03, #6660), so a loaded message at or before that time is the first unread even when the loaded rows don't reach back to the cursor: a channel with more imported history than one page after the cursor opens on its one new message without paging back through the import. A copy of the counts from before newer messages arrived still holds the true first unread for its cursor, so it pages back when that message isn't loaded.
  It lands as soon as the divider's row is loaded, also when the counts or the unread rows arrive after the first rows drew (a reconnect backfill under a cached page), as long as the member has not moved the thread themselves this visit (a wheel, a touch drag, a scrollbar drag, a scrolling key outside a text field, or a jump they asked for such as a reply quote or a pin): once they have, nothing moves them, and the pill (below) points the way instead.
  Only their own scrolling counts: a range the list reports by itself, such as a fresh list drawn from its top before it scrolls, does not stop the landing.
  For 1.5 seconds after landing the thread holds it: if the rows settling carry the list off the divider, up into older messages or down past it short of the newest message, it scrolls back to the divider, up to three times, unless the member moves the list (2026-12-03).
  A list left at the newest message with the divider above it (Jump to latest, the member's own send) is never pulled back.
  A jump to one message (a search hit, a bookmark, a link, a push naming a message) owns where its open lands; the divider is still drawn. So does bringing a conversation back at the member's place (#6641).
- **The pill** shows while the divider is out of view: `12 new messages`, which way they are (above, including history not loaded yet, or below when the member scrolled back above it), and `Mark as read`.
  The count is the server's `unread_count` as the channel opened, never re-counted on the client, `99+` past 99.
  Choosing it brings the divider into view at the start of the unread, reading older pages for it first when it is not loaded yet (up to ten pages of 100, then as far as it got).
  It goes away for the rest of the visit once the member has seen the divider and then reached the newest message, since nothing new is left to point at.
- **Mark as read** stamps the cursor again (opening already did) and takes the pill and the divider away for the visit, as Discord's does.
- **With Jump to latest.**
  Jump to latest keeps its job, the newest message and anything that lands below the reader ([`components.md`](../../ui/design-system/components.md) § New messages pill).
  The pill goes to where the unread started.
  Messages arriving while the member reads never move the divider or join the pill's count; they are Jump to latest's.

### Before the counts arrive (mobile)

On open and on resume the counts request is one of several sent at once and can take seconds (#3728).
Until it answers, the phone shows what it already has (Shawn, 2026-11-10, #4006), laid over the counts by `useShownUnreadCounts`:

- **The last answer.**
  Each answer from `GET /v1/channels/unread` is saved on the phone per member and chapter ([`caching.md`](../../ui/resilience/caching.md) lists it), and stands in while the request has not answered.
  Signing out forgets it, so a first launch and the first after signing in have none.
  The channel list itself is not saved, so on a cold start the unread marks appear with the list, not ahead of it.
- **The last notification levels** (Shawn, 2026-12-03, #6471).
  A muted channel's plain unread shows quietly (§ Sidebar arrangement, A muted channel stays quiet), so the levels are saved beside the counts and stand in while `GET /v1/channels/notification-preferences` has not answered, read by `useShownMuteLevels`.
  Without them every plain unread would wait on that request.
  A first launch, or the first after signing in, has none: plain unread stays quiet until the levels answer, except a channel the tray lights (below), since a muted channel pushes only what addresses the member.
- **Chat pushes still in the tray.**
  At launch and each time the app returns from the background, a channel with a chat push in the tray that reads as fully read, or has no count yet, is shown as one unread.
  A push names only its channel, so no mention is claimed and a channel that already has a count keeps it.
  The thread on screen is left out, since coming forward stamps it read.

This is a placeholder, not a second definition of unread, and the server's answer always wins:

- Nothing is written into the cached counts.
  The request goes out as it always did, and once it answers the saved answer is no longer shown; the tray stops lighting a channel at the first answer after that tray read, so a channel read on another device goes dark then.
- A failed request reads as failed: the counts are unavailable, not the saved ones.
- **Unread only** (§ Sidebar arrangement) hides nothing while the counts shown are the saved ones.
- Chat home, Messages and the app icon badge read the same overlay, so they agree.
  The tray is cleared on the server's answers only ([`../notifications.md` § Notification Grouping](../notifications.md#notification-grouping)), and only a server answer is saved.

### Mentions

`chat_messages.mentions` holds the `users.id` of everyone mentioned in the body, resolved **server-side at send time** against the chapter roster, and, on a reply, the author of the message it quotes.
This is a security boundary rather than a convenience: a mention overrides a per-channel mute in the push rules, so a client-supplied list would let any member force a push to any other member in a channel they had deliberately muted.

**A reply mentions the author it quotes** (#3844;
Shawn's beta ask, matching Discord's default "@ON" when replying), so it notifies them as an `@` does: the push, the channel's `@ N` count (`GET /v1/channels/unread`), the notification row and the highlight all read this one list, and a reply that also `@`s them lists them once.
Not for a reply to yourself, to a deleted message, or to a system row or an imported one with no linked member (`replyPingTarget` in `ChatMentionService`).
An edit keeps the ping as the send stored it: it is not re-decided, so deleting the quoted message later does not take it off the author's badge, and a reply sent before this rule does not gain one.
There is no block check here, as a typed `@` has none, because `mentions` reaches the replier and a missing author would tell them they were blocked (§ Report and block); the push worker drops a recipient who blocked the sender, and the unread counts skip a blocked member's messages.
Nor a read check here: the push worker sends only to members who can read the channel, and the send narrows every mention to them, as below.

**A mention reaches only members who can read the channel** (Shawn, 2026-12-04, #6783: "[I] should not be able to add them").
Names still resolve against the chapter roster, so `@Jane` means the same member in every channel and a Jane who can't read this one is never swapped for another; only then are the members who can't read it dropped from `mentions` (`ChatMentionService.onlyReaders`), so they get no push, badge or highlight. Their name then shows as plain text, not as a mention, wherever the message shows, on web and on the phone: each surface reads mentions against the roster and role names, so a role name with a space in it is shown whole (`@New Member`, never `@New`) ([#7602](https://github.com/frapplive/Frapp/issues/7602)). A row the server has not confirmed yet still shows every `@`-token of a message that mentions anyone as a mention ([#6794](https://github.com/frapplive/Frapp/issues/6794)).
A role, tier, group, `@everyone` or `@here` reaches its holders who can read it.
"Can read" is one rule: `canReadAs` in `channel-access.service.ts`, which the push worker's audience, the channel's member list and `readersOf` all use, so who the picker offers, who is stored and who is notified can't disagree.
A failed read of who can read keeps the chapter-wide mentions: a stored mention of a non-reader is inert, since the push worker drops them by the same rule.
An edit narrows its new body's mentions the same way; what it keeps from the send (the reply ping) is kept as stored.
Slack warns "X isn't in this channel" and offers to add them, and Discord lets the mention through to someone who never sees it; Shawn asked for the stricter one: the picker doesn't offer them at all, and adding someone to a channel from the composer isn't part of it.
A quote reply and a thread-reply push cannot overlap, since a thread reply carries no `reply_to_id` (§ Messages → Message threads).
There is no per-reply or member-side switch yet.

Resolution is tiered and fails closed — exact user id, exact display name, name without spaces, first word, unique prefix — and **ambiguity at any tier resolves to nobody**.
If two members share a first name, `@jane` mentions neither, because silently picking one notifies the wrong person while looking correct to the sender.
Unresolvable tokens are dropped silently; an `@` in prose is not an error.

**A name with a space in it is mentioned as written** (Paul, 2026-11-09, [#3825](https://github.com/pdcarlson/Frapp/issues/3825): picking "Winston Hewitt" should mention Winston Hewitt).
A bare `@`-token still stops at whitespace, so `@jane and bob` is `@jane`.
But text after an `@` that spells a name someone can be mentioned by, a member's display name or a role's name with a space in it, is one token, ignoring case and taking the longest name that fits: `@Winston Hewitt` is one mention, resolved through the exact-name tier, and it stops at whatever follows the name (`@Winston Hewitt, hi`, `@Winston Hewitt's`).
The names come from `spacedMentionNames` in `@repo/validation`, which the API builds from the roster and roles it resolves against and each client builds from the roster and role names it already holds, so the send and the chip read the same token.
So with three Winstons, `@Winston Hewitt` still reaches Winston Hewitt, and with a member named "Sam", `@Sam Abernathy` doesn't ping Sam.

- **Only a name made of token characters qualifies**: letters, digits, marks and `_ ' ’ . -`, opening on a letter, ending on a letter or digit, within the token bound.
  "Sam (VP)" does not, and neither does a digit-led name; they are mentioned by the reduced label, as before.
- **Old bodies are unchanged.**
  `@WinstonHewitt` still resolves (the folded tier), and nothing stored is rewritten.
  A renderer chips the reading that was sent: for a body sent before this rule, `@Sam Abernathy` that pinged "Sam" keeps its `@Sam` chip, because the chip follows the message's stored `mentions` (`findMentionSpans`' `accept`).
- **A role nobody holds lends no name**, as it is no target: `@Vice President` with an empty Vice President role is still `@Vice`.
- **A spaced name never takes a mention from someone the first word names exactly, unless it is written as the name is.**
  With members "Jordan" and "Jordan Will", `@Jordan will you come` is Jordan and `@Jordan Will`, capitalised as the picker writes it, is Jordan Will.
  Otherwise a member could rename themselves "Officers meeting" and take `@Officers meeting at 7` from the role, and a wrong recipient is worse than none.
  Where the first word names nobody exactly, case is ignored: `@winston hewitt` is Winston Hewitt (`sendMentionReading`).
- **Typing a spaced name by hand** resolves on send, but the picker stops suggesting at the first space.
  A pick made with the caret inside a written `@Jane Doe` replaces the whole name, on web and on the phone.

**A picked mention carries the member's id**, so a stale name reaches that member or nobody (Shawn, 2026-11-13, [#3835](https://github.com/pdcarlson/Frapp/issues/3835), in #4823).
A picker resolves its label from the client's cached roster, which can be older than the server's: if "Jane Doe" left or renamed between that load and the send, the server's names no longer hold her, `@Jane Doe` read as `@Jane`, and the first-word tier could hand it to the only Jane left, a push past her mute.
So a send carries `mention_picks: [{ user_id, label }]` beside the body, one per member the `@` picker (or a message's Mention action) wrote into it, and:

- **The body stays `@Jane Doe`.**
  No id is written into the text, so every reader draws it as before: both clients' renderers and edit boxes, every mobile build already shipped, push and notification text, the channel preview and search.
  An id-bearing token in the body (`<@id>`, a markdown link) was considered and rejected for that reason: a shipped build would show it raw, and every reader would need a parser for it.
- **A token spelling a picked label exactly reaches that member, or nobody.**
  The member must still be in the chapter under a name the label spells (folded, as the tiers compare), or the token reaches nobody and never falls through to a role or another member's name: a wrong recipient is worse than none.
  The name check also stops a pick from pinging someone under a word that isn't their name (`@pizza` with an id beside it).
  A pick outranks a role of the same name, and a longer roster name that starts with it (`@Jane Doe Smith` after picking Jane Doe is Jane Doe).
  (`resolveMentions`' `picks`, `pickedTargets` in `@repo/validation`.)
- **One label is one member: the newest pick for it.**
  Two members sharing a name are told apart by the pick, where by name the pair reaches nobody.
  A member who deletes one `@Chris Lee` and picks the other reaches the second only; an edit's picks replace the stored pick for the same label.
  The text can't say which `@` was which, so one message can't reach both by the same label (`mentionPicksIn`).
- **Every other token resolves by name as before**: a hand-typed `@Jane`, a case variant of a picked label, and every body from a client that sends no picks.
  The field is optional, so shipped mobile builds are unaffected (`npm run check:api-breaking:shipped`).
- **The picks are stored** in the server's own `metadata.mention_picks`, only those the body still writes (`mentionPicksIn`); a client's `metadata` copy is dropped.
  An edit reads the body with the stored picks plus any made while editing (`PATCH` takes `mention_picks` too), so editing a message whose picked member has since left doesn't hand their mention to someone else, whichever client edits it.
  No column and no migration.
- **The clients hold their picks until the text stops writing them**, on web and on the phone.
  A channel draft's picks are kept with its words (below), so saving an edit leaves them, a send that couldn't be queued puts them back with the words, and coming back to the channel still has them; a pick made in an open edit is the edit's own; a failed thread reply keeps its picks for Retry; the channel outbox stores them with the queued row.
- **A draft's picks are stored with its words** (#6844), `@` and `+` alike, on web and on the phone: one record holds the words and the picks they still write (`DraftPicks`, `draftPicksIn` in `@repo/validation`), so the two are saved, restored and cleared together and a pick is per channel.
  A draft that comes back after a reload or an app restart still sends each picked member's id and each picked task's token.
  A thread reply's draft holds its picks in the same entry as its words (not built yet on the phone, where a thread reply's picks last as long as the screen: [#7992](https://github.com/frapplive/Frapp/issues/7992)).
  A draft saved by a phone build from before this is read once as words with nothing picked.

**`@Frapp` is reserved for the assistant** (#4713, 2026-11-13; [`ai.md` § Asking from a channel](../ai.md#asking-from-a-channel)).
For a member with Ask, a message that names `@Frapp` is a question for Frapp and is never posted.
For every sender, with Ask or without, the token reaches no member and no role, like a role nobody holds: a member named "Frapp", or whose name starts with it, must not be paged past their mute by a question someone meant for the assistant.
So:

- **No tier resolves it**, and neither does a picked id (`matchMentionRole`, `pickedTargets`).
  A member or a role named exactly "Frapp" can't be mentioned by that name, the pickers don't offer them (the pick would reach nobody), and a message's Mention action writes nothing for them.
- **No name reads on past it.**
  A member or a role whose name opens on the handle ("Frapp Fan", "Frapp What") lends no spaced name (`spacedMentionNames`), so `@Frapp Fan are you in` is `@Frapp` and prose for a send and for the question (`askMentionQuestion`), and the pickers don't offer them.
  Otherwise a member could rename themselves "Frapp What" and have `@Frapp what do I owe`, meant for the assistant, posted to the channel and pushed to them.
  Such a member can't be mentioned by name; the cost is accepted for a name nobody is expected to carry.
  Since #4858 (2026-12-07) no new or renamed role or tier may take a name that is or opens on the handle ([`rbac.md`](../rbac.md)); one named so before keeps it.
- **The handle is one word.**
  `@frapp` and `@FRAPP` are the handle.
  A member named "F Rapp" is not: their spaced name is read and reaches them.
- **Old bodies are unchanged.**
  A message sent before this rule that pinged a member named "Frapp" keeps its stored `mentions` and its chip; nothing is rewritten.

**Three deliberate limits, invisible to anyone building a mention affordance without reading this:**

- **Surname-only does not resolve.**
  No tier matches on the last word of a display name, so `@Carlson` does not reach "Paul Carlson".
  This is a product decision, not an oversight — surname matching would make `@smith` ambiguous across most chapters — and it is pinned by `mentions.spec.ts`.
  A client SHOULD NOT offer a surname as a working mention suggestion.
- **A display name starting with a digit is unreachable by typing.**
  Every mention token must open on a Unicode letter — a separate requirement from the lookbehind that excludes email addresses — so no `@`-prefixed text a person can type will ever begin with a digit — a member named e.g. "123 Squad" cannot be `@`-mentioned by any prefix of that name.
  The exact-user-id tier still resolves such a member when something already knows their id; only handle-style typing is blocked.
  Autocomplete SHOULD NOT present a digit-led display name as reachable by typing.
- **Two mentions glued together collapse to the first.**
  `@jane@bob` extracts only the token `jane` — the second `@` is immediately preceded by a letter, which the same lookbehind that excludes email addresses also disqualifies, so `bob` is never tokenized at all rather than tokenized-and-unresolved.
  Anything that inserts mentions programmatically MUST separate them with whitespace or punctuation (`@jane, @bob`), or the second one vanishes silently.

None of these are bugs to fix; they fall out of the tiering and the tokenizer rules above, and a client's job is to design around them rather than assume every display name is reachable by every input.

**Composer autocomplete.**
On web and on the phone, typing `@` in the composer, or in a message being edited, offers the channel's readers (`useMentionPickerSources` in `@repo/hooks`: the chapter roster narrowed to `GET /v1/channels/:id/members`, #6783), the matching members first, then up to three roles (§ Role mentions).
Both apps offer the same candidates for the same text and insert the same label (`mentionPickerEntries`, `mentionPickLabel` in `@repo/validation`), so a pick sends the same body from either.
They design around the three limits above rather than reimplementing the resolver on the client: a pick inserts the member's name as written when it can be read back whole ("Winston Hewitt", `mentionPickLabel`), and otherwise the display name reduced to letters, digits, and marks (`mentionLabelFor`) — not just whitespace stripped, because the tokenizer _truncates_ (not rejects) a token at its first disallowed character, and a label that kept e.g. `(`/`,`/`&` could shorten in transit to something that happens to exactly match a _different_ member's name.
Stripping to the tokenizer's always-safe character class lines up with the resolver's "name without spaces" tier (both reduce to the same folded form) so the exact member picked is the exact member that resolves — never a same-named lookalike, a truncated fragment, or a surname-only/first-word-only match.
A digit-led display name is never a candidate (`mentionSuggestions` in `@repo/validation`; `mentionPickerEntries` picks and orders members and roles together), since no token built from one could ever be recognized by the tokenizer.
Where the caret's handle is read off plain text, `activeMentionQuery` uses the tokenizer's own lookbehind and opening letter: the list opens on a bare `@` and on a handle that could be read as a mention, and not inside an email address or on `@1`.
A pick replaces the whole handle, past the caret too, since a picked mention is plain text that a caret can land inside.
The filter reads iOS's curly apostrophe as a straight one, so `@O’Br` typed on an iPhone still finds "O'Brien".
The composer sends plain text, so a member typing a mention by hand and one picked from the list produce the same message body, and resolution stays exactly where §Mentions above says it must, server-side at send time.
A picked member's id rides the send beside the text as a pick (#3835; `editorMentionPicks`, `useComposerStaging`'s `addMentionPick`), as above.
The list opens only on text the member typed: text put in the box for them (an edit loading the message, a restored draft, a pick) leaves it shut until they type, so editing a message that ends in `@shawn` doesn't pop the list over it (2026-11-11, as Discord's edit box behaves).

**Opening a member's profile.**
On both apps, clicking or tapping a message author's name or photo, an `@` chip that names one member, or a row of the channel's member list opens that member's profile, read by `users.id` through `GET /v1/members/by-user/{userId}` ([#3726](https://github.com/pdcarlson/Frapp/issues/3726)).
It opens without losing the conversation, as Slack opens a member's profile ([#7590](https://github.com/frapplive/Frapp/issues/7590)): the Directory's own member profile (your own Profile for you), with the conversation one step back. Only a chip that names a member is pressable; a role chip, or one naming someone who left, takes no press on both apps.
Which member, if any, is the shared answer in `packages/chat-core/src/profile-targets.ts`:

- **An author** opens unless the row has no member behind it: Frapp's own posts (`SYSTEM_SENDER_ID`), an imported author nobody has linked (`sender_id` null), and a sender the roster no longer lists, whose profile read would only 404 (`authorProfileUserId`).
- **A chip** opens only a member the message's own server-resolved `mentions` holds, matched with the resolver's tiers (`mentionedUserId`), so a click never opens someone the send did not notify.
  A role mention (`@Brothers`) expands to its holders, none of whom is named after the role, so it opens nothing.
- On web the name and the chip are each reached by Tab and pressed by Enter or Space; the photo is not a second Tab stop.
  What the profile holds is [`members.md` § Profiles](../members.md#profiles).

**A quick look at a member** ([#4593](https://github.com/pdcarlson/Frapp/issues/4593), item 8 there; Discord's user popout and Slack's profile card are the comparables) is legacy web's only: there a name, photo, chip, member-list row or Directory row first shows a short card (photo, name, roles, the About row of [`members.md` § Profiles](../members.md#profiles), Message and View profile) before the full profile. The new look on both apps opens the profile directly, as above.

**A message that mentions you is highlighted** (2026-11-06).
The message read carries `mentions` to both apps (`ChatMessage.mentions` in `@repo/chat-core/types`, an empty list when the server sent none or masked it), and a row whose list includes the viewer is highlighted.
The highlight reads that server list and never the body, so what lights up is exactly who was mentioned.
The viewer's own message lights up too when the list holds them (their own `@here`, a role they hold, their own name), though it never notifies them (Paul, 2026-11-13).

Two properties of _how_ the roster is read are load-bearing, because both are easy to undo without any test noticing:

- **The body is parsed before the roster is fetched.**
  A message containing an `@` that yields no mention token — an email address, a bare `@` in prose, `@here` — issues **no roster query at all**.
  The gate is the same parser that resolves the tokens a moment later, so "has a mention" and "resolves a mention" cannot disagree.
- **The roster arrives as `user_id, display_name, role_ids` in one query**, joined against chapter membership.
  Resolution never sees a full `users` row, so `email`, `bio` and `graduation_year` are not marshalled on the send hot path — the same boundary the chat _display_ path draws.
  The chapter scope lives in that join rather than in the caller, which is what makes it impossible to resolve a mention against a wider set than the sending chapter.

Ambiguity detection is why the roster is read whole rather than narrowed to the parsed handles: knowing that `@jan` matches two members requires seeing every member a tier matches, and the folding the tiers compare against is defined in application code, not in SQL.

#### Role mentions

(Paul, 2026-11-06: "roles should be attable", "anyone can ping any role by default. officers can change defaults".)
`@Officers` mentions every member holding the Officers role: the API expands the role to its holders' `users.id` at send time and stores them in `mentions` with everyone else, so the push override, the mention badge and the row highlight need nothing new.
The rules (`ChatMentionService`, `apps/api/src/application/services/chat-mention.service.ts`; matching in `resolveMentions` in `@repo/validation`):

- **A role matches only by its whole name, folded as a member's is**: `@VicePresident` and `@vice-president` reach "Vice President"; `@Off` reaches no role.
  A role named in full outranks a member's shorthand (first word, prefix), but not a member's own exact name: when "Rush" is both a role and a member's display name, the token is ambiguous and, like every ambiguity in § Mentions, reaches nobody.
  So do two roles whose names fold the same.
- **Any member may `@` any role, unless an officer switched it off.**
  Every role carries a `mentionable` switch, on by default ([`rbac.md`](../rbac.md) § roles).
  While it is off, only a member holding `channels:manage` or `roles:manage` (or the wildcard) can ping the role, the way Discord lets a moderator ping a role that is not mentionable; it is how a chapter keeps a big role's ping from becoming one no mute stops.
  A token naming a role the sender may not ping is consumed and reaches nobody; it never falls through to a member who shares a prefix with it.
- **`@everyone` reaches every member of the chapter** (#4191, [`rbac.md` § The Everyone role](../rbac.md#the-everyone-role)).
  It is the Everyone role's mention: the resolver and the pickers name that role `everyone` whatever its row says, and expand it to every member on the roster, not only the rows that hold it.
  Its switch starts on, so any member can use it, as on Discord; a chapter that wants it officers-only (`channels:manage`, `roles:manage` or `*`) turns the switch off from the role's settings, and then a member's typed `@everyone` is consumed and reaches nobody, as above (Paul, 2026-12-06, [#7107](https://github.com/frapplive/Frapp/issues/7107): "That's a setting that we can personally choose, not a setting fixed by the code.").
  No other role, tier or group may be named so that it reads as `@everyone`.
- **`@here` reaches the members who are online right now** (Paul, 2026-11-12: "can we implement an @here role ping?"; modeled on Slack's and Discord's `@here`).
  Online means on the chapter's presence topic now: anyone with web or the app open, whether their dot reads Online, Idle or Do Not Disturb, as Discord's `@here` reaches every member who isn't offline.
  One gap from the dots: a phone member who just switched to another app has left the topic, though the Directory keeps them Idle for five minutes after (§ Online/offline presence), so they are not reached.
  The API reads it when the message lands, and only once the sender may use it, off the chapter's presence topic (`ChapterPresenceReader`: one join, read and release, at most 8 chapters at once;
  an entry counts only as the dots count it, with a numeric `ts`), keeps the members on the roster, and stores them in `mentions` like any mention, so the push to whichever of them can read the channel, the badge and the highlight follow;
  a DND member's push arrives silent (`notifications.md` § Do Not Disturb).
  An Invisible member publishes no presence and is not reached, as on Discord.
  A send's `@here` always reaches its sender, whatever the presence read says, so their own row lights up (Paul, 2026-11-13: "that should ping me too"); a sender's own message never pushes to them, counts on their badge, or reads as addressed to them in a catch-up.
  It follows the Everyone role's switch, as Discord's one permission covers `@everyone` and `@here`: open to every member until a chapter turns it off (#7107), and officers only in a chapter with no Everyone role.
  It is reserved: a body's `@here` never falls through to a member whose name starts that way, reaches nobody when the roles can't be read, and nobody but the sender when nobody else is online or the roster can't be read (a refused join, or none within 3 seconds), which is logged.
  An edit does not read presence again: `@here` keeps the members the earlier body's `@here` reached (its mentions less the ones it named otherwise), so an edit pings nobody new, and adding `@here` in an edit reaches nobody.
  It is no role, so `GET /v1/channels/mention-roles` leaves it out and both apps offer it right after `@everyone` (`withHereMention` in `@repo/validation`).
  No role may be named so it reads as `@here` (`role.everyone_name`, and a Discord import's new role), and a role an older chapter named "Here" is no longer mentionable by that name.
  Presence is advisory (`presence-topics.ts`), so a forged entry can make someone "here" who isn't; that costs them a mention, never access.
- **Tiers and groups are pinged the same way** (#4076; tiers decided by Paul and Shawn on 2026-11-11).
  `@<tier name>` reaches everyone holding any role in the tier, and `@<group name>` everyone in the group now ([`members.md` § Groups](../members.md#groups)): a pledge class's group reaches the class, "Class of 2027" whoever has that graduation year (also by its standing, `@Seniors` while 2027 is this academic year's senior class, #5786), and a major's group (`@Mechanical Engineering`, #5778) whoever has that major, however they capitalized it.
  A member types their own major, so a major gives way: one named like a role, tier or other group of the chapter, or like a member's name or first name, is no mention target, and that name keeps meaning what it meant. Otherwise saving "Exec Board" as a major would add you to every `@Exec Board`, and a major "Art" would take a typed `@Art` from a member named Art. A chapter that made a role per major keeps pinging the role until it deletes it, and then the major takes the name.
  A class year's standing (`@Seniors`, `@Juniors`, `@Sophomores`, `@Freshmen`, #5786) gives way the same way, and a major is never named like a standing, so a major saved as "Seniors" can't join `@Seniors`. When the chapter's roles can't be read, neither a major nor a standing is a target for that message, since what it would give way to isn't known.
  Each tier and group has its own `mentionable` switch, on by default, with the role's rule: while off, only a member holding `channels:manage`, `roles:manage` or `*` can ping it. A `roles:manage` holder sets a tier's switch with the tier, and a pledge class's, the class years' and the majors' in the chapter's settings on web and the phone (`PATCH /v1/groups/:id`, [#6317](https://github.com/frapplive/Frapp/issues/6317), [`members.md` § Groups](../members.md#groups)).
  A tier holding the Everyone role would reach nearly the whole chapter, so it also follows the Everyone role's switch (§ `@everyone`): without that, `@Members` would be `@everyone` for anyone. The Everyone role sits outside the tiers (#5802), so no tier holds it; a tier holding the Actives role follows Actives' switch the same way.
  Matching is the role's, by the whole folded name.
  When a tier, a role and a group share a name, the token reaches everyone in the ones the sender may ping, together, and the picker lists each, labelled by kind.
  Two groups sharing a name reach together the same way; two roles or two tiers sharing a name stay ambiguous and reach nobody.
  Tiers, roles and pledge classes aren't checked against each other's names, so shared names do happen.
  A tier or group nobody is in is left out of the picker, as an empty role is.
- **The sender's permissions are read only when a token names a role that is switched off**, the one case they decide, so an ordinary `@Officers` costs the send path the role list beside the roster, plus the chapter's tiers, groups and who is in each group (#4076), read in parallel, and nothing more.
  A message with no `@` token reads none of it.
- **The pickers offer roles from `GET /v1/channels/mention-roles`**, which answers each role with whether the caller may ping it (the same rule), and leaves out a role nobody holds.
  Both composers list the matching members first, then at most three matching roles the viewer may ping (`mentionPickerEntries` in `@repo/validation`).
  A role row says what it is and how many people hold it, so `@Brother`, `@Committee` and `@Secretary` tell apart at a glance (gampheadband, 2026-12-04, #6744; `mentionRoleLine`): a role its tier's name ("Officers · 4 people", "Role · 4 people" outside the tiers), a tier "Tier · 30 people", a group its kind ("Pledge class · 6 people", "Class year", "Major", from its `group_kind`, or "Class or major" from an API that sends none; [`members.md` § Groups](../members.md#groups)), from the row's `kind`, `tier` and `member_count`; an API with no `member_count` reads as the kind alone. Each row also carries a `hue`: the role's color, else the one the Roles list derives for it ([`rbac.md` § Role Lifecycle](../rbac.md#role-lifecycle)); a tier or group takes a hue no role wears. `@everyone` says "Notifies the whole channel" and `@here` "Notifies who's online", as Slack's and Discord's pickers say who they reach (`mentionRoleHint`).
  The pickers ask `GET /v1/channels/mention-roles?channel_id=` for the open channel, and each row's `member_count` counts only its holders who can read it, the viewer included as chapter-wide, so a channel everyone reads shows the chapter-wide count; a row that reaches nobody there is left out as an empty one is (`@everyone`'s always holds the viewer, so `@here` stays). The caller must be able to read the channel. Without `channel_id` (and in `GET /v1/bootstrap`'s `mention_roles`) the rows stay chapter-wide, which is what the chips read (shawnatomklein-eng, 2026-12-04, [#6765](https://github.com/frapplive/Frapp/issues/6765)).
  Those two are offered only once a letter is typed and only by the start of their name (`@e`, `@he`), as Slack offers them, and take none of the three role rows, so `@er` still lists the chapter's roles.
  Picking one inserts `@` and the role's name as a member's is inserted (`mentionPickLabel`: "Vice President" as written, a one-word or punctuated name reduced), which resolves through the folded whole-name match.
  The endpoint sends a count, never the members: the server expands the role when the message lands.
- **A role, tier or group a message reaches is saved by id beside the text** (Paul, 2026-12-10, [#7612](https://github.com/frapplive/Frapp/issues/7612): roles referenced by id plus display name, so a long or renamed role still renders right).
  The body stays `@Name`, as a member's pick leaves it (§ Mentions, #3835): no id is written into the text, so shipped builds, push, search and Ask read it as before.
  The server writes `metadata.role_picks`, one `{ kind, id, label }` per role, tier or group a token reached (`kind` is `role`, `tier` or `group`, `id` its id, `label` the token as written), from its own resolve (`resolveMentionTargets` in `@repo/validation`), so every new message that names one carries it whether it was picked from the list or typed, and a pick can't disagree with who was pinged.
  A tier and a role sharing a name are two picks with one label.
  A class standing (`@Sophomores`, #5786) saves its class year's group id, which lasts, not the standing row's own id, which changes every year.
  No pick is saved for `@here` (it has no id of its own), for a name two roles or two tiers share (it reaches nobody), or for a set this sender may not ping (consumed, reaches nobody); a client's `metadata.role_picks` is dropped.
  Send, edit, forward and the minutes card accept an optional `role_picks` the picker can send; it is checked and adds nothing yet, since the server stores what it reached, so it never changes who is pinged. Scheduled messages accept it too and keep nothing: the message saves its picks when it posts.
  The new look's composers on web and the phone ([#7614](https://github.com/frapplive/Frapp/issues/7614)) hold a role, tier or group picked from the `@` list by its saved id and send it as `role_picks` with a send, an edit, a thread reply and a scheduled message (`rolePickFor` in `@repo/validation`); not built yet for a forward's note and the minutes card. The new look shows each saved pick of a message as one role chip, under the role's current name (the saved label for a role since deleted), in the role's stored colour where it reads (`roleChipsFor` in `@repo/hooks/mention-chips`, `roleColorOrNull`), and its `@` list colours each role row by the same rule, so the row and the chip it writes agree. A role chip takes no press (§ Mentions). The legacy app matches by name.
  An edit saves the new body's picks, so an old message gains them only when it is edited to name a set, and keeps a stored pick whose label the new body still writes when its own resolve gave that label none (the set was renamed since, or a read failed), so the id outlives the edit; a label the edit takes out takes its pick with it. Who the edit pings is decided as before. Older messages are not backfilled and have none; their `@Name`s are matched by name, as are those of any message without picks.

### Mentioning a task, an event or a document

(#6485, asked by Winston 2026-12-01: "in chats people should be able to mention tasks to remind people about it. there also should be a counter for the amount of times someones been reminded". Linear's and GitHub's inline issue chips, Slack's `/remind` and Asana's nudge are the models.)

Tasks came first (#6485) and work in today's chat on web and the phone. The new chat (behind the new-look preview) links an event and a document the same way (#6843; Paul, 2026-11-22: "+ links an event, task or document"): [§ Events and documents](#events-and-documents-in-the-new-chat) below says what differs.

- **Typing `+` opens the task search** in the composer on web and the phone, the way `@` opens people: a `+` at the start of the message or after a space, then nothing yet or a letter (`activeTaskMentionQuery` in `@repo/validation`). So `+1`, `2 + 2`, `a+b`, `C++` and `+$5` never open it. Spaces after the first letter keep it open, since titles have them; a new line or a run past 40 characters closes it. It isn't offered while the chapter has Tasks off (the new chat's list holds more than tasks and has its own rule, § Events and documents below).
  - It lists the tasks the member can see (their task list as the server scopes it: their own and the ones they follow, or every task for a `tasks:manage` holder), open ones first, then by due date, titles holding every word typed, starting-with first, at most eight (`taskMentionSuggestions`). Each row gives the task's state, the title, then who has it and its due or "Done", the chip's own facts (`taskMentionFacts`); who has it is what tells two copies of a group task apart, since they share a title (#6509).
  - Picking one mentions it. The draft holds the pick as `+` and the title, and the send writes the token in its place where the draft still holds it whole (`withTaskPicksApplied`, and `withRecordPicksApplied` in the new chat), so a label the member edited afterwards stays as the words they wrote. The pick behind a label is stored with the draft's words (#6844, [§ Mentions](#mentions)), so a draft that comes back after a reload or an app restart still sends the task, not `+` and its title as plain words. Editing a sent message shows each task it mentions as that `+` label, in the words its chip shows (`taskTokensAsLabels`, `recordTokensAsLabels` in the new chat), and saving writes the same token back, as an `@` name edits as the name (#6509). A token whose label couldn't come back as that token stays as written: one no chip shows (in code or a link), one in `<…>` or emphasis, one whose label already stands earlier in the text, or a second copy of a group task whose title an earlier mention already shows, since plain text can't say which of two equal labels the member deleted.
- **The token is the task's address**, `https://app.frapp.live/activity?task=<id>` (`taskMentionToken`; `recordMentionToken` in `@repo/validation` owns every kind's), written into the body: after the start, a space, emphasis or an autolink's `<`, ending at a space, the end, sentence punctuation, emphasis or `>`. A task link pasted in that shape is a mention too, as an issue link is in Linear (Winston confirmed, 2026-12-01). In code (inline, fenced with backticks or tildes, or indented), in a Markdown link (its label or its address) or with more parameters after it, it is an ordinary link: the API strips those before it reads the body (`mentionableProse`), and the renderers' walk skips them, so the two agree on what reminds and what chips.
  - The body holds no title, so neither the stored row, a search over it nor a reader who can't see the task learns what it is called.
  - A phone build from before task mentions shows the address as a link, which opens the task ([`web-addresses.ts`](../../../packages/validation/src/web-addresses.ts) maps it to the phone's Activity screen). Frapp links get no preview card (§ Link previews and embeds).
- **The chip.** Both renderers lift each token into a chip (`remarkTaskMentions` in `@repo/chat-core`, run before bare-URL linking): its title, who has it, its due, a done state and "Reminded N times" when it has been. Each reader's client asks `GET /v1/tasks/mentions?ids=…` (up to 40), which answers each task `ok` with those facts only to a member who may read it ([`tasks.md` § Visibility](../tasks.md#visibility)), `hidden` with nothing else when it is there and not theirs (the chip reads "a task" and doesn't open), and `removed` when it is gone. Pressing it opens the task on web and on the phone.
- **Previews read "a task"** (`plainRecordMentions`): the channel's line on Chat home, a reply's quote, a search hit, a chat push and its notification row. One push body and one preview serve every reader, and only some of them may see the title, so none of them carries it (Winston confirmed, 2026-12-01, over the issue's ask to show it to readers allowed to see it).
- **Posting it reminds the assignee**, and counts: [`tasks.md` § Reminders from chat](../tasks.md#reminders-from-chat).

#### Events and documents in the new chat

(#6843. Notion's `@` list, which offers pages, people and dates as one list in a fixed order, and Linear's and Slack's inline chips for a pasted record link are the models. Built in the new chat only, on web and the phone.)

- **The token is the record's own address**, by the task token's rule and with its boundaries: an event is `https://app.frapp.live/events?event=<id>`, a document `https://app.frapp.live/documents?document=<id>` (`recordMentionToken`). A link pasted in that exact shape is a mention too. In code, in a Markdown link or with more parameters after the id it is an ordinary link.
  - **A token on the reader's own dashboard counts too** (#7609): every reader takes its build's own origin (web's `window.location.origin`, the phone's `webAppOrigin()`, the API's `APP_URL`) beside production's, so an address copied on staging (`https://app.staging.frapp.live/documents?document=<id>`) shows as the document's pill on a staging build and opens the document, reads "a document" in its chat push, and, for a task, reminds. The one-line previews (a reply's quote, the channel's line, a search hit) still read only production's token, so a staging address shows as itself there (not built yet: #7619). A send still writes production's address (`recordMentionToken`), so stored bodies read the same everywhere. Another build's address stays a plain link: production has no staging record.
  - The body holds no name, so the stored row, a search over it and a reader who can't open the record never learn what it is called.
  - A client that doesn't know the mention shows the address as a link that opens the record: a phone build from before #6843, and today's chat on web and the phone, which is frozen and lifts only a task into a chip (`remarkTaskMentions`). A Frapp address for an event or a document opens that record on web and on the phone ([`web-addresses.ts`](../../../packages/validation/src/web-addresses.ts)). Frapp links get no preview card.
- **The pill.** The new chat's renderers lift each token into a pill (`remarkRecordMentions` in `@repo/chat-core`, run before bare-URL linking): an event is its name and its day ("Risk committee meeting · Tuesday, December 1", the year added outside this one), a document its name and "Document" (`recordMentionShown` in `@repo/hooks`). Each reader's client asks `POST /v1/frapp-links/resolve` ([`frapp-links.md`](../frapp-links.md)), every pill that mounts together in one request of up to 40.
  - A reader who can't open the record reads "an event" or "a document", and the pill opens nothing. A record that is gone reads "Removed event" or "Removed document". While the name is being read, or after a failed read, it says "Event" or "Document".
  - A pill the reader can open goes where a Frapp link to the record does, on web and on the phone: the event (#7005), or the document in the viewer (#7609), and Back returns to the conversation. A screen reader is offered the same as a named action ("Open an event", "Open a document": the kind's word, since the body holds no name), on every such pill, because the row's actions are read from the body before anyone's access is known.
- **Previews read "an event" and "a document"** (`plainRecordMentions`), wherever a task reads "a task": the channel's line, a reply's quote, a search hit, a chat push and its notification row. This holds in today's chat too, since the previews are shared.
- **Nothing is reminded.** Only a task mention reminds anyone; linking an event or a document sends no notification of its own.
- **The `+` list is one list in the board's order: events, then tasks, then documents** (`recordMentionSuggestions`; Paul's yes on the plan for #6843, 2026-12-06). It opens while the chapter has any of Events, Tasks or Chapter Files on, and offers each kind only while its own is on. Rows are names holding every word typed (`nameHoldsEveryWord`).
  - At most eight rows: two events, four tasks and two documents while each kind has that many, and room one kind doesn't fill goes to the others, a row at a time in the same order.
  - Events: a name that starts with what was typed first, then upcoming ones soonest first, then past ones newest first. Documents: a title that starts with what was typed first, then newest first. Tasks: the task search's own order above, where open tasks come before done ones and starting-with only breaks ties within each. Minutes are not offered.
  - It offers the member's own reads of the calendar, their task list and Chapter Files, so never a record they can't open.
  - A row gives the kind, the name, then the word its pill will say: the event's day, or "Document". With nothing to offer, no list shows. A screen reader hears the list named for the kinds that are on ("Events, tasks and documents to link", "Tasks to link").
- **A pick writes `+` and the name** into the draft, and the send writes the record's token where the draft still holds that label whole (`withRecordPicksApplied`); editing a sent message shows each mention as that label again (`recordTokensAsLabels`), by the task label's rules above. A task and an event that share a name each keep their own pick, in the order picked.
- **`@` and `+` work the same in the new composer on web and on the phone** ([#6996](https://github.com/frapplive/Frapp/issues/6996), step 4h of [#6851](https://github.com/frapplive/Frapp/issues/6851), behind the new-look preview): the same rows in the same order (`mentionPickerRows`, `recordMentionSuggestions` through `useRecordMentionOptions`), the same text a pick writes and the same send. Picks are stored with the channel's draft (#6844). The list stays usable while the keyboard is up.

## Imported archive messages

A chapter migrating from Discord imports its history into the **same** `chat_messages` / `chat_channels` tables as live chat, marked `kind = 'imported'` — not a parallel schema, so it is searchable, linkable and permission-checked by exactly the machinery everything else uses.

**How an import happens — two ways, both ending in the same rows.**
The admin chooses one when starting a Discord import, from the chapter's chat settings; everything after the choice is identical.

- **Connect Discord** (`source = 'bot'`).
  The chapter installs one Frapp-owned bot through Discord's ordinary "Add to Server" screen, and the API reads the history itself over Discord's REST API.
  **No admin ever sees, pastes or stores a credential**: the bot token is a single global Frapp value, and the only per-chapter thing stored is a `guild_id` — a public snowflake, inert without an install behind it.
- **Upload an export** (`source = 'upload'`).
  The admin runs [DiscordChatExporter](https://github.com/Tyrrrz/DiscordChatExporter) themselves (`-f Json --media --utc --partition 8mb`) and their browser uploads each file straight to the private `chat-archive` bucket through a signed URL, so no export byte passes through the API.

**An import may leave out old history (#2858).**
A chapter need not import years it does not want, and every message left out is media not copied, stored or paid for (Paul, 2026-09-29).
Before anything else, a bot import asks how far back to go: everything (the default, meaning all history), the last 4 years, the last 2 years, the last year, or from a date the admin picks.
A preset counts back from today.
The day starts at the admin's own midnight.
The worker reads each channel newest first and ends it at the first older message, so nothing older is read past that page, copied or stored.
The date is fixed once the import starts: a restart keeps it, and changing it is refused, because the channels already done and the ones still to go would follow different rules.
The import says "messages since" the date, since a partial import must say so.
An upload has no such choice, because its media is already uploaded by then.
Its range is set when exporting, with DiscordChatExporter's own `--after <date>`, which the upload step suggests; the API refuses a cutoff on an upload.

**The upload path is not deprecated and is offered every time.**
It is what keeps working if Discord ever throttles or refuses one shared bot across every chapter, and it is the only path for a chapter that cannot install apps in its own server.
Either way a background job writes the rows, the admin sees its progress, and can delete the whole import afterwards.
A bot import's progress is counted in channels and threads, a channel Discord no longer shows the bot counting as done: its message total is only known once Discord has been read, so a message count would read full from the first page (#2816).
An upload's is counted in messages.
Neither reads 100% until the import has completed.

**One import per chapter (2026-11-06).**
A chapter moves off Discord once, so Discord import is built around its one import rather than a list of jobs (Paul, the import redesign).
The API refuses to create or start an import (409, `Your chapter already has a Discord import. Delete it before starting another.`) while another of the chapter's imports is queued, running, finished, failed, stopped or being deleted: anything that holds, or may still hold, messages.
A draft holds nothing and is not counted, and once an import is deleted the chapter may import again.
Two creates racing each other can both pass the check; it guards the ordinary path, not a deliberate race.
The admin sees that one import in the state it is in:

- **Nothing imported yet:** what comes over (messages, threads and forum posts, files, reaction counts, categories if the admin wants them, private channels kept private) and what stays behind (DMs, voice, and who holds which role), and the two ways in.
  An abandoned draft reads as nothing imported, but an upload's draft can hold its export, counted against the chapter's archive space, so the newest one is named and can be deleted.
  The import last deleted is named until the admin dismisses it.
- **Importing:** the messages counted in so far, channels and threads done out of the total, the percent, and Stop import.
  A bot import also names the channel or thread importing now, with its message count so far, and the progress of each Discord category: its channels and threads done out of its total, any that failed, and whether all are done.
  The channels in no category come first, then the categories in Discord's order.
  A thread counts under its channel's category.
  A temporary error (the database, Storage or Discord briefly unreachable, a timeout, a migration still loading) pauses the import instead of failing it: the admin is told it paused and when the next try starts, and the worker tries again after 1, 2, 4 and 8 minutes, failing it only when the fifth try in a row hits one (#1692).
  A deletion waits out the same errors the same way.
  An error the admin must act on, or one that will not clear, fails it at once.
  The admin can leave: when the import completes or fails, the admin who set it up (`created_by`) is notified, if they still hold `channels:manage` in the chapter.
  One the admin stopped sends nothing.
  The notice itself is in [`../notifications.md`](../notifications.md#notification-triggers-complete-list).
- **Finished, or stopped part-way:** the messages and files that came over, and the channels and threads (all it read once completed, the ones it got through otherwise;
  a completed bot import counts channels and threads apart);
  Open chat, once it completed;
  Resume import, on one that failed, which starts it again from where it stopped (#2947);
  what didn't come over, grouped by reason in plain words, from the last 50 warnings the import keeps;
  and Delete import.
  A deletion that failed part-way also leaves the import `failed`, and reads as a failed deletion, with no Resume.
  A completed bot import also lists what came over by Discord category.
  A completed import marks its finish with the import's signature moment ([`../../ui/design-system/README.md`](../../ui/design-system/README.md#signature-moments) § Signature moments, #3493).
- **Deleting:** the messages counted down (below).

**Watching an import (#2857).**
On a bot import that is queued or running, the admin can see it channel by channel: how many channels and threads are done, importing, waiting, failed or gone from Discord;
the one importing now with its message count so far;
the last few finished;
and the failures with their reasons (at most 20 named), each linking to the Frapp channel it lands in once there is one.
A channel the import fails on is marked failed with the reason, and a restart resumes it (Resume import, for a failed import; #2947 tracks what a restart still gets wrong after a remap).
The same view is there on a finished bot import, read once when the import stops rather than polled, and there a channel still marked importing is where the import stopped.
Imported messages never arrive live in an open chat, so the admin is told that opening a channel shows what has landed so far.
An upload has no channel-by-channel view: it works through export parts, and its channel rows record neither their order nor a part it had to skip, so its progress stays the message count above.

**What the bot path costs, stated plainly.**
One bot process holds read access to every connected chapter's Discord server at once.
That is a real cross-tenant surface and it is contained by two things, both re-checked on every slice rather than once at setup: a guild id is only ever read from `discord_connections` by `chapter_id` and never accepted from a caller, and Discord itself is asked to confirm that each channel about to be read actually lives in that guild — a channel that reports a different one fails the import rather than being skipped.

- **Connecting proves two facts, and takes neither from the browser.**
  Which guild the bot landed in comes back on the OAuth **token exchange**, a server-to-server call keyed by a one-time code — not from the `guild_id` Discord puts on the redirect.
  That the authorizing human actually runs that server is read from `GET /users/@me/guilds` under their own access token, and Manage Server (or Administrator, or being the owner) is required.
  The token is used for those two reads and revoked; it is never stored.
- **Those two facts are not enough on their own, so the callback binds nothing.**
  They establish that a Manage Server human installed the bot into a guild — not that they meant _this chapter_ to read it, and starting a handshake is an ordinary action for any officer in any chapter.
  Left there, an officer of one chapter could send their own authorize link to an admin of somebody else's Discord server and read it into their chapter, with every Discord-side check passing honestly.
  So the callback **parks** what it learned and hands the browser a second one-time token; a normal authenticated, chapter-scoped request is what actually links the server, and it links it only to the chapter that request is scoped to.
  An authorization completed by somebody else, for a chapter they are not in, activates nothing.
  The legitimate admin is asked for nothing extra — their session already matches, so the dashboard confirms on arrival.
- **The bot is installed read-only**: View Channels and Read Message History, nothing else.
  With only those it cannot post, edit, or remove anything; it gains more only if the chapter gives it a role that allows more, which the connect step warns about (below).
  One visible consequence: Discord gates listing _private_ archived threads behind Manage Threads, which is a permission that can also delete threads, so Frapp does not ask for it — private archived threads are reported as skipped, by name, rather than silently omitted.
  Public and active threads import normally.
- **Threads are not a separate mapping question.**
  A thread inherits whatever destination the admin chose for the channel it lives in, because it is part of that conversation.
  Forum channels are mappable for the same reason: every post in one is a thread, and they inherit the forum's choice.
- **A bot that cannot read message content fails loudly.**
  Without Discord's Message Content Intent the API gets HTTP 200 with empty content on every message.
  Before it writes anything, the import asks Discord whether the intent is on and stops with an error naming the fix if it isn't, rather than writing a chapter's whole history as empty bubbles, which would look like success.
  When Discord can't answer that, a count of blank messages is the only guard: it stops an archive that comes back blank at scale, not a small one, and its error says how many messages it had already written.
  What each check covers is in [`integrations.md`](../../../docs/ops/deployment/integrations.md) § 7A.
- **The whole path disappears when unconfigured.**
  With no Discord application set up for the environment, `GET /v1/discord/availability` answers `available: false` and the wizard offers only the upload flow.
- **It also withdraws itself when Discord proves the setup broken, and only then.**
  The API reads Discord's own record of the application and answers `available: false`, refusing to start a connect, when that record shows the flow cannot work: the redirect URI is not registered, the bot token is refused, or the token and the client id belong to different applications.
  That is reported to operators, so an admin gets a sentence in the wizard rather than Discord's error page.
  When Discord cannot be reached, or its answer does not settle the question, the flow stays offered: an outage of the check must not look like a broken setup.
  It comes back on its own once the setup is fixed, with no redeploy, with one exception: a refused bot token needs the new token and a restart of the API, because the token is only read at start and a refused one is not retried.
  What each check covers is in [`integrations.md`](../../../docs/ops/deployment/integrations.md) § 7A.
- **The callback always answers with a redirect, never an error page.**
  Discord returns the admin to `/v1/discord/connect/callback` as a top-level browser navigation, so whatever happens there — success, a declined consent screen, a spent state, a database that cannot be reached — resolves to a 302 back to the dashboard carrying one `?discord=<code>` from a closed set the dashboard owns the wording for.
  It is never a JSON error body: an admin who has just picked their server has no way back from one, and it would be served from the API origin rather than the app.
  This has failed in a deployed environment once, when the migrations had not been promoted; the schema being behind the code is one of the causes this contract has to cover, not an exception to it.
- **A failure Frapp caused says so, and reports itself.**
  `expired` means the handshake really was spent or timed out and starting again will work.
  Something broken on our side answers `failed` instead, because telling an admin to "start the connection again" is a loop when the store that mints the new handshake is the thing that is down.
  Distinguishing the two leaks nothing: which one the admin sees turns on whether the store answered, never on whether their particular state existed, so it cannot be used to probe for live handshakes.
  Any such failure also raises a Sentry event on its way past — swallowing an exception into a friendly redirect otherwise removes the only signal an operator had, leaving a path that is 100% broken looking healthy.

- **Re-running _the same import_ is a no-op, not a duplicate.**
  Every imported row carries `external_message_id` — the Discord message snowflake — under a unique index per channel, so a job that resumes, retries, or is restarted writes each message once.
  This is deliberately _not_ `client_message_id`, which is the live client's optimistic-send key (ADR-03 and its 2026-08-24 amendment).
  **The index is scoped per channel**, which is the important qualifier: starting a _second_ import of the same export into a _different_ channel imports the history again, by design — that is an operator choosing to put it somewhere else, not a duplicate.
  Re-running the wizard from the start therefore does not deduplicate against an earlier import, which is one reason a chapter holds one import at a time: delete the first one instead.
- **Deleting an import is not the same as clearing it.**
  Delete purges what the import brought in and keeps the job row as the record that it happened.
  Clear takes that record off the chapter's list, and is offered only once the import has been deleted (#2817), as Dismiss on the line that names it.
- **Where it lands is the operator's choice, per channel, starting from a safe default.**
  Every channel the bot can read starts as a _new_ Frapp channel with its Discord name, or as a merge into a like-named one (below), so a server with no conflicts needs no per-channel choices; the channels are grouped by Discord category, with bulk actions per category and for the whole server (Paul, 2026-09-28, #2787).
  **Like-named channels merge by default** (Paul, 2026-09-29, #2856).
  - A channel the scan saw was public, with no private thread, starts as a merge into the Frapp channel of the same name, when exactly one whole-chapter (`PUBLIC`), unarchived channel the admin can see has it.
    The names compare ignoring case, punctuation and emoji, so `📢-announcements` finds `Announcements`.
    A merge takes the target's readers, so a channel that was, or may have been, private never merges by default (a manual merge of one is #2800), and an upload, which says nothing about privacy, never does either.
    Such a channel starts as a new channel, and a name clash, compared the same loose way, is listed as something to resolve: `chat_channels` has no unique constraint on `(chapter_id, name)`.
    The admin's DMs and group DMs are never a target, by default or by hand.
  - Channels of one import given the same new name land in **one** new channel when they agree on who reads it and whether it is read only; the worker reuses the channel the first of them created.
    Channels that share a name but not those settings would become separate channels of one name, so they are listed as something to resolve.
  - **Discord's categories can come across as the chapter's channel categories** (§ Channels), when the admin turns on "Keep Discord's categories" (#2882).
    It is off by default, so a chapter that arranged its channels finds nothing new; with it on, each category is kept unless the admin unticks it.
    Each new channel goes into the category named after its Discord one.
    Starting the import makes that name a category: the chapter's own of that name, compared trimmed and in any case, or else a new one, placed after the chapter's own.
    New ones keep Discord's order on a bot import, which the scan reads; an upload, whose export doesn't record it, places them A to Z. A merged channel stays where it is, and a thread follows its channel.
    Like-named channels bound for different categories don't share a channel, so they are listed as something to resolve, as above.
    A category is a name every member sees, and the admin is told so when turning this on.

    An officer may rename or delete one at any time. A channel the import still has to make then lands in no category, until the import is started again: a restart resolves the name again, making the category again if it is gone, but never for a channel that already exists or will share one that does.
    A category a remap stops using, as after unticking one, stays until the import is deleted or an officer deletes it (#2882).

    The mapping step groups the channels by Discord category, each summarized (its channels, the threads they hold on a bot import, how many are being imported, and what needs attention), so a server of 78 channels reads as a dozen decisions, and a category that needs attention is brought forward on its own.
    A thread is never mapped on its own.
    The step also previews the channels the import will make under the categories they will land in, in the order starting the import creates them (no category first, then Discord's order, then by name;
    channels A to Z, marked private as private channels are), and re-groups as the admin keeps or drops categories.
    A category named like one of the chapter's own joins it, under the chapter's spelling and before the new ones, as starting the import places it.
    Merges aren't listed: they make nothing.

  - **A channel an import merges into stays an ordinary channel, which an officer can delete at any time (#2922)**: before the import starts, while it runs, or long after.
    Each import that merged into it keeps its mapping row, with no target.
    A merge names its channel when it is mapped, so before an import starts, the mapping step and Start refuse a merge whose channel is gone, and the admin picks another.
    An import that still has history to write into the channel when it is deleted **stops**, as `failed`, with the reason "The Frapp channel #… was importing into was deleted, so the import stopped."; a bot import also marks that channel failed in Watch.
    It never writes into a missing channel (the foreign key refuses the insert).
    A channel the import is done with (a bot import's channel finished, or skipped because Discord stopped showing it; an upload's whose parts have all been read) goes like any other, and the import carries on.
    Start refuses to resume an import that still has history for a lost merge; an upload can't tell which of its parts are left for a channel without reading them, so it counts every lost merge.
    Deleting the channel took the history already imported into it, as deleting any channel does, so the way to bring that channel in is to delete the import and import again, which is what the stop and Start both say.
    Remapping and restarting is not a way back (#2947): an upload resumes past the parts it already did, and a remap forgets the channels the import created, so the restart makes each of them again.
    _2026-09-30 (#2922): stopping rather than skipping the channel means its history never goes missing without anyone choosing that, and it is how the import already stops when a channel it writes into turns out to be a direct message, or has lost the readers its mapping asked for._

  **Known gap (#2799):** the check runs against the admin's own channel list, so a clash with a channel hidden from them (a `PRIVATE` channel they are not in, or a `ROLE_GATED` one they cannot read) goes unflagged today, and a second channel with that name is created.
  Everything that blocks the step is named together, and the step can't continue while any of it remains.

- **Nothing private in Discord becomes readable by the whole chapter by default.**
  A new channel is _whole chapter_ (`PUBLIC`), _restricted_ (`ROLE_GATED`, readable by members holding any of the permissions the admin picks), or _Same as Discord_ (below).
  A channel counts as private in Discord when some member of the server could not read its history there: `@everyone` is denied View Channels or Read Message History, or any role or member overwrite denies either (the "hide it from pledges" shape, which Frapp has no way to express).
  The scan also records which threads were private threads.
  A private channel starts as Same as Discord when that is on offer for it.
  Otherwise a channel that was private, holds a private thread (whose messages land in it), or whose privacy the scan could not read (the roles read failed, which the scan reports) starts with no visibility, and the API refuses to create it until the admin chooses.
  Threads do not take a private channel's default away: every thread in one reads as private, because it inherits the channel's answer, and it lands with the channel's readers, who could see it in Discord.
  A genuinely private thread is read only when the bot can see it (it was added to the thread, or the chapter gave it Manage Threads, which listing archived private threads needs), and it lands there too.
  Scanning again re-asks any whole-chapter choice, or merge, whose channel has since turned private, and any Same as Discord choice whose readers the new scan no longer names.
  An uploaded export carries no permissions, so every new channel from one needs the same choice; the admin can answer it for a whole category, or the whole server, in one go, and sees their shared answer, or that they differ.
- **Whoever could talk in a Discord channel can talk in the imported one (2026-11-08, #3697).**
  A new channel is postable by everyone who can read it, unless Discord made it read-only: none of its readers could talk there, and the channel is what stopped them.
  The readers are `@everyone` (when it can read the channel) and each role that can, each asked on its own.
  Two kinds are set aside: a role with Administrator, which overwrites pass over, and a role the channel itself allows to talk (the exec of an `#announcements`).
  The channel is read-only when none of the rest can talk, and either it took talking away from one of them that the server otherwise lets talk, or no reader can talk at all.
  So `#announcements` denying `@everyone`, or denying "Brothers" who talk only by inheriting from `@everyone`, is read-only.
  A channel where the brothers talk and only the pledges are denied stays postable (Frapp has no deny, so the pledges can post there), and a "Muted" role denied everywhere turns nothing read-only.
  Talking is Send Messages; in a forum, where that only creates posts, it is Send Messages in Threads.
  The scan records the answer per top-level channel (`read_only_in_discord`); a thread lands in its parent's channel and takes its answer.
  An uploaded export carries no permissions, and a scan that could not read the server's roles knows nothing either, so their channels are postable ("can read means can post").
  The admin can set each new channel read-only or not, starting from Discord's answer, and the review lists the channels that will be read-only.
  The importer still writes the old read-only switch and `channels:read:<name>` gates, and the database turns them into the channel's who-can-see and who-can-post lists as it is created, from what each role holds then (#3722; § [Who can see and post](#who-can-see-and-post)).
  The importer writing the lists itself, which would close the gap below, is not built yet: [#4286](https://github.com/pdcarlson/Frapp/issues/4286).
  **Known gaps:** Discord answers per role and Frapp has only read-only or not, so the roles a read-only channel let talk in Discord can post in Frapp only if they hold `announcements:post`, which by default the two top tiers hold in a chapter created since #4071's second PR and only the President holds in an older one;
  the admin widens it afterwards in the channel's who-can-post list, since the permission has no switch in Settings → Roles ([#5728](https://github.com/pdcarlson/Frapp/issues/5728)).
  A channel that denies `@everyone` and allows a member role is indistinguishable from `#announcements` with an exec allow, and comes out read-only until the admin turns it off.
  The reverse: on a server that lets nobody talk by default and allows members per channel, an `#announcements` that allows only exec took talking from nobody, and exec can still talk there, so it comes out postable until the admin makes it read-only.
- **The bot reads only what its roles can see.**
  Discord lists every channel to a bot, including ones hidden from it, so the scan works out the bot's own access per channel from Discord's permission overwrites rather than finding out by failing.
  A channel it cannot read is listed separately and can only be skipped until the chapter lets the bot see it and scans again.
  So that the first scan is not mostly skips, the connect step asks the admin to confirm they have given the bot a role that can see the channels to import before anything is read (#2812).
  The bot is let in either by allowing its own Frapp role on the channel (a category allow reaches only channels still synced to it), which keeps the install read-only, or by giving it a role that can see the channel, which is quicker but lends the shared bot token whatever else that role can do, so the role comes off once the import is done ([`integrations.md` § 7A](../../../docs/ops/deployment/integrations.md#7a-discord-application-setup-the-archive-importers-bot-path)).
  Nothing is probed that is already known unreadable, because every refused request spends a rate-limit budget one bot token shares across every chapter.
  When access cannot be worked out (the bot's roles could not be read), each channel is probed once and a refusal is reported the same way.
- **Discord roles gate the imported private channels; they never assign anyone.**
  _Owner's decision, 2026-09-28 (#2818): 30 of the first real server's 33 imported channels were private._
  - **Roles are mapped before channels**, bot path only (an export names no roles).
    Each Discord role becomes an existing Frapp role, a new role named after it, or nothing (Skip, stored as `ignore`).
    The default is the Frapp role with the same name, ignoring case and punctuation (letters of any script count, so "ΔΔ Class" and "ΓΓ Class" differ);
    then a close match to a seeded role, read from the end of the Discord name ("Recording Secretary" is a Secretary, "Pledges" are New Members, but "Pledge Educator" is not a pledge), except Actives, the widest role an officer gives, which matches only a whole name ("Brothers", never "Board Member"), and except a name that starts by saying it is not the sitting officer ("Past Treasurer", "PC President", "Assistant Treasurer"), which only a same-name role matches;
    then a new role named after it.
    _Owner's decision, 2026-09-29 (#2855): a role classifies people (a class year, a committee) even when it gates no channel, and the admin sets any role they don't want to Skip._
    A viewer who cannot manage roles, or cannot load the chapter's roles, keeps every role on Skip and can still import.
    `@everyone`, and the managed roles Discord gives bots and boosters, are not offered: the Frapp bot's own role is allowed on every channel it was let into.
  - **The scan records, for each private channel, the roles that could read it**, each asked on its own, from Discord's overwrites rather than from what the bot can read.
    A channel hidden only by a deny ("everyone but pledges") records none: every other role reads it by inheriting from `@everyone`, colour roles included, and Frapp has no deny to copy, so it needs a choice.
  - **Same as Discord** makes the channel `ROLE_GATED`, readable by the Frapp roles mapped from those Discord roles.
    It is on offer only for a channel the scan saw was private and named readers for, and counts as chosen only while one of them is mapped: a Discord role set to Skip is left out, which is narrower than Discord and never wider, and a channel none of whose readers is mapped needs a choice like any other private channel.
    Discord answers per combination of roles and Frapp's gate has no deny, so a member holding a reader role plus a role the channel denies reads it in Frapp.
  - **The gate is a permission per role.**
    `ROLE_GATED` gates on permission strings, so each mapped Frapp role gets its own `channels:read:<name>`, held by that role alone, and the channel requires any of them.
    A string is never reissued while a role holds it, a channel is gated on it (its role since deleted), or another import's saved mapping has it; starting the import checks this again and refuses rather than open a channel to a role nobody chose.
    A chapter edits the gate afterwards like any other channel's, where these strings are listed with the roles that hold them.
  - **Starting the import creates the new roles and grants the read permissions**, and nothing else: a new role gets only the read permissions of the imported channels gated on it.
    It never touches a `members` row; imported authors are names on messages, not accounts, and people are put into roles by hand.
    Mapping anything but Skip, and starting an import that creates a role or grants a permission, need `roles:manage` as well as `channels:manage`, as Settings → Roles would.
    Deleting the import keeps the roles and permissions it made.
    Importing who holds each Discord role (the bot's Server Members intent) is out of scope, and a member linking their own Discord account (below) puts them in no role either.
- **Consent is a deliberate friction point.**
  The admin must confirm they posted an in-channel notice in their Discord server before an import can be created.
  Frapp hands them that notice ready to copy; copying it is not the answer, confirming is.
  Frapp cannot verify it — but `discord_imports.consent_acknowledged_at` is NOT NULL, so no import exists anywhere in the system that skipped the question.
- **An import is bounded, and so is a chapter's archive.**
  Both import paths refuse a batch that would cross a per-import or per-chapter byte ceiling, at the moment files are registered — so nothing is recorded, no upload URL is handed back on the upload path, and on the bot path nothing is fetched from Discord.
  The ceilings clear a real DiscordChatExporter run over an active server with `--media` by a wide margin: they stop a runaway, they do not ration a legitimate import.
  A chapter at its ceiling deletes an old import to continue, which is the only thing that releases the bytes (see the next bullet) and which finishes in the background rather than instantly.
  The numbers, and what the check does and does not enforce, are owned by [`docs/security/content-validation.md`](../../../docs/security/content-validation.md) § 3.
- **Deleting an import removes what it brought in**: its messages, including ones deleted since (a deleted imported message keeps its import id for this, #2878;
  one deleted before #2878 lost it and stays as a `[message deleted]` tombstone), cascading to attachments and reactions, and its objects in the `chat-archive` bucket, except any an unreleased chat report still holds as evidence: those stay until the report's release deletes them (§ Report and block → Report,
  #2481). Scoped by `metadata->>'discord_import_id'`, so purging one import that merged into a
  live channel leaves that channel's live messages — and any _other_ import's messages — untouched.
  It then deletes each channel the import **created** (#2905) that is left holding nothing:
  - no message of any kind (live, deleted, a tombstone, or another import's);
  - no attachment;
  - no points-ledger row pointing at it;
  - no merge into it (a `use_existing` mapping row) by an import that isn't being or hasn't been deleted.
    A finished import's merge counts, as its record of where its history went.
    The import being purged, and any import already deleted, count for nothing (#2922).

  The worker records each channel it creates, so this holds even after a failed import was remapped through the API, which rewrites the mapping rows without their targets.
  For an import from before that record existed, a `create_new` row's target counts only if the channel is no older than the import and still carries the description the worker gives the channels it creates.
  An upload mapped before #2859 could name an existing channel there.

  A channel the import merged into goes only when this import, or another import being or already deleted, created it (#2922).
  When import A created a channel and import B merged into it, A's purge had to keep it, since it held B's messages or B's merge; B's purge then takes it under the same rules, even while A's own purge is still finishing.
  Any other channel the import merged into is never deleted, and neither is a created channel that still holds something.
  A channel an earlier purge kept that no later purge revisits stays until an officer deletes it, which works for any channel (#2922).

  After its channels, the purge deletes each category the import created that is left with no channel in it and that no mapping row of an import that isn't being or hasn't been deleted points at; a finished import's row counts, as its record of where its channels went.
  A category another deleted import created, which this one's mapping still points at, goes under the same rules, as channels do; one a remap stopped pointing at stays until an officer deletes it.
  A category the chapter already had is never deleted, even when the import put channels into it.

  The roles the import created stay either way, as the role mapping above says.
  This and a chat report's release (§ Report and block → Report) are the only deletion paths that reap the `chat-archive` bucket; there is no chapter-deletion path in the product.

  Delete asks first (#2944), naming the import's message and attachment counts and saying what goes and what stays in this section's words ([`writing.md` § Discord Import (dashboard)](../../ui/design-system/writing.md#discord-import-dashboard)).
  The purge runs in the background, 500 messages a round, so a large import takes many minutes.
  While it runs, the import counts down the messages left out of `imported_messages`, from `purged_messages`: the worker records that count with each lease renewal rather than anyone counting the rows left.
  The import reads as deleted once its status is `purged`, never from the count, which can finish short of the total (a message deleted before
  #2878 lost its import id).

What follows is the behaviour the archive has once it is in.

- **Attribution without accounts, until the author links.**
  An imported message is written with `sender_id = null` and carries `author_name` (the display name as the export recorded it), `author_avatar_path` and `author_external_id` (the author's Discord id).
  The alternative — a `users` row per Discord handle — was rejected: a row in `users` is reachable from the chapter roster, the members directory, server-side mention resolution and `anonymize_user`, so it would publish non-members into all four to satisfy a foreign key.
  A DB constraint guarantees every message names its author through one column or the other.
  A member who links their own Discord account becomes the sender of what they wrote (§ Linking a member's Discord history, below).
- **`author_avatar_path` is served through its own signed-URL endpoint, `POST /v1/channels/{id}/messages/avatars`** (`ChatAttachmentService.resolveAuthorAvatars`,
  #1231) — not a field on the message read, for the same reason attachment
  URLs aren't: the URL expires, and the message cache is fed partly by Realtime rows, which cannot carry a join.
  Channel-scoped, like `listMessageAttachments`, and **deliberately never a function of a caller-supplied path**: an avatar's `storage_path` and a message attachment's live under the exact same `chat-archive` object layout (`archiveMediaObjectPath` — nothing in the path shape distinguishes "avatar" from "attachment"), and that bucket carries no storage RLS (its own migration's header: reads are API-issued signed URLs, which never consult RLS).
  Trusting a raw path from the caller would therefore let a caller who knows — or guesses — an attachment's path fetch a signed URL for it under the guise of "avatar", bypassing channel access entirely.
  Instead the caller sends message ids it already has from this channel;
  the service runs the ordinary `assertChannelAccess` check and then derives the avatar path set itself via `IChatMessageRepository.findAuthorAvatarPaths`, which scopes its query by `channel_id` in the same statement — a message id from another channel contributes nothing.
  A message whose avatar resolves to nothing — no avatar, a message id outside the channel, or a signing failure — falls back to initials.
- **Read-only.**
  `imported` is in `SERVER_ONLY_KINDS`: a client cannot post one, and `ChatService.editMessage` refuses to edit one, whoever its sender is (403 `Imported messages cannot be edited`).
  An unlinked row has `sender_id = null`, which matches nobody, so only a `channels:manage` moderator can delete it.
  A linked row's sender can delete it like any message of theirs.
- **Never notifies.**
  The push worker exits on the kind before it loads the chapter roster, and `decidePush` refuses it ahead of every other rule — including the mention override, because imported prose is full of `@name` tokens and a mention otherwise lifts a muted channel's `off`.
  There is no preference that turns this back on.
- **Never counts as unread**, per § Read Receipts above.
- **Never arrives over Realtime.**
  The `chat_messages` SELECT policy excludes the kind.
  That policy is what Supabase Realtime evaluates per subscriber, so an archive backfill produces no frames — which matters because an import can be targeted at a channel members currently have open, and there is no batching on the client's insert path.
  A publication row filter cannot do this job: Realtime builds its table list from `pg_publication_tables` names and never reads the filter expression.
- **Reactions survive as counts, not as people.**
  Discord reaction totals are preserved on the message's `payload` (`{"reactions": [{"emoji": "🔥", "count": 4}]}`); **per-reactor attribution is not, and cannot be.**
  Both `message_reactions.user_id` and `chat_message_actions.user_id` are NOT NULL foreign keys to `users`, and minting a `users` row per Discord handle was rejected for the reasons above.
  No count is lost and no identity is invented.
  Members see those counts on web and on the phone, read-only: nobody can add to or take from them.
  Custom emoji show as `:name:` — v1 does not resolve `--media` images.
- **Pins are recorded, not applied.**
  A message Discord had pinned imports with `is_pinned = false` and `payload.was_pinned_at_source = true`.
  A channel's 50 live pin slots are the chapter's to spend, and an archive with 200 pins would bury whatever they had chosen.
- **Mentions are never resolved.**
  An imported message's `mentions` array is always empty.
  A mention overrides a per-channel mute in the push rules, so resolving `@name` tokens out of archive prose would let an import lift a mute a member deliberately set.
- **Discord's mention tokens are named at import (#2875).**
  _2026-09-29: decided at import rather than at render._
  Discord stores a mention as a token and draws the name when it is viewed, so history read over its API says `<@&750151182395244584> we need numbers now`.
  The names come from what only the importer holds: the message's own mentioned users, the role mapping, and the import's channels.
  Resolving at render would ship all three to every client on every read, for rows that never change.
  Nothing in the archive rules requires imported text to stay byte-for-byte.
  **The rewrite is permanent, and the original text is not kept**: a copy on `payload` was rejected because a delete then cleared `content` and left `payload` (a delete has cleared `payload` too since #1575), so a moderator's delete would have left the removed words readable.
  Linking a user mention to a member (#2878) therefore cannot start from this row's text; it needs the user ids from Discord again (a bot re-read), or a store of them that a delete also clears.
  The rewrite is `rewriteDiscordMentions` (`apps/api/src/domain/utils/discord-mentions.ts`), run by the mapper both import paths share:
  - a user (`<@id>`, `<@!id>`) reads `@` plus the name the server showed them by: their server nickname, else their Discord display name, else their username.
    On the bot path the importer reads each author and mentioned user as a member of the server (`GET /guilds/{id}/members/{user}`, which needs no privileged intent), because Discord's messages name people only by their account;
    someone who has left the server reads by their account name, as Discord shows them.
    Their own messages are labelled from the same read, so a person reads the same in both places.
    An upload's entry is DiscordChatExporter's, which carries the nickname;
  - a role (`<@&id>`) reads `@` plus its Discord name, not the mapped Frapp role's name, which made `@Brothers` read `@Member` and could not say which of several Discord roles mapped onto one Frapp role was meant (2026-11-06).
    The Frapp name is used only when the mapping recorded no Discord name.
    `@everyone`'s role reads `@everyone`.
    An upload has no role mapping, so there it reads `@unknown-role`;
  - a user or role name is written in the reduced form, with everything but letters, digits and marks removed (`@AlexRivera`), so a client reads it as one mention with no roster to consult: the bare mention tokenizer stops at a space.
    (The composer's picker writes a current member's name with its space, § Mentions; an imported author may be on no roster, so the import keeps the reduced form.)
    A name that would not start with a letter that way is written as its plain name instead;
  - a channel (`<#id>`) reads `#name`, linked to the Frapp channel its messages landed in (`/chat?channel=<id>`).
    A thread links to its parent's channel.
    On the bot path a new channel of the import is made as soon as a page about to be written mentions it (a thread's mention makes its parent's), so every mention of an imported channel links.
    A channel no one mentions is made when the import reaches it; one that is mentioned and then never reached (the import stops, or Discord stops showing it) stays in Frapp, empty.
    The link opens the channel on web and on the phone; on web it opens in the same window, as a link to the dashboard's own pages does (#7609);
  - **a channel some members cannot read is never named**: it reads `#private-channel`, as Discord shows "No Access" to someone outside it.
    A thread is named only when Discord showed it to everyone, since a private thread may have had none of its messages imported.
    A channel with a Frapp channel is judged by that channel as it is now: named only when it is whole-chapter (`PUBLIC`).
    A channel with none (skipped, or never made) landed nowhere, and is named only when Discord showed it to everyone.
    Anything else, including a privacy nobody recorded, reads `#private-channel`;
  - a custom emoji reads `:name:`, a timestamp (`<t:…>`) an absolute UTC time, and a slash command `/name`;
  - an id none of that can name reads `@unknown-user`, `@unknown-role` or `#unknown-channel`, never the snowflake.
    That includes roles and channels deleted in Discord before the import, and the bot and booster roles the role step does not offer;
  - a token inside inline code or a fenced block, or escaped with a backslash, stays as written, as Discord shows it;
  - a name is inserted as plain text, since it is someone else's words inside another member's message.
    A user or role name keeps only its letters, digits and marks (above), so it cannot make a link at all.
    A channel name, and a user or role name written in full because it does not start with a letter, has brackets, angle brackets, backslashes, backticks, asterisks, underscores at a word's edge and bidirectional controls dropped.
    So a name cannot make a disguised link, restyle the words around it, or reorder them.
    A full name that is itself a URL stays one, and links on web and the phone, showing the address it opens.

  A bare mention is `@` plus one word, which is why names are written without their spaces (above).
  The `@unknown-*` placeholders read as mentions too, as they do in a member's own message.

  An upload has little to do: DiscordChatExporter's JSON already renders tokens as text unless it was run with `--markdown false`.
  For an import that ran before this, `apps/api/src/backfill-discord-mention-tokens.ts` applies the same rewrite to the rows already written.
  It runs only on an import that has stopped.
  While a failed or cancelled import has a new channel that was never made, it refuses unless told `--allow-unlinked`, since a rewritten mention can never be linked later: a failed import can be restarted first, and a cancelled one never will be.
  It names a user by the name the import stored on their own messages, since the mentioned-user lists were never kept: someone mentioned who never posted reads `@unknown-user`, and an upload's users read as their Discord username.

  A bot import written before the importer read members (2026-11-06) named people by their account and roles by their Frapp mapping.
  `apps/api/src/backfill-discord-import-people.ts` reads each of its authors from the server and rewrites their `author_name`, copies their avatar, and rewrites the mention text the old importer wrote for them and for each role to what it writes now.
  It works from text, since no token is left, so it reaches only people who posted in the import, and finds a role only under its Frapp role's current name.
  It leaves a name two people or roles shared (several Discord roles mapped onto one Frapp role) as it was, and an old name that is someone else's new one, which is also what makes a second run change nothing.
  Run after `backfill-discord-mention-tokens.ts` when both apply.

- **Moderating an archived message is not live.**
  The Realtime exclusion is a row rule, not an operation rule, so a soft-delete, pin or edit of an imported message reaches other members on their next channel read rather than immediately.
  Deliberate: the archive is static history and moderating it is rare, while the alternative reinstates the fan-out the exclusion prevents.

### Linking a member's Discord history

_Owner's decisions, 2026-09-29 (#2878)._

After a chapter moves off Discord, a member's own years of history would otherwise read like a stranger's: their Discord handle and a letter avatar.
A member fixes that by **linking the Discord account they used**, and from then on their imported messages in that chapter are theirs.

- **Only the member links, by signing in to Discord.**
  Settings → Linked apps (`/preferences?section=apps`) sends them through Discord's sign-in with the `identify` scope and nothing else (no bot, no server list), which proves the account is theirs.
  Rejected: _officer mapping_, where an officer matches Discord authors to members.
  It is faster at cutover, but an officer would be putting a member's name on words the member may not have written, and a wrong match publishes a false attribution to the whole chapter and aims blocks and reports at the wrong person.
  Also not built: _officer suggests, member confirms_.
  It keeps consent with the member but proves nothing, and needs a mapping screen, a suggestion state and a prompt that self-claim does not.
  It remains an option for members who no longer have their Discord account.
- **The handshake parks, then the member's own session confirms.**
  Discord's redirect is unauthenticated, so whoever approved on Discord need not be the member who started it: a member could send their authorize link to someone else and have that person's history attached to themselves.
  So the callback binds nothing.
  It parks the Discord account on the single-use handshake and returns the browser to that section with a one-time token, and `POST /v1/discord/author-link/confirm` links only for the member who started the handshake, in the chapter it was started in.
  It shares the bot connect flow's state table and its one registered callback URL (`/v1/discord/connect/callback`), tagged with a purpose so neither flow can spend the other's handshake.
- **The phone links from Settings → Linked apps too** (#5414, 2026-11-24).
  A tap on the unlinked Discord row opens the same sign-in in the system auth sheet, as Google Calendar's row does, and the handshake returns to the phone's Settings with the same token, which the phone confirms from its own session; a linked row's tap offers Unlink, confirmed first.
  The phone names its own Settings address (`client: mobile`, `return_url`, on `POST /v1/discord/author-link/start`).
  The server takes it only as the Settings screen in the app's own `frapp://` scheme (outside production also the staging app's `frapp-staging://`), checked when the handshake is minted and again on the redirect (`isAppReturnUrl` in `apps/api/src/domain/utils/app-return-url.ts`, shared with Google Calendar's return), and never follows any other address the request names.
  Never Expo Go, even on a local network: a member can send their authorize link to someone else to approve, and on a shared network the starter's own Expo Go server would catch the token.
  An expired handshake's row is kept a day past its expiry, so a late callback still returns to the phone with `expired` rather than to a web page.
  **Known gap, pending Paul:** `frapp://` is a custom scheme that another app on the phone can also claim.
  A caught token is useless to anyone but the member who started the handshake, but not to that member: one who sends their authorize link to somebody else and has an app on that person's phone catch the return could link that person's Discord account to themselves.
  The web flow has no such gap, because its token only reaches the approving person's own browser; a verified https return (an App Link / Universal Link) closes it on the phone too ([#5941](https://github.com/frapplive/Frapp/issues/5941)).
- **A link is per chapter, and one account is one member.**
  Linking in one chapter attaches only that chapter's imported messages and is invisible to every other chapter; a member of two chapters links in each.
  Within a chapter, a Discord account links to one member (another member claiming it gets 409) and a member links one account (linking a different one replaces the first).
- **Linking makes the member the sender.**
  It sets `sender_id` on that author's imported rows in the chapter's channels, and rows imported later attach as they are written.
  Rejected: resolving a second "effective sender" at read time.
  Block masking, the shared client classifier, reply quotes, reports and own-message rights all key on `sender_id`, in about ten places on the server and the clients; a second identity field would have to reach every one of them, and missing one leaks a block.
  So a linked row is simply the member's message:
  - it shows the member's current name and photo (#732);
  - a member who blocked them stops seeing it, with the masking contract above applying unchanged;
  - a report on it names them as the reported sender, so the queue leaves it out for them.
    That includes reports filed before the link: linking points their reported sender at the member.
    Unlinking leaves reports as they are: the member proved the account was theirs, and a report about their words stays out of their queue either way;
  - they may delete it, and nobody may edit it (§ Imported archive messages, Read-only).
    Unread counts, push and mentions do not change: they key on `kind = 'imported'`, not on the sender.
    The row keeps `author_name`, `author_external_id` and `author_avatar_path`, which is what lets an unlink put it back.
- **Unlinking** (`DELETE /v1/discord/author-link`) returns the member's imported rows in that chapter to their Discord name.
  Rows they deleted stay deleted.
- **Leaving the chapter keeps the link**, as it keeps the sender on the member's live messages.
  With the member off the roster, a linked row falls back to its Discord name, as every row does when the roster misses (`resolveAuthorName`).
- **Deleting the account removes the Discord identity.**
  `anonymize_user` deletes the member's links, clears the Discord name, avatar path and id on the imported rows attributed to them, and clears the Discord name on reports about those rows (the reported words stay, per [`data-retention.md`](../data-retention.md#individual-account-deletion)).
  Those rows keep the tombstone as sender, like the member's live messages; without the clear, the roster-miss fallback would show their Discord handle again and re-identify them.
- **Linking follows chat's billing rule.**
  The link routes are free-tier, like chat: a member can link or unlink for as long as they could delete the same messages.
  Account deletion, which removes the Discord identity outright, is never gated on billing.
- **User mentions (#2875).**
  No Discord id → member map is served.
  A linked row carries both its `author_external_id` and its `sender_id`, which is what a rendered Discord user mention can link from; a chapter-wide map would hand every member the Discord id of someone whose messages they cannot read, or who linked before anything was imported.
- **Imported authors keep their Discord avatar.**
  The bot path copies each author's server avatar, else their account's, into the import's archive beside its attachments, once per import, as a 128px PNG.
  A default avatar, or one Discord no longer serves, leaves initials.
  Members see an unlinked author's Discord avatar on web and on the phone.

## A channel's next meeting

A channel shows its next event, and a member can put a message on that event's agenda (#7689, Paul, 2026-12-11). Which channel an event shows in, and how a message is added to the agenda, are specified in [`../events.md` § Shows in a channel](../events.md#shows-in-a-channel).

## Message Kinds and Actions

`chat_messages.kind` extends the simple TEXT/POLL distinction:

| Kind           | Description                                                                                                                                                                                                                                                                                                                                                      |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `text`         | Plain text message (default)                                                                                                                                                                                                                                                                                                                                     |
| `event`        | Event RSVP card (created by `/event` slash command)                                                                                                                                                                                                                                                                                                              |
| `task`         | Task assignment card                                                                                                                                                                                                                                                                                                                                             |
| `poll`         | Poll (inline vote)                                                                                                                                                                                                                                                                                                                                               |
| `signup`       | Sign-up sheet: named slots with a limit, and who holds which, on web and mobile ([integrations.md § Sign-up sheet cards](./integrations.md#sign-up-sheet-cards), #3926)                                                                                                                                                                                          |
| `form`         | Form: a questionnaire; each member's answers are private to them and the form's creator ([integrations.md § Form cards](./integrations.md#form-cards), #3926 step 3). On web and the phone                                                                                                                                                                       |
| `role_picker`  | Role picker: an officer's card listing Non-chapter business roles, each of which every member can join or leave, on web and the phone ([integrations.md § Role picker cards](./integrations.md#role-picker-cards), #4958)                                                                                                                                        |
| `find_time`    | Find a time: proposed times each member answers Yes, If needed or No, names per time, that its organizer schedules as an event, on web and the phone ([integrations.md § Find a time cards](./integrations.md#find-a-time-cards), #6335)                                                                                                                         |
| `minutes`      | Posted minutes sent to a channel: the meeting's name and day and Open, never the minutes' words; written only by `POST /v1/meetings/{id}/send`, on web and the phone ([meetings.md § Sending minutes to a channel](../meetings.md#sending-minutes-to-a-channel), #7285)                                                                                          |
| `bid_accepted` | A prospect's yes to a bid in the recruitment card channel ("Leo Park said yes · Spring 2027 · 4 of 12"; candidate, class and counts in `payload`). Server-only: `BidWelcomeService`, one card per bid (`client_message_id`) ([`../ifc-recruitment.md` § Bids](../ifc-recruitment.md#bids), #6561)                                                                |
| `dues`         | Dues reminder card — in the enum, shown as plain text on both apps since dues's front end was removed (#7928)                                                                                                                                                                                                                                                    |
| `points`       | Points grant or deduction notification (`/points`)                                                                                                                                                                                                                                                                                                               |
| `hours`        | Service hours log confirmation (created by `/hours log`)                                                                                                                                                                                                                                                                                                         |
| `rush`         | Recruitment candidate card (created by `/<vocab> add`; live votes and bid via GET), on web and mobile                                                                                                                                                                                                                                                            |
| `audio`        | Voice memo (mobile-native): recorded, uploaded to Storage, sent with waveform metadata — **specified, not yet in `CHAT_MESSAGE_KINDS`**                                                                                                                                                                                                                          |
| `pulse`        | Chapter-health catch-up card — see [catch-up.md](./catch-up.md) — **specified, not yet in `CHAT_MESSAGE_KINDS`** (#821)                                                                                                                                                                                                                                          |
| `ask_answer`   | A Frapp Intelligence answer its asker posted to the channel: the Frapp sender's row, the answer's words as `content`, who asked and the sources in `payload`. Server-only, never edited, deleted by its asker or a `channels:manage` holder, notifies nobody ([`../ai.md` § Posting an answer to the channel](../ai.md#posting-an-answer-to-the-channel), #4713) |
| `system_audit` | System-generated notice, never client-postable. Its server-side writers and where each posts: [integrations.md § Server-originated kinds](./integrations.md#server-originated-kinds-anti-forgery)                                                                                                                                                                |
| `imported`     | A read-only archive message brought in from another system (Discord). Server-only; see _Imported archive messages_ below                                                                                                                                                                                                                                         |
| `loading`      | Client-side placeholder while NestJS RPC completes a heavy command. `_status: "recorded"` is the terminal form when the write committed but the chat card did not post — no Retry, no Discard                                                                                                                                                                    |
| `announcement` | Broadcast announcement                                                                                                                                                                                                                                                                                                                                           |

Rows marked _specified, not yet in `CHAT_MESSAGE_KINDS`_ are absent from the enum.
Everything else is built.

**In the new look** (web and the phone, behind the preview, [`spec/ui/cutover.md`](../../ui/cutover.md); #6450, #6994) a card message shows as its card in place of the message's words, with the same content, words and rules on web and the phone (`readDrawnCard` in `@repo/chat-core/card-lines`, `pollCardVoting` in `@repo/chat-core/polls`, `taskCardPresses` in `@repo/hooks`). From an event's or a task's card a member can open that event or task, as from its pill (#7005, #7007).
Posted minutes sent to a channel (`minutes`, #7285) show "Minutes", the meeting's name, its day and type, and Open, under the sender's note, never the minutes' words ([meetings § Sending minutes to a channel](../meetings.md#sending-minutes-to-a-channel)).
A yes to a bid (`bid_accepted`, #6561) shows who said yes, the class and its count, and the class's channel to open once it has one; a build that doesn't know the kind shows its `content`.
The other cards work in the new look too, on web and the phone (#7590 part 3): `signup` (claim and give back a slot, or answer a headcount with its note; its organizer exports the list), `find_time` (answer each time), `form` (its title, question count and whether you answered), `ask_answer` (who asked, and the answer with its numbered markers and sources, as on the Ask screen), `points`, `hours`, `role_picker` (join or leave each role), `rush` (vote and extend a bid, behind the chapter's recruitment module and subscription) and `announcement`. A card keeps its message's Pinned and Important marks. The audit log's entries stay one line each, with the same message actions, on web and the phone.
The new look also has, on web and the phone (#7590 part 3b):

- **Forms.** A member opens the form from its card (Open while your answers load, then Fill out or Edit your answers, and View or View your answers once it closes). Its poster also gets Responses: a Summary and an Individual view, who hasn't answered yet, and Export as CSV, Excel or Google Sheets (the phone exports CSV only, not built yet: [#7992](https://github.com/frapplive/Frapp/issues/7992)). The form keeps today's rules: answers are read again on every open, a note says when they can't be checked, required questions are named before sending, a closed form is read only, a save still in flight holds a reopened form, and a form deleted while open closes. Answers not yet sent are kept as a draft per form for the signed-in member in this chapter (the kept-drafts store), so leaving the form any way keeps them for the next open; they go once sent, when the member chooses Discard on leaving, and at sign-out ("Answers sent", "Answers updated"; `formCardButtons` and `FORM_PAGE_WORDS` in `@repo/chat-core/forms`, `useFormFill` in `@repo/hooks`).
- **Closing early.** A card's poster or a `channels:manage` holder can close sign-ups, a form or a Find a time early, on a sent, open card, never in the audit log or an archived conversation, after confirming, with today's words (`closableCardKind` in `@repo/chat-core/message-menu`).
- **Find a time's Schedule.** Its organizer can schedule any of its times (`canScheduleFindTime`) until a time is scheduled: that starts a new event filled in from that time, posts the event's card in the conversation and links the event to the card (`findTimeSchedule` in `@repo/chat-core/find-time-schedule`).
- **Sign-up Export**, for the poster or a `channels:manage` holder once anyone has signed up: CSV, Excel or Copy for Google Sheets, from `signupExportRows` (the phone exports CSV only, not built yet: [#7992](https://github.com/frapplive/Frapp/issues/7992)).

`dues` and `loading`, and any card whose payload doesn't read, show as one line (`replyPreviewText`). A deleted card says "Deleted", as any deleted message does, never what it held.
The pinned list, search, a reply's quote and the reply being written show every card as that one line too.
In a thread cards work as in the conversation, and a vote in it goes to its own row.
Each card names its type, a title in the member's words, and its facts:

- **Event:** "Event · Brotherhood" (its type, read from the event; "Event" alone for an event with none; then "Tentative" for an event not yet firm and "Required" for one that requires the viewer), the name, then when (`formatEventWhen`), where and its points ("5 points", on an event that takes attendance), taken from the event as it is now once read (its shape too: an event edited to all day or time TBD shows by its days, and one edited to calendar only or time TBD drops its points), else from the posted snapshot. A holder of `events:update` or `events:view_attendance` also sees the first few who checked in and "9 checked in"; a member sees no count, and there are no sign-ups to count (the API has none). Open event goes to the event (`eventWebHref`), where checking in and Can't make it are. An event the API answers 404 for says "This event isn't available." instead, with nothing to open: that is an event deleted since, and also one aimed at roles the viewer isn't in, which the API 404s rather than 403 so as not to confirm it exists, so the card never says which.
- **Poll:** "Poll" ("Poll · Pick any" on a multi-choice poll, #8070), the question, and each option with its mark (round on a single-choice poll, square on a multi-choice one, ticked where you picked it), its label, its count and its share (`pollOptionPercent`), then "24 of 47 voted · Closes Monday at 9 PM" (of the conversation's readers; "No votes yet", "Closed" and "No end date" in their places). Pressing an option votes for it, as today's card does: not ahead of the server, never on a closed poll, a message still sending, in the audit log, or while Polls is off or not yet known to be on, which the card says (with Try again when the check failed). Closing a poll early is a row in the message's menu (#6804).
- **Task:** "Task", or "Task · In progress" with its status for whoever can read it (its assignee and a `tasks:manage` holder), the title, then "For Devin Okafor" (whom it is for now, after an officer hands it on; "For you" for its assignee), the due line (`taskDueLine`, marked once overdue), how far through its subtasks ("1 of 2 subtasks"), what marking it done asks for ("A photo when done", "A link when done", only until it is marked done) and its points as they are now. The one action there follows `taskCardControls`: the assignee's Start, and Mark done when it needs no proof and wasn't sent back; an officer's Confirm when the task asked for no proof, since the card doesn't show a photo or link to look at first. A Mark done that needs proof or a reply, a Confirm of a photo or link, and Send back open the task (Open task), where the proof is; an officer also gets Open task on a task the card offers them nothing on, until its points are paid, to edit it there. Nothing is offered until the task is read or while Tasks is off, and the actions wait (shown, but held) for the message to send, for the chapter while it loads, for its subscription and for a connection. A posted task always has its assignee, so the board's Claim is that assignee's Start.

`chat_messages.kind` carries no CHECK constraint, so adding a kind is a code change rather than a migration — but it is a change in **three** places, and missing any one fails differently:

| Declaration                                   | Consumed by                                                                                         | Symptom if missed                                                |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `apps/api/src/domain/entities/chat.entity.ts` | `@IsIn(...)` in `chat.dto.ts` — the live send gate                                                  | API rejects the send                                             |
| `packages/validation/src/chat-message.ts`     | `SendChatMessageSchema`; currently unreferenced, kept as the shared contract for non-Nest consumers | Nothing fails today — the shared contract silently diverges      |
| `packages/chat-core/src/types.ts`             | `coerceKind` in `normalizeRow`                                                                      | Row is silently rewritten to `text`, so the renderer never fires |

Unknown kinds degrade to plain text — on web via that `coerceKind` rewrite, which runs _before_ `MessageRenderer`'s `default:` branch is ever reached.
Either way the `content` string is what the user sees, so every rich kind must write a readable one.

`chat_message_actions` records per-user actions on messages (reactions, RSVPs, votes, payment confirmations).
Indexed on `(message_id, user_id)` for per-message aggregation and `(user_id, action_type, created_at desc)` for user history.

## Hot-path client behavior

These are the user-observable guarantees of the chat client (web and mobile), independent of the underlying implementation:

- **Optimistic + idempotent sends.**
  Every send/react/card-action is applied to the local view immediately under a client-generated UUID (`client_message_id`), then confirmed against the canonical row.
  A failed send rolls back with a toast; a duplicate (same `client_message_id`) reconciles to a single message — racing two sends of the same body yields exactly one stored message, never two.
- **Offline composer queue.**
  Drafts persist across reloads/cold launches.
  Messages composed while offline are queued and flushed in order on reconnect.
  A send that hard-fails (4xx) surfaces inline with a retry affordance rather than disappearing.
- **Composer keyboard contract (web).**
  Enter submits the message, Shift+Enter inserts a hard break, and Cmd+/ (Ctrl+/ on Windows) opens the slash palette.
- **Reconnect indicator.**
  On loss of the realtime connection the client retries with capped backoff and says so in the app's one connection indicator: "Reconnecting…", or "Live updates paused" once it falls back to polling, while the app's own connection is healthy, and "Slow connection" or "Offline" when that is the cause ([`connection-state.md` § One indicator](../../ui/resilience/connection-state.md#one-indicator)).
- **Resubscribe before backfill.**
  On reconnect the client resubscribes to realtime first and backfills only once the channel reaches `SUBSCRIBED`, reading from its last-seen message id.
  Backfilling first would drop every row written between the query and the listener attaching.
  Overlap is safe because the per-channel merge is idempotent on `client_message_id`, so nothing duplicates.
  Implementation: `packages/chat-core/src/realtime-manager.ts` (its test suite names this the subscribe-then-backfill gate).
- **Empty states are explicit.**
  No visible channels, no messages in a channel, no DM threads, and no search results each say so plainly, never a blank.
- **Author and DM names resolve by id, client-side, from one narrow roster.**
  A message carries only `sender_id`; a DM channel carries only its server-generated `dm-<userA>-<userB>` / `group-dm-<epoch>` name plus `member_ids`.
  Both clients resolve those against a single cached chapter projection — `GET /v1/members/roster`, which returns `{ user_id, display_name, avatar_url, role_color, title }` (`title` is the member's title by [`rbac.md` § Rank](../rbac.md#rank); added for New message, #6449) and deliberately nothing else, so rendering a name never puts the chapter's contact details on a device.
  `role_color` is the color (a palette value or a readable custom hue, [`rbac.md` § Role Lifecycle](../rbac.md#role-lifecycle)) of the member's highest-ranked colored role, or `null`, and paints the author's name on both clients ([`rbac.md` § Role Lifecycle](../rbac.md#role-lifecycle), #3485).
  Wherever a member is shown, on web and the phone (a message's author, a conversation in the list, a channel's members, the `@` picker, the Directory and a member's profile), their avatar is their profile photo from that roster (`avatar_url`, signed by the API), else initials of the resolved name, and a loading or failed photo never leaves a blank (#732, #2884);
  a row with a `sender_id`, a linked imported row included, shows only the member, never its Discord snapshot, and only an imported author nobody has linked shows their Discord avatar (`resolveAuthorAvatar`, #2878).
  The phone caches each photo on disk by its storage path rather than its signed URL, so the API re-signing a photo doesn't download it again; a new photo is a new path, so it is never served stale.
  A 1:1 DM shows the other participant; a group DM keeps a chapter-supplied title and otherwise summarises participants.
  A sender that cannot be resolved — a deleted account, whose membership row `anonymize_user` purges — degrades to a truncated id rather than a blank name, and an empty stored `display_name` counts as unresolved because the column is `NOT NULL DEFAULT ''`.
  The system actor (`SYSTEM_SENDER_ID`: the welcome, a poll's closing notice) is on no roster, so it is named before any lookup: it reads "Frapp" (`SYSTEM_AUTHOR_LABEL` in `@repo/validation`, which `@repo/hooks`' `resolveAuthorName` uses) wherever an author is named, including web's new-message announcement, and on both clients its avatar is the Frapp crest, never initials, even before the image loads (#3347).
- **The name is deliberately not joined onto the message.**
  Messages reach the cache four ways, and the live one is a `postgres_changes` echo of the `chat_messages` row, which cannot carry a join.
  A join would therefore leave every live-arrived message unnamed for the whole session, not briefly: that handler advances the last-seen cursor, the `since` window below is exclusive, and both channel queries set `staleTime: Infinity`, so nothing re-fetches the row.
  Resolving by id is the only option that behaves the same on every path.

## Reconnect replay

`GET /v1/channels/{id}/messages?since=<message_uuid>&limit=<n>` returns the **newest** `n` messages created after that message, newest first.
It is not the `n` right after it, so a page of exactly `n` rows may not reach back to the cursor (#2807).
"After" is strictly later `created_at`; no write path today produces a row tied with one a cursor can sit on (#3055).

When no message in the channel has that id (one hard-deleted since, or another channel's), the answer is a 404 with the code `chat.since_not_found` (`CHAT_SINCE_NOT_FOUND_CODE` in `@repo/validation`), not the channel's newest page.
The code is what tells it apart from the route's other 404, a channel the caller can't read.

Clients read it after resubscribing (Resubscribe before backfill, above).
How they merge the page, a full one included, is [`message-delivery.md` § Receiving Messages](../../ui/resilience/message-delivery.md#receiving-messages-realtime).

## Web ↔ mobile parity

The mobile (Expo) chat experience shares web's realtime transport and outbox, so **the offline composer queue behaves the same across platforms**, both running the same `@repo/chat-core` code.
Chapter presence is shared too since #3917: both run `@repo/hooks/use-chapter-presence` (§ Online/offline presence).
Reactions round-trip on both, and both have four quick reactions (`QUICK_REACTIONS` in `@repo/chat-core/emoji-recent`) and a full picker over one catalog (`@repo/chat-core/emoji`, emojibase's Emoji 14 and older, bundled rather than fetched), for reacting to a message and for adding an emoji while writing.
Each opens on the member's recent emoji on that device, most recent first, then every emoji by group (2026-11-12).
In the new look the quick reactions and the picker's first section are the member's frequently used emoji instead (Paul, 2026-12-03, #6735, direction A): each use counts half as much every 14 days, so this week's emoji overtake last month's; only adding a reaction or writing an emoji counts, never taking one back; a device with recents starts from them; and the quick row is topped up from `QUICK_REACTIONS` until the member has four of their own (`@repo/chat-core/emoji-frequent`). The skin tone is chosen once per device and the picker shows people and hands in it (`@repo/chat-core/emoji-skin`). How the picker looks: [`frapp-ui.md` § Emoji picker](../../ui/design-system/frapp-ui.md#emoji-picker). Both apps have it, under the same keys (#6735, #6978).
In the new look every emoji is drawn as Google's Noto image, the same on every device, instead of the system's own (Paul, 2026-12-03, #6735; Windows' looked "really old"). The rules are `@repo/chat-core/emoji-image`: which characters are an emoji (`splitEmoji`; `©`, `™` and arrows stay text unless U+FE0F asks for the emoji) and each one's image name. Frapp serves the images itself, never a third party: web copies them at build from `emoji-datasource-google` into `/emoji/<version>/`, with the Apache 2.0 and MIT notices beside them, and the phone fetches them from Frapp's web address and keeps them ([`frapp-ui.md` § Emoji](../../ui/design-system/frapp-ui.md#emoji)). The emoji's characters stay under the image, so copying a message copies the real emoji, and an image that can't load leaves the system's glyph. It covers every emoji a member sees, on web and the phone (not built yet in web's account menu name, which still draws the system's emoji: [#7992](https://github.com/frapplive/Frapp/issues/7992)): the picker and quick reactions, reactions on a message, emoji in a message's words (not in code), a conversation's last line in the list, a quoted reply, chat search's hits (a searched word inside an emoji lights the whole emoji, never half of it), Search's and the bell's rows, the names members give channels, categories, group conversations and the chapter, a channel's description, and people's names wherever they are shown, the member's own included (#6796, #6978, #7028). The legacy app keeps the system's emoji.
Card messages work on both apps (#3185, #3383). `dues` shows as its `content` text on both (#7928), and so does `loading`, the stand-in for a heavy write in flight (a slash command, or a Task, Service hours or Event created from the composer, "Creating task …"), until the server's card replaces it ([`integrations.md`](integrations.md)).
Differences that are canonical:

- **Voice memos** would be mobile-native: recorded in the composer, uploaded to Storage, and sent as `kind="audio"` with waveform metadata, with web clients playing them back.
  **Specified, not built** — `audio` is not in `CHAT_MESSAGE_KINDS`, as the Message Kinds and Actions table above records, so this describes the intended behavior rather than a shipped one.
- **Presence lifecycle on mobile** — **specified, not built.**
  The chat-topic presence payload carries no status field: it is exactly `{ userId, ts }`, pinned by key-set equality in `presence-contract.spec.ts` because widening it silently breaks push suppression.
  Nothing binds `AppState` to presence on this topic.
  As designed it would map app state to presence: backgrounded → `idle`, force-quit → `offline` — statuses that today are derived from the age of `ts`, never written.
  (A _picked_ Idle or DND is written, but on the chapter topic, never this one: § Online/offline presence, Member-set status.
  The _chapter_ topic is bound to `AppState` since #3917: a phone switched away says `away`, reads Idle for five minutes, then leaves and reads Offline there: § Online/offline presence, On the phone.)
- On the phone, a signed-in member lands on chat, on the channel list.
