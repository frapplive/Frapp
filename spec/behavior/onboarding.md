# Onboarding and invite rules

What someone changing founding, invites, joining or signed-in devices has to know and can't get from the code or the tests: who an invite admits and on whose authority, choices that look wrong but were made on purpose, and accepted gaps. The code and its tests are the record of the rest. The old text is in Git history at `c731e38`.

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
- Welcome back is decided on the device from its own list of accounts, and nothing about it is posted in the chapter.
- A session older than a day, or of unknown age, is added to that list without the screen, so a device that already held the account never shows it.
- If the device list can't be read, the member goes straight in.

### Signed-in devices
- A device row shows no location, and no IP address is stored, unless Paul says yes.
- The phone sends its model and never the name its owner gave it, because that often holds the owner's name.
- Every device route touches only the caller's own sessions.
- Signing a device out deletes its session on the server. If the check that a session is alive fails, the read is let through, because refusing would lock out every member at once.
- A signed-out device left open can still receive chat straight from Supabase until its token expires, up to an hour. This is a known gap (#8081).
