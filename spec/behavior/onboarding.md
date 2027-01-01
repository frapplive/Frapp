# Onboarding and invite rules

What someone changing founding, invites, joining or signed-in devices has to know and can't get from the code or the tests: who an invite admits and on whose authority, choices that look wrong but were made on purpose, and accepted gaps. The code and its tests are the record of the rest. The old text is in Git history at `c731e38`.

## The house
- Every page before the app is one drawing: a chapter house at night in cut paper, and the room behind its door. It replaced a chat, a house front and a list of steps (Paul, 2026-12-23, #8984): "Cut paper is cool", and "the main view of the house should be the primary login screen".
- Signing in is what opens the door. There is no "Go in" step (Paul, 2026-12-23).
- What someone types goes up on the wall as they type it, and each thing in the room stands for something that is there: a chapter's channels, its invite link, its people. Nothing is drawn as done before it is.
- "Later" and every other way on that isn't the main one is quiet words under the main button, never a second full button (Paul, 2026-12-23).
- The words never assume who is reading: not that they are new, nor that they are in a fraternity (Paul, 2026-12-22).
- The house moves during a real wait and never adds one. Words and fields never wait more than four seconds on it, and a press gets you there at once. With Reduce Motion, or where it can't be drawn, everything works the same over a still picture.
- The words, fields and buttons are the app's own, over the drawing and never in it. So a phone's keyboard is the usual one, and it stays up from an email to its code and from one name to the next. The field stands on the keyboard and doesn't move while someone types, answers coming in included (Paul, 2026-12-23: "make sure keyboard behavior is good").
- The words are in one place, `START_WORDS` in `@repo/validation`, for web and the phone. They are the words of the drawing Paul approved.

## Sign-in
- One screen is everyone's: Frapp's name, the house from across the street, the ways in and the Terms line. It has no title.
- The code goes to the address in full, not masked, so someone who mistyped it can see why no code came.
- Password accounts sign in from "Have a password?" under the address, not from the first screen. The App Review notes walk a reviewer through that route by its words ([`apps/mobile/store/README.md` § Review notes](../../apps/mobile/store/README.md#review-notes-app-store-connect--app-review-information)), and so do the emulator flows in `apps/mobile/.maestro/`: moving or renaming it changes all of them in the same change, and the paste in App Store Connect is Paul's to update before the next build is submitted.
- Nobody joins with a password, so one that came with a sign-up is cleared when the address is first confirmed (`first_confirmation_clears_password`). An account made by the admin API, such as the store reviewers', keeps its password.
- On Android, Apple is behind "Other ways to sign in", for an account made on an iPhone.

## Find your chapter
- A signed-in account with no chapter lands in a bare room with one search (`/join` with no invite), and any invite already waiting for it above. It replaced a page of four buttons and the founder's own search step (Paul, 2026-12-19, #8311).
- A chapter already on Frapp never leads to founding, only to pasting an invite. A chapter at the person's own school that the directory has no row for is found by the same search, so nobody starts one that is already here (#7767).
- A council's invite waits there too, for whoever has the address it went to, already in a space or not, and opens setting up the chapter it names ([the council's side](../architecture/school-layer.md#inviting-a-chapter-that-isnt-on-frapp)).
- "Add" is always there once something is typed, while the search loads and after it fails too, so adding a chapter never depends on the directory answering. It replaced "Not listed", which Paul said "makes no sense" (2026-12-19).
- The search lists three at most, because the next letter finds the rest and a longer list would cover the room.
- A chapter added by hand is typed one thing at a time, each going up on the wall. Its school is offered from Frapp's own list, so a council there can find it, and what was typed is kept when it isn't on that list.
- The examples in empty fields are made up, from the TV show Greek (Kappa Tau Gamma, Cyprus-Rhodes University), never a real chapter or school (Paul, 2026-12-19).
- Start a council is on Find a chapter and behind a chapter's name, on web and the phone ([§ Starting a council](#starting-a-council)).
- Sign out and Delete account are in the corner menu, here, on Your chapters and on `/welcome`, because an account that isn't in the app yet can't reach Settings ([`data-retention.md` § Where it is offered](data-retention.md#where-it-is-offered)).
- The chapter picked to start and the search are kept only while the page is, and every sign-out lets them go, because the next account on the device would found that chapter under its own name.
- `?chapter=` starts the search with that name, through the sign-in too. The website's "Start your chapter" uses it.
- A member here for a second chapter gets no search, because founding is for an account with no chapter.

## While the chapter is made
- The room the chapter was put together in gains a thing for each thing the chapter now has, and a row says each: the founder as President, its channels, its invite link (Paul, 2026-12-19: "We could show frapp in use or a chapter being set up as something waits", #8311).
- Every row is read from the chapter, never scripted. One still being made turns for as long as that takes.
- The rows arrive one at a time and the finished room is held a moment, so the screen lasts a little over a second even when every answer comes at once. Without that it flashes by unread. The pace is `setUpBeat` in `@repo/theme/tokens`; shorten it there, never by skipping rows.
- It never waits more than eight seconds on a read once the chapter exists, because it has no way back and nothing to press.
- The founder's name is saved first, so its founder is a person in the chapter from the moment it exists. Whoever sets a chapter up starts as President.
- The logo is sent after the chapter is made, because there is nowhere to keep it before. One that didn't upload is said there, and is added from Settings.
- A chapter that couldn't be made goes back to the name step with everything kept, and one press tries again.
- A chapter whose council had already invited it is asked one question before that, whether to join. Nobody else is asked about councils (Paul, 2026-12-23: "Council invites, an officer says yes").
- Then the founder can send the invite link, or leave it for later, and lands in #general, or on Chat home on the phone.

## Starting a council
- It is the less common way in, so it splits off as a quiet line and shares nothing with founding but the house (Paul, 2026-12-23: "we should fold council sign up into the new onboarding design"). It has a room of its own.
- The school email comes first, because everything after it depends on the school. Only someone starting a council confirms one; nobody starting or joining a chapter is asked (Paul, 2026-12-23).
- The address finds the school, so nobody picks one from a list. Only an address several campuses share asks which, and an address no school is known by asks for the school after it.
- Someone who signed in with their school's address, or is verified there already, is asked for nothing again.
- The councils the school already has are shown before the types, so nobody starts a second IFC. Theirs opens, and someone else's is asked to join.
- It is named for its type. Only a council of no listed type is given a name.
- It ends waiting on the Frapp team, and still opens: setting it up doesn't wait for the approval (Paul, 2026-12-22: "In the meantime they can continue to set up their council"). The approval email goes to the school address, because that is the one we checked.
- It asks for no website or Instagram. When the team needs one to check a council by, it asks, and the council's own page takes the answer.
- What was put in is kept for someone who goes back and comes in again, and is let go at sign-out.
- What a council's start does on the server, asking to join one, and who approves it: [`school-layer.md` § 5.3](../architecture/school-layer.md#53-creating-a-council-picking-a-role-renaming-titles).

## First-Officer Onboarding Wizard
- "This account has no chapter" is the only safe reason to offer founding by itself. No client can tell a chapter that was never set up from one that kept the defaults.
- The founder is always the signed-in account, never an id from the request.
- The chapter type's defaults are copied deep, because a shared reference would let one chapter's edits change the next chapter's defaults.
- The welcome message never shows Greek letters, whatever the chapter's setting, because some organizations don't allow theirs to be shown.
- A failed welcome message or a failed seeding of member fields doesn't undo the chapter.
- A founder can always try again (#8873). A setup that fails partway is deleted whole and gives its web address back, because a half-made chapter would refuse its own founder's next try.
- The founder is added to the chapter last, after its member fields and its school. Someone being in it is what says it is whole.
- For a day, a second try at a chapter the first try did make, when the answer never arrived, gets that same chapter. While the founder is the only one in it, it takes what they chose last. One described by hand is known by its founder, name, school and designation.
- A chapter nobody ever got into is a stopped setup. After 2 minutes the next person to start that chapter clears it. A member, the record that its founder got in, or a message each says somebody used it, and a used chapter is never cleared: its only member may have deleted their account since.
- Find your chapter goes by the same rules, so a row it doesn't mark as on Frapp is one that can be started: a stopped setup isn't marked, and nor is the searcher's own chapter while a second try would still open it.
- A school is shown by its name and short name, never by a logo or initials we made up.
- A new chapter starts with everything working and nothing to pay, and founding ends on chat ([`billing.md` § What a chapter pays](billing.md#what-a-chapter-pays)).
- The phone app never names a price or plan and never links to checkout, because that is what we told Apple in review.

## Invite Token Rules
- An invite lasts 7 days (Paul, 2026-11-19), because a link sent on a Friday night was dead by Sunday at 24 hours.
- An invite works once. The chapter link is the exception: anyone with it can join until it expires, with no approval. A chapter has one per set of roles, and the officer picks them (Paul, 2026-11-19; other roles beside the link's own since #8315, [`members.md` § Several roles on one invite](members.md#extra-roles)), so making a link never turns off one for other roles that may already be posted.
- Only `members:invite` can make an invite. An invite never makes anyone President and only gives a role ranked below its sender.
- That rank rule is checked again when the invite is used, against the sender's roles at that moment. A sender who was demoted, left or lost the permission can't let anyone in.
- Any member may pass on their own copy of the chapter link. A copy is the same link under another token: it gives the link's role (only the default role's link with no other roles is ever copied, #8315), is checked against the officer who made the link and never against the member who shared it, and dies with the link.
- When a member leaves, their copies keep working and lose their name.
- Joining gives the invite's role and Everyone, and nothing else (Paul, 2026-11-21). No base role is added, so a new member sees only the open channels until an officer gives them one.
- A deleted role falls back to Everyone. The invite never fails for it.
- Making an invite is gated in the guard, and using one is gated in the service. A guard on the redeem route would check the caller's own chapter and refuse someone who has none, when the chapter that matters is the invite's.
- A refused join never uses the invite up, so the same link works once the reason is gone.
- The Terms check comes after the dead-link check, so that one says what is really wrong.
- Using an invite binds the signed-in account and never compares its email with the invited address, because Apple's Hide My Email gives a different one.
- Invites offered without a link go only to an address Supabase Auth has verified for the account, never one the client sends. The match is decided in the API and not by SQL `like`, because PostgREST reads `*` as a wildcard.
- The invite card is readable with no account, because whoever holds a live link could join and see the same. A dead link still names the chapter and the sender for 30 days, without the member count or the role.
- Signing in never joins by itself, so no crafted link can join a signed-in member to a chapter they never chose. It is always a press on Join, on the step that asks for a name, and the name is saved first because it is what the chapter reads. Someone whose name is already theirs only presses Join.
- Someone who was signed in before they opened an invite is asked at its door whether it is the right account, by its address, because Join puts that one in the chapter. Signing out from there keeps the invite.
- An invite is that chapter's own house: its letters, its color, and a room its people already live in. The room shows only what the invite card may (faces, a count, who sent it).
- On a phone, an invite link leads only to the app (Paul, 2026-11-21), because a new member once went through both and signed in twice.
- An invite gets through an app install on the clipboard (Paul, 2026-11-19: "Copy on install, Paste fallback"; built again for the house in #8844). The way to the store copies it, and the phone has Paste wherever it asks for an invite link. On Android that is Open in Frapp too, which goes to the store when the app isn't there.
- The clipboard is read only by a press on Paste, and only a join link of Frapp's own is taken from it. A clipboard can hold a password, and what is taken is sent to the server.
- An invite is never carried through an app install by a third-party link service, because those send device data to someone else (Paul, 2026-11-19).
- When someone joining looks like a member already there, the app asks before adding a second account. The answer names the member and never an address. Joining anyway is always possible, because two people can share a name.
- The chapter hears that someone joined only after they finish the last step, so the notice has their real name. Finishing is one-way, because going back would announce them twice. If it can't be saved they stay there with a way to try again, because the app would only send them back.
- "Ask for a new link", which phones on a version from before the house still show, tells the caller it was sent even when the sender has left the chapter and hears nothing. This is on purpose. The house doesn't offer it.
- Join links are `https` only, because the token is the credential.

## Chapter Directory Search
- One directory row belongs to one Frapp chapter. Founding from a row someone else's chapter has taken is a 409, backed by a unique constraint, so nobody founds a second copy. A chapter described by hand is never refused for this.
- The search says only that a row is on Frapp, never which chapter, its name there or its size. A row whose chapter has nobody in it isn't on Frapp.
- Directory rows hold public facts about chapters and no personal data.
- A founder's request to add a missing chapter is readable only by the API.

## After joining
- There is no tour of the app. Don't bring one back (Paul, 2026-11-19).
- Sign-in has no paste field (Paul, 2026-12-18). A member with a copied invite pastes it after signing in.
- `/join` doesn't send members away, because an invite may be for a second chapter and a member with no role is sent there from the no-access page, which would loop.

### The second ask for notifications
- Phone only. While push is off, a card on Chat asks 3 days after a no and once more 30 days after it is closed, then never (#8306, Paul 2026-12-21). A third ask would be nagging.
- `Don't Allow` in the phone's own dialog counts as a no and not as final, because an iPhone shows that dialog once ever. The card's button then opens Settings.
- The answers belong to the phone and not the member, as the permission does.
- Whoever closed the old card, when it asked only once, isn't asked again.

## Back on a new device
- A member who signs in goes straight into their chapter. What Welcome back asked on the way is a card over the message box: another phone that is still signed in, and on the phone, notifications that are off (Paul, 2026-12-23). It isn't in a direct conversation, and steps away while they type.
- The card is decided on the device from its own list of accounts, and nothing about it is posted in the chapter.
- It is there for two days from signing in, or until it is closed. A session older than that, or of unknown age, is added to the list without it, so a device that already held the account never shows it. Two days ends before the second ask for notifications can come, so there are never two of them.
- If the device list can't be read, there is no card, and the next channel opened asks again.
- Whoever made the account today isn't back, so they are never told their notifications are off here: they were just asked.
- An account in several chapters with none open picks one from the list, and its first press opens it. A chapter that has since removed them leaves the list and says so.
- When the Terms change they are agreed to by the button over the line that says so, with no box to tick, as on the ways in. Signing out and deleting the account are both there, because an account that won't agree can't reach Settings.

### Signed-in devices
- A device row shows no location, and no IP address is stored, unless Paul says yes.
- The phone sends its model and never the name its owner gave it, because that often holds the owner's name.
- Every device route touches only the caller's own sessions.
- Sign out ends only the device it is pressed on. The member's other devices and their connected AI app stay signed in (Paul, 2026-12-29, #9419).
- A connected AI app is not a device: it isn't listed here, and signing out the others leaves it connected. Linked apps is where it is ended.
- Signing a device out deletes its session on the server. If the check that a session is alive fails, the read is let through, because refusing would lock out every member at once.
- A signed-out device left open can still receive chat straight from Supabase until its token expires, up to an hour. This is a known gap (#8081).
