# Suggestions board rules

What someone changing the suggestions board ([#8869](https://github.com/frapplive/Frapp/issues/8869)) has to know and can't get from the code or its tests, which are the record of everything else.

One board, shared by every chapter: members suggest things for Frapp to build or fix, upvote each other's and comment on them, and Frapp's team reads it to decide what to build. Paul asked for it on 2026-12-23: "Let's just create a form for suggestions and chapters can sign in with their Frapp account and comment and upvote, etc. we can see that and use this to develop Frapp".

## Who reads it

- Every member of every chapter, signed in. A visitor without an account can't read it (Paul's pick, 2026-12-23).
- A council's space has no board. It has no chapter to post from, and the name rule below is a chapter's.
- It is the one thing chapters read across the chapter line. Every other read stays scoped by `chapter_id` ([§ Security Invariants](README.md#security-invariants)), and nothing here is a precedent for another.
- It promises nothing. Never say that a suggestion will be built, or when somebody will answer.

## Who sees a name

- A name, a face and a chapter's name show only inside the chapter the person posted or upvoted from, and to Frapp's team (Paul's pick, 2026-12-23: "Names stay in your chapter"). Everyone else reads "Another chapter".
- `suggestion_person` in the database is the only place that decides it. A new read goes through it, and never returns a user id, a chapter id or a photo beside it, because each of those is a name to somebody.
- The privacy page says this in Paul's words. A change to who sees what changes that page first, and that is his ([`legal.md` § Changing a page](legal.md#changing-a-page)).
- People in one thread are numbered so a reader can tell two of them apart. The number means nothing outside that thread.
- Someone in two chapters is two people to the board, one for each chapter they post from. Otherwise a number or a block they share would put the name shown in one chapter on what they posted, unnamed, from the other.
- Never tell someone who their block or report was about, for the same reason.

## Frapp's team

- The team is the people whose sign-in email is in `FRAPP_TEAM_EMAILS`, checked by the API on every request. With it unset nobody is on the team, and the board works for members all the same.
- Only a verified sign-in email counts, never one typed into a profile, because the list opens every name on the board.
- The team sees every name with its chapter, and each chapter's upvotes. What it reads is not hidden by its members' own blocks, since it has to answer everything.
- An answer shows as Frapp. Only the team is told which of them wrote it.
- The team's tools are on the board itself, in the app, and don't depend on the developer console reading the production database.
- Posting is limited by the day twice over: by the suggestions the board holds, and by the times asked, since one posted and deleted has still sent its email. Reports are limited by the times asked.
- A new suggestion and a report each owe the team an email. What is owed is kept on the row and sent again if it fails, and never holds up the member's post.

## What happens to a suggestion

- It is open, being built, built or closed. Built and closed ones leave Top and New, and stay in search and in Yours.
- Merging moves the upvotes and comments to the one that stays, keeps the words as a comment, and can't be undone. An old link opens the one that stays.
- Deleting your own never takes down what somebody else had merged into it. Theirs takes its place, with everyone's upvotes and comments.
- Removed is for what shouldn't be there, and it is gone for everyone. Closed is for what won't be built, and it stays readable.
- The writer hears when Frapp answers. The writer and everyone who upvoted hear when it is built, the first time only, and only in a chapter they are still in. Someone who upvoted it and has since blocked its writer doesn't hear. Nobody is told that a suggestion was closed, merged or removed. Because telling people can't be taken back, marking one built asks first; the other states don't.

## Blocking and reporting

- Blocking someone in your own chapter is the block chat already has, so it hides them in both places. Anyone else is hidden by a block of the board's own. Either one hides what that person posts from that chapter, whichever chapter the blocker is in at the time.
- A block hides every post of one unnamed person at once, so somebody who blocks and unblocks can tell which posts are by the same person. That comes with blocking a person instead of a post, and it still gives no name and no chapter.
- Both are undone in Settings, under Blocked members. A person from another chapter is listed there without a name.
- Reports go to Frapp's team and never to a chapter's officers, because the person reported can be in another chapter. Reporting the same words twice sends one email.

## Deletion

- What a deleted person wrote stays, under "Deleted User". Their upvotes and their own blocks go. Blocks other people placed on them stay, or their words would come back to whoever hid them.
- Reports stay, with the reported words as they were ([`data-retention.md`](data-retention.md#what-stays-on-purpose)).
