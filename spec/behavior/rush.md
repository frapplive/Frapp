# Rush / Recruitment / Intake

The recruitment module manages prospective members from first contact to joining. Its surfaces follow the shared ops integration pattern — see [`integrations.md`](integrations.md).

A larger upgrade (a pipeline, interest forms, eligibility and a council master list) is designed in [`ifc-recruitment.md`](ifc-recruitment.md) and is being built in slices under [#5833](https://github.com/frapplive/Frapp/issues/5833). Each rule moves here when it is built; this file owns what recruitment does today.

## Vocabulary

- The module name and all member-facing copy render through the chapter's **vocabulary helper**, never a hardcoded "rush." The substitutable term is configured per chapter (rush / recruitment / intake / induction) in the settings Chapter tab (`?tab=org`), and defaults to the archetype's. Before the chapter is read, and for a type Frapp doesn't know (a council), it is the neutral "Recruitment", never a fraternity's word (`NEUTRAL_VOCABULARY`, #8818). What a prospect reads never says the chapter's word at all: a bid's page says "the email the chapter has for you". The same vocabulary term names the slash command, the dashboard and the chat candidate card's eyebrow. Web and mobile resolve it with the one helper, `vocab()` and `memberViewVocabulary()` in `@repo/org-archetypes`.

## Candidates

- A candidate is a prospective member tracked through the recruitment process. Candidates are added via the `/<vocab> add @candidate` slash command (e.g. `/rush add`, `/recruitment add`, `/intake add`).
- The candidate card (a chat card on web and mobile) shows the candidate, who added them and, for a role holding `rush:view`, whether they are open, given a bid, joined or said no. Open prospect goes to their page, where a bid is marked. Its rules: [`chat/integrations.md` § Rich-message renderer registry](chat/integrations.md#rich-message-renderer-registry).
- `/<vocab> bid <candidate>` marks a bid given ([§ Bids](#bids)). It takes a candidate's id or name, and who marked it comes from the authenticated session, never a client-supplied id: see the actor-identity rule in [`chat/integrations.md`](chat/integrations.md#slash-command-dispatch).
- **A name that matches several prospects** is never picked silently: the lookup (`GET /v1/rush/candidates?name=`) answers 409 `rush.several_match`, `GET /v1/rush/candidates/matches?name=` lists each match's id, name, stage and the day it was added, and web's slash command asks which one before it runs (#5973, #5985, [`ifc-recruitment.md` § Name lookup](ifc-recruitment.md#name-lookup)); the new chat holds `/rush` until it runs there (#8499). Today names are still unique in a chapter, so this waits for candidates linked to PNMs.

## Permissions

Recruitment has its own permissions (#4070, 2026-11-10). Every REST route a member calls needs the `rush` module on, `members:view`, and the key for what it does. The slash commands and the card's buttons call those routes, so they carry the same gates, and web and mobile offer only what the role holds (#4084): web's slash palette lists only the `/<vocab>` subcommands the role holds (`can` from `@repo/validation`).

| Permission          | Lets a role                                                                                                                                                                | Gates today                                                                                                                                                                                                                                                                                                                                                  |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `rush:view`         | Look up a prospect and see their bid status; open the pipeline and see stages, tags, owners, contacts and follow-ups                                                       | `GET /v1/rush/candidates`, `GET /v1/rush/candidates/matches`, `GET /v1/rush/candidates/:id`; `/<vocab> bid` by name, which looks the prospect up first; `GET /v1/rush/pipeline`, `GET /v1/rush/stages`, `GET /v1/rush/settings`, `GET /v1/rush/candidates/:id/contacts`                                                                                      |
| `rush:add`          | Add a prospect and work them ("Add and work prospects"): move stages, log contacts, claim an unowned prospect or let go of their own, set and clear follow-ups             | `POST /v1/rush/candidates`, `/<vocab> add`, `PATCH /v1/rush/candidates/:id/stage`, `POST …/contacts`, `PUT …/owner` (claim or let go), `PUT`/`DELETE …/follow-up`; on the bounty board, `GET /v1/rush/bounties` and `POST …/bounties/:id/take` and `turn-in`, `POST …/bounties/claims/:id/give-back` ([§ Bounties](#bounties)) |
| `rush:vote`         | Rate a prospect from 1 to 5 stars ([§ Ratings](#ratings))                                                                                                                  | `PUT /v1/rush/candidates/:id/rating`                                                                                                                                                                                                                                                                                                                         |
| `rush:run_vote`     | Run a vote on bids, enter a result, and see how many said yes and no ([§ Voting on bids](#voting-on-bids))                                                                 | `POST /v1/rush/bid-votes`, `POST …/bid-votes/results`, `POST …/bid-votes/names/:nameId/open`, `close` and `skip`, `POST …/bid-votes/:id/close`, `extend` and `end`; without it a settled name's counts are left out, unless its rule shows who voted. Answering in a vote asks for no recruitment key                                                        |
| `rush:bid`          | Mark a bid given, said no or joined, and undo a mark ([§ Bids](#bids))                                                                                                     | `POST`/`DELETE /v1/rush/candidates/:id/bid`, `/<vocab> bid`; `POST …/bid/decline`; `POST`/`DELETE …/joined`                                                                                                                                                                                                                                                  |
| `rush:view_results` | See a prospect's average rating and how many rated them                                                                                                                    | No route: without it the pipeline, and a name in a vote, leave out `rating_average` and `rating_count` ([#4084](https://github.com/pdcarlson/Frapp/issues/4084))                                                                                                                                                                                             |
| `rush:notes`        | Write notes on a prospect and tag them                                                                                                                                     | `POST /v1/rush/candidates/:id/notes`, editing and deleting their own (`PATCH`/`DELETE …/notes/:noteId`), `PUT /v1/rush/candidates/:id/tags`                                                                                                                                                                                                                  |
| `rush:read_notes`   | Read notes on prospects ([§ Notes](#notes))                                                                                                                                | `GET /v1/rush/candidates/:id/notes`                                                                                                                                                                                                                                                                                                                          |
| `rush:manage`       | Edit the chapter's stages, tags and settings ([§ Settings](#settings)), assign any prospect's owner, delete anyone's note                                                  | `PUT /v1/rush/stages`, `POST`/`PATCH`/`DELETE /v1/rush/tags`, `PUT /v1/rush/settings`, `PUT …/owner` for anyone, `DELETE …/notes/:noteId` for a note that isn't theirs. Deleting prospects and exporting the list are not built yet (#5833)                                                                                                                  |
| `rush:bounties`     | Post, change and take down bounties, and confirm or send back what members turn in ([§ Bounties](#bounties)) | `POST`/`PATCH /v1/rush/bounties`, `POST …/bounties/:id/end`, `POST …/bounties/claims/:id/confirm` and `send-back`; also opens `GET /v1/rush/bounties` |

**Default: today's behaviour** (Paul, 2026-11-10, [#4068](https://github.com/pdcarlson/Frapp/issues/4068) decision 12). Before these keys, any member with `members:view` could look up, add, vote and record a bid. So the seeded Member role holds every key but `rush:manage` and the three that came later, `rush:read_notes` ([§ Notes](#notes)), `rush:run_vote` and `rush:bounties` (`RUSH_MEMBER_PERMISSIONS` in `@repo/validation`), and migration `20261111010000_rush_permissions_backfill.sql` gave the same six to every existing role and custom role that held `members:view` in a chapter with the module on. A chapter tightens it by taking a key off a role. `rush:manage`, `rush:run_vote` and `rush:bounties` are held only through `*`, so by the President, until a chapter grants them.

Two things follow from where the keys were given:

- In a new chapter only Member is seeded with them, so someone whose only role is New Member or Alumni can't use recruitment until an officer grants it. In chapters that existed before the migration, those roles kept what they could do.
- A chapter that had the module off at the migration got no backfill. Turning it on later leaves recruitment to the President until the keys are granted.

**A hidden count is left out, not zeroed** (#4084, 2026-11-23). A prospect's rating average and count, and a vote's yes, no and abstain counts, are optional in the contract, so a client can't read a hidden count as none. `vote_count`, the tally of the support vote that [§ Voting on bids](#voting-on-bids) replaced, is still declared and never sent. Mobile builds up to 0.13 read it as a required number, so their card discards the read and shows the prospect with no badge or buttons; the shipped-contract check waives the change on that evidence (`apps/mobile/store/api-breaking-ignore.txt`).

## Pipeline

The recruitment page (#5924, slice 1 of the IFC recruitment work, #5833): web's page in the dashboard sidebar and the phone's screen under More, both named with the chapter's vocabulary term. It needs the `rush` module on, `members:view` and `rush:view`. Web shows a **board** (a column per stage) and a **list** of the same prospects. The phone shows who to reach out to, then everyone under their stage. A prospect opens a panel on web and a screen on the phone: how far they have come, their follow-up, what members say, what has happened, and their details.

### Stages

Stage, fit rating and bid are three separate things, because a chapter acts on each differently: the stage is where the relationship is, the rating is what members think, and the bid is whether one was given and what came of it. ChapterBuilder mixes them in one D-to-A+ scale; Frapp doesn't ([`ifc-recruitment.md` § Stages](ifc-recruitment.md#stages) has the reasoning).

- **Each stage belongs to one of six fixed categories.** Every chapter starts with one stage per category, named after it:

  | Category    | Default stage | Means                                        |
  | ----------- | ------------- | -------------------------------------------- |
  | `new`       | New           | Just arrived from an add                     |
  | `contacted` | Contacted     | Someone has reached out                      |
  | `met`       | Met           | Has met members in person                    |
  | `engaged`   | Engaged       | Keeps showing up; being seriously considered |
  | `bid_ready` | Bid ready     | The chapter wants to bid                     |
  | `closed`    | Closed        | Out of the pipeline                          |

  The defaults are written the first time the chapter's stages are read. A default stage's key is its category's, so every prospect added before stages existed (`stage = 'new'`) is in New.

- **A holder of `rush:manage` renames, adds, reorders and hides stages within a category,** on the Recruitment page of Chapter settings. A stage never changes category and is never deleted, because prospects point at it; hiding takes it out of the lists and the stage pickers. **New** and **Closed** must each keep at least one visible stage. A hidden stage that still holds prospects stays in the lists, so nobody goes missing.
- **Anything automatic goes by category, never by name.** An automatic move lands in the first visible stage of its category, and is skipped when every stage there is hidden. Adding a prospect lands them in the first visible New stage, whatever the chapter calls it. The first logged contact moves a prospect still in a New stage to the first visible Contacted stage (#5934); a prospect already past New stays where they are. The move on attendance at an event comes with a later slice ([`ifc-recruitment.md` § Stages](ifc-recruitment.md#stages)).
- **Moving a prospect needs `rush:add`.** Any visible stage can be chosen, from their page, from a hold on their row on the phone, or from their card's menu on web's board, which also takes a drag.
- **A Closed stage needs a reason.** A member picks one of: Not interested, Not eligible, Chapter passed, No response. Leaving Closed clears it. Three more reasons (Accepted elsewhere, Withdrew, Deleted their information) are set only by the system, in later slices.
- **Whoever joined or was closed is off web's board,** so the board fits a laptop window. "N joined" and "N closed" in the page's header open them as a list, and Back is the board again. On the phone's list they are folded at the foot. Closing someone from a menu asks for the reason, and for which Closed stage when there is more than one.
- **A bid is not a stage, but it can place a prospect.** An open prospect given a bid is under **Bid given** whatever their stage, one who joined is under **Joined**, and each group shows only while someone is in it. Those cards don't drag. Closing a prospect given a bid moves them to Closed. No stage move changes the bid; which marks move the stage is in [§ Bids](#bids).

### Tags

- The chapter keeps its own tag list, such as "legacy", "athlete" or "met at tabling", on the Recruitment settings page. Names are unique in a chapter, whatever their case. Managing the list needs `rush:manage`; deleting a tag takes it off every prospect.
- Seeing a prospect's tags needs `rush:view`. Tagging a prospect needs `rush:notes`.
- Tags are private to the chapter.

### Ratings

- A member with `rush:vote` rates a prospect from 1 to 5 stars, and can change it. A rating is a member's own fit judgment, apart from any vote on a bid.
- Ratings are never shown by name. A reader with `rush:view_results` sees the average and how many rated; everyone sees only their own rating.
- Deleting an account deletes the member's ratings, as it deletes their answers in a vote.

### Notes

- **Reading notes needs `rush:read_notes`; writing them needs `rush:notes`.** #4070's backfill gave `rush:notes` to every role that held `members:view`, New Member and Alumni included, so reading needed a key of its own to keep notes to a committee (Paul, 2026-11-11).
  - **New chapters:** the top two starting tiers (Exec board, Officers and chairs) hold `rush:read_notes`, as officer defaults (#4068 decision 9).
  - **Existing chapters:** only the President holds it, until they turn it on in Settings › Chapter › Recruitment › Permissions › **Read recruitment notes**. After that, an officer who holds it and `roles:manage` can too, because nobody gives a permission they don't hold ([`rbac.md`](rbac.md)).
  - A member who can write but not read sees the box to write a note and who can read it, and not the notes.
- **Nobody reads notes about themselves.** On a prospect linked to the viewer's own account, the notes read is empty and writing, editing or deleting a note is refused, whatever keys they hold.
- **The author edits or deletes their own note; `rush:manage` deletes any.**
- **Notes never appear on the chat card or in a push.**
- Notes stay when their author deletes their account, as their chat messages do, under the name "Deleted User".

### Contacts, owner and follow-ups

Built in #5934 (slice 2 of #5833). The reasoning and the recruitment week they're checked against: [`ifc-recruitment.md` § Contact tracking and follow-ups](ifc-recruitment.md#contact-tracking-and-follow-ups).

- **Log a contact** (`rush:add`): the kind (text, call, in person, social DM, email, at an event), the day (today by default; any day back to 120 days, never a later one), and an optional note of up to 500 characters. Who logged it is recorded. Texted, Called and Met log one for today in one tap on their page. More has the other kinds, another day and the note.
  - The prospect's **last contact** is the newest logged day ("Contacted November 18"); the history says who logged it. A contact dated earlier than the last one doesn't move it back.
  - Logging any contact **clears the follow-up**.
  - A contact's note reads like a recruitment note: only with `rush:read_notes`, and never on a prospect linked to the reader. Everyone with `rush:view` sees that the contact happened. Nobody logs a contact with themself.
  - Contacts stay when the member who logged them deletes their account, under "Deleted User", as notes do.
  - The apps offer Log a contact only while the work is open: not on a closed prospect, and not once they joined (#6457, 2026-12-11). Notes still work on both. The API still takes a contact on them.
- **Owner**: one member is a prospect's main point of contact. A holder of `rush:add` claims an unowned prospect or lets go of their own; assigning someone else, or taking a prospect over, needs `rush:manage`. The owner must hold `rush:add`. Nobody owns themself as a prospect. Two claims at once leave one owner; the other is told someone claimed them first, a `rush:manage` holder too when the apps showed them nobody there (`only_if_unowned`, #5985). A new owner takes over a follow-up that was the old owner's; one set for someone else stays theirs. Deleting an account clears the prospects it owned.
- **Follow-up**: one per prospect, a day (today up to 180 days ahead), what to do (up to 120 characters, "invite to house dinner"), and who it's for: the owner by default while they hold `rush:add`, else whoever sets it. It needs `rush:add` to set or clear, and whoever it's for must hold `rush:add`. A closed prospect takes none, and closing one drops it. A member linked to the prospect neither sets nor clears one, nor reads what to do.
  - **The push:** that member gets a push and an inbox item on the morning it's due (9 AM to noon in their own time zone, as task reminders go out), once per follow-up day, while recruitment is on and they still hold `rush:add`. It opens the prospect.
- **The stale alert:** an open prospect with no logged contact for the chapter's **stale days** (default 7, from 1 to 60, set on the Recruitment settings page with `rush:manage`) **needs a follow-up**: counted from the last contact, or from the day they were added when nobody has logged one. The screens flag it. Its owner is told once, on their morning, per stretch without contact; a prospect with no owner is only flagged.
- **The pushes have no switch** in notification settings (category `rush`): each is a follow-up someone set for the member or a prospect they own, so muting it would drop the work rather than the noise. Neither push carries a note or the follow-up's own words: the title names the prospect, and the prospect's screen says what to do.
- **Where they show:** web's Summary counts the follow-ups due, and its list filters to them. The phone's list has a follow-up due today or earlier first, under **Reach out today**, then the stale prospects nobody has set a follow-up for under **Going quiet**, and both are under their stage below as well. On both apps a prospect's follow-up is a task on their page: its box clears it, with Undo, and a press changes it.

## Voting on bids

A chapter votes in Frapp on who gets a bid, by its own rules (Paul, 2026-12-22, [#7674](https://github.com/frapplive/Frapp/issues/7674)). This replaced the one-tap support vote and its tally.

- **Starting one** needs `rush:run_vote`. It takes every prospect in a visible Bid ready stage ([§ Stages](#stages)) who isn't closed, hasn't withdrawn, is neither given a bid nor joined, and isn't linked to a Frapp account, in the board's order. A chapter runs one vote at a time.
- **In the room,** one name is open at a time. The runner closes it, or skips it without a result, and opens the next. Skipping a name that has answers in, and voting again, delete those answers, so both ask first. A waiting or skipped name can be opened out of turn, and **Vote again** opens a closed one afresh and replaces its result. The runner ends the vote, or it ends itself 12 hours after it started, and a name not settled by then has no result.
- **Open until a time,** every name is open at once until then, from 5 minutes to 14 days ahead, or until the runner closes voting early. Each name with quorum gets its result. For the rest the runner keeps voting open another day, with the answers already in, or ends them without a result.
- **Enter a result** records Passed or Not passed for a vote held outside Frapp, with no counts and no voters, for the same prospects a vote would take. It can't be used while a vote runs.
- **A name's rules and voters are fixed when it opens.** Its voters are the members who then hold any of the roles that vote, each once. A setting or role changed later counts for names opened later. Someone who leaves the chapter can no longer vote, and still counts in the total.
- **Voting asks for no recruitment key,** only a place among a name's voters, so a role that can't open Recruitment can still be asked to vote. A voter answers Yes, No or, where the chapter allows it, Abstain, and can change it until the name closes.
- **The page shows one person at a time,** with what the reader's role sees of them on their own page: their rating, whose they are, their notes, and when they were met and last contacted. In a vote open until a time, an answer moves on to the next name the voter hasn't answered, and once they have answered every one the page lists everybody, where an answer can still be changed. Someone who runs votes but doesn't vote in this one starts on that list. A vote in the room, on the wide web page of whoever runs it, is taken to be on a wall: it shows no rating, no notes and none of their own answers, and the count only once they ask for it, until they leave the page.
- **The count** is the database's, in whole numbers.
  - **Quorum** is a share of the name's voters, rounded up: 50% of 47 is 24. An abstain counts toward it. In the room, voting can't close below it.
  - **Passing** is a share of the yes and no votes. 67% is counted as two thirds, so 2 of 3 passes; 50% means more than half, so a tie fails. A name with no yes votes never passes.
- **A name ends without a result** when, before it is settled, its prospect is closed, withdraws, is marked given a bid, joins or is linked to a Frapp account. Undoing that doesn't put them back in the same vote.
- **While a name is open nobody sees how it is going,** the runner included: only how many have voted, of how many, and their own answer. The same goes for one that closed short of quorum.
- **Once a name is settled:**

  | What | Who sees it |
  | ---- | ----------- |
  | Passed or Not passed | Everyone who can open the vote, and on the prospect's page everyone with `rush:view` |
  | How many said yes, no and abstained | `rush:run_vote`, and anyone who may see who voted |
  | Who gave each answer | As **Who can see who voted** ([§ Settings](#settings)) stood when the name opened: nobody; `rush:run_vote`; or everyone who sees the result |

  With Nobody, the answers are deleted as the name is settled and only the totals stay. Answers on a name that ended without a result are always deleted.
- **Only its voters and `rush:run_vote` can open a vote;** to anyone else it isn't there. A prospect who is a member never sees their own name in one, nor its result.
- **A member's answer goes nowhere else:** no address, log, error, event, notice, chat message, council screen or live signal carries it, and the three buttons are recorded under one name.
- **A result only informs.** It marks no bid, moves no stage, and is posted and sent nowhere ([§ Bids](#bids)). The prospect's history says "The chapter voted to give Oscar a bid", or "voted not to"; where the reader may see who voted, the line opens that, with the way to the vote for whoever may open it. Until someone is next in touch with them, their card on web's board says how the vote went and so does their row on the phone's list. A due follow-up comes first on the board.
- **Notices.** Every voter but the starter is told when a vote starts. When a vote closes at its time, whoever started it is told, and how many names were short of quorum. Neither notice names a prospect or says how a vote went.
- **Getting to it.** A runner starts a vote from Bid ready. While it runs, a card at the top of Recruitment opens it, for whoever answers in it or runs votes. A voter also opens it from the notice, or from Needs you until they have answered every open name ([`activity.md` § Needs you](activity.md#needs-you)).
- **On a wide web page a runner sees no answer buttons of their own in the room,** because that page may be on a projector. They answer on their phone or in a narrower window.
- **Shipped phones.** The Vote button that phones up to 0.20 still draw answers 410 with words to update the app, and `viewer_has_voted` is always false for them. `rush_candidate_votes` keeps its old rows, and no vote is added to it.

## Bids

**Frapp stays out of the bidding process** (Paul, 2026-12-22, [#8823](https://github.com/frapplive/Frapp/issues/8823)). A chapter decides by its own rules, gives the bid in person or through its council's system, marks it here, and invites the person as it invites anyone. Frapp sends no bid, and a prospect answers none in it. A mark is a record: it emails, posts and pushes nothing. How the chapter voted ([§ Voting on bids](#voting-on-bids)) never sets one.

- **Four states** (`bid_state`): `none`, `extended` (**Bid given**), `accepted` (**Joined**) and `declined` (**Said no**). The database still allows the older `expired` and `rescinded`, which nothing writes.
- **The marks** need `rush:bid`. Each is one tap with no question first, because each can be undone, and keeps who made it and when.

  | Mark | From | What else it does |
  | ---- | ---- | ----------------- |
  | **Bid given** | No bid, Said no | A closed prospect goes back to the first visible Bid ready stage, or the first visible open one when there is none |
  | **Bid not given** | Bid given | Nothing |
  | **Said no** | Bid given | Closes the prospect as Not interested and clears the follow-up, as closing by hand does |
  | **Not said no** | Said no | Goes back to Bid given as it was marked, and to the stage a bid given puts them in. Offered as Undo on the message that says the prospect was closed, which puts the follow-up back too |
  | **Joined** | Any | The stage stays. Someone can join with no bid marked |
  | **Not joined** | Joined | Goes back to Bid given when a bid had been marked, else to no bid |

  A mark already made answers the same again and writes nothing. Any other state answers 409 in words ("They already joined."), and when two people make different marks at once, one is told someone else just did.
- **While a mark places someone,** their page reads Bid given or Joined as the stage, with no stage to pick.
- **Nobody marks their own prospect record.**
- **Invite to Frapp** (`members:invite` and `rush:bid`) on a prospect given a bid or joined opens the chapter's normal invite with their sign-up address and the new member role ([§ Settings](#settings)) filled in. It isn't offered for someone closed, already in the chapter, or who withdrew. An invite sent from a prospect goes to one address, or is a link made for them alone, never the chapter's own link. Once one is out their history says who sent it, and until it is used or runs out the action reads **Invite again** and waits behind the dots.
- **Someone who withdrew** (`rush_candidates.withdrew_at`: they withdrew or had their information deleted) is sent no invite from their prospect, even after a member reopened them, until they sign up again.
- **Joining marks itself.** When an invite sent from a prospect is redeemed, that prospect is marked joined and linked to the account. Only that invite does it: nothing matches by email or name, and sending the same address a new invite from the Members screens drops the link. A mark that fails never fails the join. One already marked joined by hand keeps who marked them. Merging two prospects keeps the invites sent from either.
- **Joined closes the work.** Someone who joined is out of the open count and is not counted as closed, never goes stale, has no follow-up due and offers no Log a contact ([§ Contacts, owner and follow-ups](#contacts-owner-and-follow-ups)); the morning pushes skip them.
- **An old bid or confirm link** (`/bid`, `/recruitment/confirm`) opens one web page that says to ask the chapter. It reads no token and calls nothing.
- **Shipped phones.** `bid_status` keeps its two values for them: `extended` for a bid given or joined, `none` otherwise. The buttons that phones on 0.15 to 0.20 still draw for recording, confirming and rescinding answer 410 with words to update the app.

## Bounties

The bounty board (#9507, slice 1): recruitment work the chapter posts for **rush points**, which members earn by doing it. Web's Recruitment page and the phone's screen show it as a **Bounties** view, drawn as a tavern's wooden board with each bounty pinned to it as a notice (Winston's pick; [`rulebook.md`](../../.claude/skills/ui-development/rulebook.md) § Words and look says why this one place is dressed as paper). It is there for a role holding `rush:add` or `rush:bounties`, and needs the `rush` module on, `members:view` and `rush:view`, which the API checks on every bounty route.

- **Posting** needs `rush:bounties`. A bounty has what to do (up to 80 characters), what counts (up to 500), its points (1 to 10,000), how many times one member can be paid for it (or no limit), how many members can have it at once counting those paid (places, or no limit), whether the proof names a prospect, and a last day. All of it can be changed. **A claim keeps the points it was turned in at**, so new points count for claims turned in afterwards, and nobody, a key holder with a claim waiting included, changes what a waiting claim pays. Fewer places than are taken stops new takes only. **Taking it down**, which asks first, stops anyone starting it; what was already turned in can still be checked. Proof is words and, where asked, a prospect; a photo comes later (#9522).
- **Earning** needs `rush:add`. A bounty with places is **taken** first, which holds a place; one without is **turned in** straight away. Turning in asks what the member did (up to 500 characters) and, when the bounty asks, which prospect it was for, never a prospect linked to the member. A member has at most one claim in play on a bounty, can **give it back** until it is paid, waiting for a check included, and can't pass the bounty's places or their own limit: the database counts both under a lock on the bounty. A claim already in play can be turned in, or in again, after the bounty's last day or once it is taken down; only starting one needs it open, and its notice stays on the member's board until it is settled.
- **Checking** needs `rush:bounties`. A key holder **confirms** a turned-in claim, which pays its points in the same transaction, or **sends it back** with a reason (up to 300 characters), which the member sees on the notice and in their list, and turns in again with the words or the prospect changed. **Nobody checks their own claim**, whatever keys they hold. The member gets a push for either decision that opens the board (`view: bounties`); it names the bounty and never the proof or the reason. A key holder also sees bounties past their last day, to change them.
- **The board's groups:** the notices are what is **Open**, and the member's own claims sit beside them as **Working on** (sent back ones too), **Waiting for a check** and **Paid**. A notice's buttons stand on the wood under it, with Edit and Take it down behind its menu for a key holder.
- **Rush points** are their own ledger, apart from `point_transactions`: house points, standings and Predictions never move. Each payment is one row that is never changed. The board's standings rank by points earned this season, ties sharing a place, and show the top ten and the viewer.
- **Seasons:** the chapter's first bounty opens its season. Closing a season, prizes and spending rush points come with slice 2 (#9507).
- **Who sees what:** a claim's proof is read by its member and by key holders only.

## Funnel

Built in #5973 (slice 3 of #5833) as web's **Summary**, beside Board and List.

- **It counts the board's own cards.** It is worked out from the same pipeline read the board draws (`rushDashboard` in `@repo/hooks`), so no number can disagree with the board, and it counts the whole pipeline whatever a view or search narrows.
- **The numbers:** open prospects (everyone neither closed nor joined, so a bid given counts); the viewer's own open prospects, for a role that can own them (`rush:add`); how many need a follow-up ([§ Contacts, owner and follow-ups](#contacts-owner-and-follow-ups)); follow-ups due today or earlier, whoever they are for; bids given, which counts everyone given one, whatever came after; and joined.
- **By stage:** a count per stage, in the chapter's order, and Bid given while someone is in it. Joined and Closed are not rows. Its rows come from the chapter's stages ([§ Stages](#stages)), not a hardcoded stage array, so a chapter's customized stages drive them with no code change.
- **Results**, only with `rush:view_results`: the five open prospects with the highest average rating. A reader without it gets none, because the pipeline read leaves the ratings out for them ([§ Permissions](#permissions)).
- **Still to come** with the slices that record them: eligibility counts, sources and the next council date ([`ifc-recruitment.md` § Dashboard](ifc-recruitment.md#dashboard)).

## Settings

The Recruitment module page in Chapter settings holds the stages and tags ([§ Stages](#stages), [§ Tags](#tags)), the stale days ([§ Contacts, owner and follow-ups](#contacts-owner-and-follow-ups)), the notes opt-in ([§ Notes](#notes)), and:

- **Voting on bids** (#7674, [§ Voting on bids](#voting-on-bids)):
  - **Who votes:** 1 to 25 roles, the Actives until a chapter picks. Deleting a picked role takes it off; deleting the last one puts Actives back.
  - **Quorum:** 1 to 100%, 50 by default.
  - **Yes votes to pass:** 50 to 100%, 67 by default.
  - **Members can abstain:** on by default.
  - **Who can see who voted:** Nobody (the default), Whoever runs the vote, or Every member.
- **The new member role:** the role picked when someone is invited from their prospect ([§ Bids](#bids)). It defaults to the first role in the tier named New members, by the roles' order there, not the chapter's default invite role, which in some chapters is a full member's. When that tier holds no role or has been renamed away, the page asks for a pick. A role that holds everything (`*`) can't be picked, nor one the person picking couldn't invite someone into themself (the invite rank rules). Deleting the picked role puts the default back.
- **The recruitment contacts role:** its holders are told about each interest-form submission along with the holders of `rush:manage`. The page names any holder who lacks `rush:view`; they are skipped. None is picked until an officer picks one, and the President's role can't be (they are told anyway). _Changed in #6293 by shawnatomklein-eng, 2026-11-30:_ a Group until Paul removed Groups (#6290); a Group pick was not carried over.
- **The card channel:** where the day's sign-ups card ([`ifc-recruitment.md` § What a submission does](ifc-recruitment.md#what-a-submission-does)) goes; with none picked, no card is posted. A channel is taken only when everyone who can read it holds `rush:view`; the save is refused otherwise, naming how many can't. A channel the person picking can't read answers as not found. The check runs again at every post.

The interest form (#5977) reads the contacts role: its holders who hold `rush:view` are told about each submission ([`ifc-recruitment.md` § What a submission does](ifc-recruitment.md#what-a-submission-does)). The card channel takes the day's sign-ups card (#5985).

Reading these needs `rush:view` (`GET /v1/rush/settings`); changing them needs `rush:manage` (`PUT /v1/rush/settings`, which writes only the fields it is sent).
