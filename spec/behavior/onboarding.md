# Onboarding and invite rules

What someone changing founding, invites, joining or signed-in devices has to know and can't get from the code or the tests: who an invite admits and on whose authority, choices that look wrong but were made on purpose, and accepted gaps. The code and its tests are the record of the rest. The old text is in Git history at `c731e38`.

## Sign-in
- The first screen has no title and no slogan: Frapp's name and mark, a chapter using Frapp, and the ways in. It replaced the house and "Your chapter, on this phone." (Paul, 2026-12-19: "No branding. Nothing special", then "We could show frapp in use", #8311). The house stays on invites, founding and Welcome back.
- The chapter in the picture is made up, from the TV show Greek, never a real chapter or member. It is a picture: nothing in it can be pressed, and a screen reader hears one line for all of it.
- The picture gives way whole. On a short screen the newest post isn't drawn, and nothing is ever cut through or shrunk to fit.
- The address and the code are each a step that asks one thing, with its way back in the bar. On web the step has its own address (`/sign-in?step=email`), and the browser's Back from it is the first screen.
- Continue with email is the same words on sign-in and on an invite.
- Today's password accounts sign in from "Have a password?" under the address, not from the first screen. The App Review notes walk a reviewer through that route by its words ([`apps/mobile/store/README.md` § Review notes](../../apps/mobile/store/README.md#review-notes-app-store-connect--app-review-information)), and so do the emulator flows in `apps/mobile/.maestro/`: moving or renaming it changes all of them in the same change, and the paste in App Store Connect is Paul's to update before the next build is submitted.

## Find your chapter
- A signed-in account with no chapter lands on one search (`/join` with no invite), with what is already waiting above the other ways in: its invites, then the chapters at its school. It replaced a page of four buttons and the founder's own search step (Paul, 2026-12-19, #8311).
- A chapter already on Frapp never leads to founding, only to pasting an invite.
- The last row always adds what was typed, while the search loads and after it fails too, so adding a chapter never depends on the directory answering. It replaced "Not listed", which Paul said "makes no sense" (2026-12-19).
- The examples in empty fields are made up, from the TV show Greek (Kappa Tau Gamma, Cyprus-Rhodes University), never a real chapter or school (Paul, 2026-12-19).
- Start a council leaves the phone for the browser, so its row says "In your browser". On web it is a page of the same site, so it doesn't.
- Sign out and Delete account are in the bar's menu and not buttons on the page. They are here at all because an account with no chapter can't reach Settings ([`data-retention.md` § Where it is offered](data-retention.md#where-it-is-offered)).
- The chapter picked to start is kept in memory only, and every sign-out lets it go, because `/found` opens on it and the next account on the device would found it under its own name.
- On web the search and Add your chapter are in the address (`?q=`, `?add=1`), so Back from the founder's path lands where it left. The search leaves the address when the account signs out, for the same reason.
- A member here for a second chapter gets no search, because founding is for an account with no chapter.
- What the page shows and when is decided once, in `@repo/hooks/find-chapter`, and both apps draw it.

## While the chapter is made
- Between Open <chapter> and the open house the founder watches the chapter being set up: its mark, name and school, then one row for each thing it now has (Paul, 2026-12-19: "We could show frapp in use or a chapter being set up as something waits", #8311). It replaced a spinner on the colour step's button.
- Every row is read from the chapter, never scripted: the founder as President once the chapter exists and is the session's, its channels once they are read, the founder's invite link once it is made. A row that is still being made shows a turning ring for as long as that takes.
- The rows arrive one at a time and the finished list is held a moment, so the screen lasts about two seconds after the chapter is made even when every answer comes at once. That wait is on purpose: without it the screen flashes by unread. The pace is one constant (`FOUNDING_SETUP_PACE`); shorten it there, never by skipping rows.
- The screen never waits more than eight seconds on a read once the chapter exists, because it has no way back and nothing to press. The house, the channels and Bring them in all work without the read it gave up on.
- The invite link is asked for here, as soon as the chapter exists, and handed to Bring them in. Asking for it a second time from the sheet could make a second link while the first was still being made.
- The mark keeps the colour picked on the step before, not the active chapter's, because the chapter becomes the active one partway through the screen.
- A chapter that couldn't be made goes back to the colour step with its colour and logo kept.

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
- While chapter billing is off for the beta, a new chapter starts `active` (Paul, 2026-11-15). Setting the switch back doesn't change chapters made before it. They can't be found by status alone, because demo chapters look the same: use `created_at`.
- With billing on, a new chapter can't make paid writes until it has paid, and founding leads to checkout for that reason. Paul chose that over making more of the app free (2026-09-18), so don't add `@FreeTier()` to paid controllers.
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
- The Terms check comes after the dead-link and locked-chapter checks, so those say what is really wrong.
- Using an invite binds the signed-in account and never compares its email with the invited address, because Apple's Hide My Email gives a different one.
- Invites offered without a link go only to an address Supabase Auth has verified for the account, never one the client sends. The match is decided in the API and not by SQL `like`, because PostgREST reads `*` as a wildcard.
- The invite card is readable with no account, because whoever holds a live link could join and see the same. A dead link still names the chapter and the sender for 30 days, without the member count or the role.
- A sign-in joins by itself only when `then=join` in the address agrees with a mark this browser stored when the button was tapped. Without that, a crafted link could join a signed-in member to a chapter they never chose.
- On a phone, an invite link leads only to the app (Paul, 2026-11-21), because a new member once went through both and signed in twice.
- An invite is never carried through an app install by a third-party link service, because those send device data to someone else (Paul, 2026-11-19).
- When someone joining looks like a member already there, the app asks before adding a second account. The answer names the member and never an address. Joining anyway is always possible, because two people can share a name.
- The chapter hears that someone joined only after they finish the first screens, so the notice has their real name. Finishing is one-way, because going back would announce them twice.
- "Ask for a new link" tells the caller it was sent even when the sender has left the chapter and hears nothing. This is on purpose.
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
- Signing a device out deletes its session on the server. If the check that a session is alive fails, the read is let through, because refusing would lock out every member at once.
- A signed-out device left open can still receive chat straight from Supabase until its token expires, up to an hour. This is a known gap (#8081).
