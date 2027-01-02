# RBAC rules

Who may do what in a chapter: the invariants, the choices that look like mistakes but were made on purpose, and the reason behind a tested rule that someone would otherwise simplify away. The code and its tests are the record of the rest, and the permission catalog is `PERMISSION_REGISTRY` in `@repo/validation`. The old text is in Git history at `c731e38`.

A line marked *(untested)* is built but no test pins it.

## Permission Model

- Permissions are plain strings. An unknown string is stored, not refused *(untested)*, and on its own it opens nothing.
- `council:` strings belong to councils. A chapter's role or tier can't hold one.
- Chapter config, profile, goals and custom field writes ask for `chapter-config:manage` together with `chapter-config:view`, because the Settings pages need `view` to show. The minutes template and the school and council links ask for `manage` alone, as does matching roles to a council's jobs.
- `ai:act` adds no authority. Each action still needs its own permission, checked when it is proposed and again when it is confirmed.
- `ai:connect` starts on for a chapter's top tier only, in a new chapter and in every chapter there was when it came (owner, 2026-12-29, #9371). [`ai.md` § Connected AI apps](ai.md#connected-ai-apps) says what it opens.
- `announcements:post` and `alumni:post` no longer decide who posts; a channel's lists do. Both stay until #4286.
- Nobody can give the Alumni role without holding `alumni:post`, because every role needs its permissions held. No starting tier has it, so until a chapter grants it only the President can (#5729).
- `route-access-ledger.spec.ts` proves that a route behind the permissions guard asks for some permission, not that it asks for the right one. These pairs are in the route decorators and no test names them *(untested)*. Check them by eye when you edit a decorator:
  - Billing status needs `billing:view`. Checkout and the billing portal need `billing:manage`.
  - Transferring the presidency needs `*`.
  - Removing a member needs `members:remove`.
  - Changing a member's roles, and giving one role to several members, need `roles:manage`.
  - Timing out needs `members:timeout`. Muting needs `members:mute`.
  - Creating, listing and revoking invites needs `members:invite`.
  - The audit log needs `chapter-config:view` and `members:view`.
  - Reports need `reports:export`.
  - Ask, the summary of what a member missed, hints on a member's own message and Report this need `ai:use`.
  - Starting a semester rollover needs `semester:rollover`.
  - Logging service hours needs `service:log`. Approving or rejecting them needs `service:approve`.
  - Creating a channel needs `channels:create`. Editing or deleting one, and pinning, need `channels:manage`.
  - Creating an event needs `events:create`. Creating a poll needs `polls:create`.
  - Asking a prediction needs `predictions:create`. Confirming one needs `predictions:manage`.
  - Setting what a member owes in study hours, and reading anyone else's, needs `geofences:manage` ([`study-hours.md`](study-hours.md#who-owes-hours)).
  - Starting minutes needs `meetings:record`. Deleting them needs `meetings:delete`, checked in the service and not on the route, because an author may delete their own unposted draft.
  - Uploading to Backwork needs `backwork:upload`. Deleting a department, professor or resource needs `backwork:admin`.

## Permission Check Algorithm

- Resolve a member's roles inside the active chapter only, because a member row can carry a stale id or another chapter's. Such an id grants nothing, and a request with no chapter is denied.
- A role change or a removal reaches reads within 5 seconds, and at once on the API instance that made it. Reads that arrive together may share a lookup up to 250 ms old (Paul, 2026-11-13, #3752), and one instance may reuse a member's context for 5 seconds (at Paul's ask, 2026-12-09, #7465). The delay was accepted because one app open sends about 70 requests, which once stalled production.
- A request that may write never shares or reuses another request's lookup, so a role change stops a write at once. Within one request, sending a message, reacting, and marking a channel or thread read decide on the one lookup their own checks made, because none of them changes a membership or a role.

### Lifecycle rules are separate from permissions

- What a member is left out of (events and tasks for everyone, study hours, points) hangs on their roles' switches ([§ Included in](#included-in)), not on a permission. Those routes ask for `members:view`, which the people left out hold too, so the services enforce it and the guard can't. Chat has no such rule: its lists decide.

## Role Lifecycle

- Find a system role by its `system_key`, never by name, because chapters rename them. The API can't write the key, so nobody can make a role that passes for a seeded one.
- A chapter that renamed a system role before keys existed has no key on it. Such a role isn't a base role and starts with every switch on ([§ Included in](#included-in)), and the presidency claim refuses everyone, because the claim grants `*`.
- The President role is found as the system role that carries `*`, not by its key, because of those same chapters.
- Starting permissions reach new chapters only. An existing chapter gets a new one when a migration grants it or when its officers switch it on (Paul, 2026-11-10).
- Members start with broad permissions and a chapter tightens them (Paul, 2026-11-07, #3709). The officer tiers carry the member permissions too, because an officer invited straight into an office may hold no base role.
- Moderators are a tier of their own, not a seat in the chairs' tier, because a role in a tier opens every channel, document and task list that names the tier (Winston, 2026-11-30).
- `display_order` is not cosmetic. Within a tier it decides a member's title, their name color and who may claim a vacant presidency, so reordering is checked by rank.
- Deleting a role strips its id from every holder in the same transaction, because a member whose only role was a deleted one used to be locked out of every route.

## The Everyone role

- Every member holds Everyone. A database trigger adds it to any member row that lacks it, so no path that writes members has to remember.
- Everyone always keeps `members:view`. Without it, every member with no base role would be locked out of chat, the roster and events, and nothing would warn the officer.
- Nobody gets a base role (New Member, Actives, Alumni) automatically. A join gives the invite's role and Everyone, and opens no private channel by default (Paul, 2026-11-21, #5802).
- Actives can't leave its tier, because the presidency claim stops there. Outside the tiers, anyone with a role in any tier could claim `*`. New Member and Alumni can't be lifted above it, and the claim skips them wherever they sit.
- Everyone is exempt from the rank rule and from the rule that you must hold what you give, because every member gets it anyway.
- On an invite, "Member" and "Everyone" mean the Everyone role unless a role still has that name, because shipped phone builds send them.
- A role or tier can't take a name that reads as `@everyone`, `@here` or `@Frapp`, because pinging it would never reach it. Only a change of name is checked, so an older role with such a name can still be edited.

## Included in

Four switches on a role's page say what its holders are included in: **Events for everyone**, **Tasks for everyone**, **Study hours** and **Points** (Paul, 2026-12-23, #8816). They replaced rules that read the Alumni role. The rule is `role-inclusion.ts` in `@repo/validation`. No limit may read the Alumni role itself.

- A role starts with all four on. Alumni starts with all four off, and a chapter can change that.
- Off on any role a member holds wins, whatever their other roles say, so an alum who is also Treasurer is still left out.
- A switch is only about what is for everyone. Naming a role or a person always reaches them.
- A member with no base role (New Member, Actives, Alumni) is left out of all four until an officer gives them one. An office alone doesn't count. In a chapter with no base roles, nobody is left out for this.
- Events and tasks read the switches when one is made, so those already made keep who they were for. Study hours, points and Up for grabs read them live. The details are each area's: [events](events.md#who-everyone-leaves-out), [tasks](tasks.md#who-a-task-leaves-out), [study hours](study-hours.md#on-your-own), [points](points.md#leaderboard).
- Whoever may edit the role may flip its switches ([§ Rank](#rank)). They grant nothing, so there is no rule that you must be included yourself.
- Everyone has no switches, because it is what "everyone" means before a role leaves anyone out.
- A role members pick themselves (Non-chapter business) always has all four on, or a member could pick their way out of a required event. A role with one off can't be marked, and a marked role's can't be turned off. A database constraint holds the same.
- Each flip is in the chapter's audit log, with who did it.

## A role's email

A role can keep a Google account of its own, such as the president's, that is handed from officer to officer (#6598). It opens the role's folders in the chapter's Google Drive, beside the officer's own account, while [access there follows Frapp](chapter-docs.md#access-in-google-drive).

- It never signs anyone in to Frapp.
- It opens what the role and Everyone open together, and nothing the officer's other roles do.
- Whoever may edit the role sets, changes or removes it ([§ Rank](#rank)), so the President's is only the President's to set.
- Setting one also takes holding every permission the role carries, because the address opens what the role opens. Removing one doesn't.
- Every role but Everyone can have one, one each. It can be set only once a Google Drive folder is connected, because it is for nothing else.
- A six-digit code sent to the address proves it, under the same limits as a member's contact email. The address before it stays until the code is confirmed.
- Whoever newly gets a role that has one is told to change its password ([`notifications.md`](notifications.md#what-a-push-says)), because the last officer knows it. Frapp can't change it, and never holds it. That covers an officer giving the role, an invite that carries it, a transfer and a claim. Someone who picks a role themselves isn't told.
- Deleting the role deletes its email, and the address comes off the Drive folders. Disconnecting Drive keeps it, and the role still shows it so it can be removed.
- Setting and removing one are in the chapter's audit log, with the address before and after.

## Tiers and overrides

- Nothing may read meaning into a tier's name or number beyond "a lower position ranks higher", because each chapter names, adds and orders its own (Paul, 2026-11-10, #4071).
- A member holds the union of their roles. An "off" override acts on its own role only. There is no deny across roles and no override for one person.
- `roles.permissions` is always the role's effective list. The database rewrites it in the same transaction as any tier or override change, so read that column and never work it out again from the tier.
- A tier never carries `*`, because every role moved into it would get it.

### Groups are not roles

- A group grants no permission.
- Only a pledge class's group may stand on an access list. A class year's or a major's never does, because members set their own year and major and could let themselves in (#5778).
- Once a channel's list names a pledge class, moving a member in or out of it, or deleting it, also needs `channels:manage`, because it changes who can read the channel.
- Don't rebuild groups that officers fill by hand. A role with no permissions does the same job (Paul, 2026-11-30, #6290).

## Rank

- `rank-reach.ts` in `@repo/validation` is the one copy of these rules. The API enforces it and both apps predict from it.
- A title, a name color and the order of role chips decide no permission.
- For everyone but a `*` holder, nothing at or above your own rank can be edited, created, moved or reordered, your own role included.
- Nobody grants a permission they don't hold. That includes switching on an override the tier already grants, because the override outlives the tier's next change. Taking a permission away is not limited this way.
- Every role you add to a member must carry only permissions you hold, even when it ranks below you, because a second account could otherwise collect them.
- On a peer, you may give and take only roles ranked below you, so nobody strips a peer's office (Paul's go, relayed by Shawn, 2026-11-23, #5880).
- On a member ranked above you, the President included, the same roles are in reach and nothing higher (Paul's go, relayed by Shawn, 2026-11-23, #5913). An accepted effect: in a chapter that gave its chairs `alumni:post`, a chair can give the President the Alumni role, and the President then counts as an alum.
- `roles:assign_own_level` adds roles at your own level, for members at or below it and never for one above. No tier starts with it (Paul, 2026-11-20, #5725).
- Removing a member stays strictly below your rank. Nobody removes themselves, the President included, because that would leave the chapter without one.
- You may correct another member's name or graduation year at your own rank, but not above it (Paul's go, relayed by Shawn, 2026-11-23, #5901). This is narrower than the rule for roles on purpose.
- Timeouts and mutes follow the removal rule, and so does lifting them. Nobody can time out or mute a `*` holder, not even another `*` holder *(that case untested)*. Unmuting may also reach a `*` holder, so a mute left from before they became President can be lifted *(untested)*.
- A caller whose roles all sit outside the tiers reaches nothing, whatever permission they hold.
- Invites grant only roles ranked below the sender, never a peer's (Paul, 2026-11-16, #1830). No invite grants a role carrying `*`.
- Redeeming an invite judges it again by the sender's roles at that moment, and the sender must still be a member who holds `members:invite`. If it fails, the join is refused and the token stays unused. It does not fall back to Everyone.
- An invite that names a role the chapter doesn't have is refused, because a role created later under that name would take the invite over. An invite whose role is deleted later gives Everyone, but a new role with the old name still takes it over (#7621). Redeeming checks that role against the sender's rank.
- An officer lists and revokes only invites they could send themselves (Paul, 2026-11-13, #4546), because a listed link can be copied and used. An old invite to a role carrying `*` is listed for everyone who invites, because redeeming it is always refused.
- A member's copy of a chapter link is judged by the officer who made the link, not by the member who shared it.

## Self-assignable roles

- A role members can pick for themselves must have no `system_key`, sit outside the tiers and hold nothing beyond `channels:read:` strings. Even a tier below Actives is refused, because a later tier edit could give the role permissions or lift it into the presidency claim.
- Marking a role needs the officer to hold everything it carries, because marking gives it to anyone who asks.
- A database constraint holds the same rule for every writer. A save that read the role before it was marked fails instead of handing members a permission.
- Someone holding a role with Events for everyone off can't join one, because an event that names a role invites its holders whatever their switches say, and that is an officer's choice. They can still leave one.
- A member can leave only a role that is still marked, so a role an officer gave stays until an officer takes it off (Paul, 2026-11-19, #5650).
- Joins and leaves are audited for officers only, because one role picker can draw a join from every member.
- Where picking shows in the apps is provisional until Shawn settles it with Paul (2026-11-14).

## Default Invite Role

- The chapter's default is stored as a role id, not a name, because a rename or delete would otherwise quietly demote every later invite.
- The service checks that the role belongs to the chapter. The foreign key proves only that the role exists, and the API bypasses RLS.
- The default can't be a role carrying `*`, even when the President sets it. Whoever sets it must be able to invite into the role.
- When the sender can't reach the default, the invite gives Everyone. When the sender names a role they can't reach, it is refused.

## Presidency Transfer

- `*` moves only by a transfer or by a claim. Every other path that sets roles refuses to add or remove a role that carries it.
- Each is one database transaction, so a chapter never ends up with two Presidents, or with none because a transfer failed halfway *(the rollback is untested)*.
- Claiming checks `needs_president` and that the claimant still holds the eligible role again, inside the transaction that grants `*`, because the service's own check ran before it. Two claimants can't both win *(untested)*.
- Reading the claim status and claiming need only `members:view`, because the eligible officer may not hold `roles:manage` *(untested)*. The service checks who is eligible; the status read is only advice for the screen.
- Claimants are found by tier first, not by `display_order` alone, because a `roles:manage` holder can set the order and make themselves the only claimant.
- The search stops at Actives, or any member could claim `*`. When nobody is eligible, Frapp support steps in.
- A failed status read must never look like "no eligible officer".
- A failure to flag the empty presidency doesn't stop an account deletion, because erasure comes first.
- Saving a member's roles locks the roles before the member row, the same order as deleting a role. It is refused if the row moved since it was read, because the save would otherwise put a deleted role's id back.

## Custom roles folded into roles

- The leftovers of the old second role system stay until #4194: the `chapter_custom_roles` table, `members.custom_role_ids`, and `GET /v1/custom-roles`, which answers `[]`. Shipped phone builds still call that route and read that field. Nothing reads any of them for access.
- A save that sends a non-empty `custom_role_ids` is refused, because it comes from a page loaded before the change and its role list is stale.
- Checks for moving `*` look at the permission, not at the President role, and compare the lists as sets, because an old role may still carry `*` and a repeated id must not slip one through.
- `*` can be taken off such an old role, but never off the President role, because the chapter could not get it back.

## Custom-field visibility tiers

- A `self` field is for its owner only. The President does not override it.
- An `exec` field opens to holders of `roles:manage` or `members:remove`, because there is no exec permission. Granting either one widens who reads those fields.
- A field the viewer may not see is never queried, so its value can't reach the response. The apps are not what hides it.
- Members read all their own values, every tier included. That route takes no member id, so it can't become a way to read someone else's.
