# Members rules

What someone changing the directory, pledge classes, profiles, member fields or invites has to know and can't get from the code or the tests: who may see or change whose data, choices that look wrong but were made on purpose, and why. The code and its tests are the record of the rest. The old text is in Git history at `c731e38`.

## Directory

- The officers lead the list, by rank, and are left out of the members under them. They are found among everyone, not among the Actives, because an office may be the only role someone holds. They lead only the plain list: a filter, a search or another order puts everyone in one.
- Reading the directory and any member's card needs `members:view`.
- Search looks at custom field values too, but only at fields the viewer may read, because a match would give the value away.
- Search looks through everyone, whichever list is open, because it is the only name search the directory has.
- The graduation year filter never uses the chapter's word for a pledge class, because one class can span several graduation years.
- Copy emails is on Alumni and only for the exec board (`roles:manage` or `members:remove`), though every member already sees each address, because copying a whole list is a different act from looking someone up. It copies everyone the filters and search leave, however many are drawn, and says how many were left out (Paul picked copying before sending from Frapp, 2026-12-23, #8922).
- An Apple Hide My Email address is never copied or shown, because mail to it from an address Apple doesn't know bounces. Everyone reads "Hidden by Apple" in its place, and a row too narrow for an Email column shows a lock only to the exec board, who copy the list. The stand-in address of an account with no email counts as no email.
- A member can share several emails and set one as their preferred contact address (Paul, 2026-12-23, #8944). The preferred one is what the Directory lists, Copy emails copies, and Find, Ask's contact card and the roster report give; their card lists the others under it, and searching the Directory finds them by any of them. Until they pick one it is the email they sign in with, or the first they added where that one can't be written to. An added email is proved by a code and never signs anyone in. Graduating changes nothing here.
- There is no sort by join date. The only date we have is when the account joined Frapp, not when the person joined the chapter.
- On the phone the lists are in the word under the page's name, each with its count, and Filter is the last row of the same list (#9141); Sort is the Filter sheet's first row (#8315). While giving a role to several people, Filter still narrows the list it began on. A sort other than A to Z then shows as a chip whose X puts A to Z back, so the order never changes with nothing on screen saying why.
- Who has the phone app and allows notifications is shown only to members who can invite or manage roles. Everyone else sees only their own. Only the platform, on or off, and the last-opened date leave the server.

## Pledge class and order number

- The order of classes is the chapter's own and never alphabetical, because Greek letter names don't sort that way.
- A member's place in the class is stored. The number shown is worked out from it among actives and never stored, so everyone moves up when seniors graduate. Alumni have none.
- A member new to a class lands at their last-name spot and nobody else moves.
- Dragging is off while a filter or search is on, because a place is counted among neighbours the filter would hide.
- Undo is offered only for the newest move, because undoing an older one would undo every later one too.
- `members.order_number` decides nothing. It was neither deleted nor carried over (Paul, 2026-12-10), so don't read it.
- Changing a class, the order or a member's class needs `members:order`. An officer in a tier may set it for anyone, the President included, because these are chapter records. An officer outside the tiers may set only their own.
- Moving someone into or out of a class that a channel list names also needs `channels:manage`, because it changes who reads that channel. So does deleting the class.
- `PUT /v1/pledge-classes/assignments` stays, because phone builds in stores call it and Undo uses it to take a member out of a class.
- Nothing assumes how a chapter runs (Paul, 2026-11-10). A chapter with no classes sees no order controls.

## Groups

- A group carries no permissions. Frapp keeps one per pledge class, class year and major from the members' own details, and nobody edits who is in it.
- Groups an officer makes by hand were removed (Paul, 2026-11-30), because a role with no permissions does the same job. Their old routes answer 410 for phone builds in stores (#6294).
- A class year or a major never goes on a channel's list or a task's From, because members set their own and would let themselves in.
- Majors match by letters, ignoring case and spaces, and never by meaning.
- A major gives way to every other name in the chapter when someone types `@`, because members choose the name.
- Class years move up a standing on June 1 UTC, not at the semester rollover, because an officer runs the rollover by hand each term and it can't say which term ends the year.
- Members never see the word "Group".

## Profiles

- Another member is read in one place: a card over what you were reading on web, a page on the phone. Neither opens a fuller one (Paul, 2026-12-17). On web an officer who reads the ledger opens the member's points from the card at the side, so a semester of them has room.
- Members edit only their own profile. An officer may correct only another member's name and graduation year, with `roles:manage` and within the rank rules.
- That correction is refused for someone who is also in another chapter, because the account row is shared and one chapter must not rename someone in another. It is checked again under a lock at the write, because an invite can be redeemed in between.
- `display_name` is the name every screen shows. A database trigger fills in the first and last name when only `display_name` is written, so no writer has to.
- Once a member has confirmed their real name, only an officer changes it, in every chapter (Paul, 2026-12-17). A member of two or more chapters can still change their own, because no officer can correct it, and so can a `roles:manage` holder.
- A member's own rename is audited before it is saved, so one that can't be audited doesn't happen. An officer's correction is saved first and audited after.
- A nickname is the member's alone. No officer sets one and it is not audited. Records, rosters and officer lists keep the real name (Paul, 2026-12-17).
- A nickname can't copy another member's real name, because chat shows it with no real name under it. A real name always wins an `@`.
- Turning nicknames off for a chapter hides them and doesn't clear them.
- Anyone who can open the card sees the phone number and the pronouns. There is no visibility setting: a member who wants them private leaves them empty.
- Pronouns are never asked for, in setup or later (Paul, 2026-12-04).
- A birthday is hidden until the member shares it, and the year never reaches anyone else.
- A phone number typed without a `+` is read as a US number, because a chapter has no country.
- `PATCH /v1/users/me` refuses `avatar_url`, because free text let a member point their photo at any file. A photo is signed only when it sits in its owner's own folder.
- Confirming a photo leaves other recent uploads alone, because one may be another device's, about to be confirmed.
- Photos are shrunk on the device and not by Supabase's image service, because that bills per image.
- The phone re-encodes every JPEG, however small, to drop the location a phone photo carries. On web the API strips it.

## Custom Fields

- Who may read a field is applied in the query, never by filtering the answer, so a hidden value never leaves the server.
- `self` is the member alone, and the President doesn't override it. `chapter` is anyone with `members:view`. `exec` is `roles:manage` or `members:remove`. `president` is the `*` holder.
- Nobody sets another member's values, officers included. The routes take no member id, so they can't.
- Logs name the fields a member changed and never the values, because a Logs reader may not be allowed to read the field.
- The list of field definitions needs `chapter-config:view`. The directory doesn't call it, so members never learn that a field they can't read exists.
- A required field may stay empty until its first value, so saving one field never forces the others. After that it can't be cleared.
- Major and graduation year are on the account and not custom fields, so a custom field with either key is refused.

## Invite Flow

- The invite list shows an officer only invites into roles they could invite someone into themselves.
- Sending an invite again revokes the older ones to that address only after the new email went out, because the old one may be the only one that arrived.
- Revoking sets `revoked_at` and `used_at` together, so every check for a used invite also refuses a revoked one.
- <a id="extra-roles"></a>An invite or a chapter link can give other roles beside its own (Paul, 2026-12-19, #8315: "select multiple roles if desired"): up to 20, never Everyone, a base role, a role carrying `*` or its own role, each one the sender could invite into. The redeem checks each again against the sender and drops one that no longer passes rather than refusing the join.
- With no base role picked, the first other role is the invite's own and Everyone comes at the redeem, as a non-base default always did, so an old link for that role still matches.
- Lists name only the other roles the redeem would still give, so Send again never asks for one the create refuses.
- An officer never sees an invite whose other roles are above them, because copying a link hands out everything it gives.
- A chapter link is one per set of roles, not per role, so making a link never turns off one already posted that gives other roles. The API stores the other roles sorted, so the database's one-live-link index sees one set as one array.
- A member's own copy of the link is only ever of the default role's link with no other roles, because any member may pass it on.
