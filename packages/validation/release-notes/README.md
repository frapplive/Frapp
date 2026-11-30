# What's new lines waiting to ship

This folder is how a line gets into What's new. The writing rules live at the
top of [`../src/release-notes.ts`](../src/release-notes.ts).

**Writing a line.** A PR that changes what members see or can do adds one file
here per line: a lowercase name ending `.md` that no other PR will pick (your
branch name works, such as `claude-poll-choices.md`), holding one sentence by
those rules. A PR that changes nothing a member would notice adds none.

**The line format: one card's worth.** What's new draws every line as its own
card on the phone and the web (#5571): a tile with the glyph of the part of
the app it touches, that part's name, and the line. So a line is:

- **Short.** One plain sentence, about 100 characters or fewer, so it reads
  in two lines on a phone card. Say the one thing a member will notice; leave
  the how-it-works out. "Tasks can repeat every week." beats a paragraph. A
  longer line still folds in and still shows; it just reads as a wall.
- **Named by its area, early.** The card's glyph is the first area the line
  names, matched as whole words in any case, so put the area's word first or
  near it. A line that names none gets the chapter mark, labelled Frapp.

| Card | Words that name it |
| ---- | ------------------ |
| Service hours | service hours |
| Study hours | study |
| Tasks | task, tasks |
| Meetings | meeting, minutes, agenda, recording |
| Events | event, calendar, check-in, RSVP, attendance |
| Polls | poll |
| Photos | album, photos page |
| Chat | chat, channel, message, thread, reply, reaction, mention, Catch me up |
| Documents | document, file, folder, Resources, upload |
| Backwork | backwork, course |
| Recruitment | rush, recruitment, recruiting, prospect, bid |
| Points | points, leaderboard |
| Dues | dues, billing, payment, subscription |
| Roles | role |
| Reports | report |
| Directory | directory, profile, alumni |
| Activity | activity, notification, push |
| Invites | invite |
| Search | search, find |
| Settings | settings, sign in, sign out, password, account, accent, background |

The table mirrors `RELEASE_NOTE_AREAS` in
[`../src/release-note-areas.ts`](../src/release-note-areas.ts), which owns it;
a new area or word goes there and here together. The file itself is unchanged:
still one plain sentence with no field or prefix, so the fold bot, the public
changelog and the pasted text read it as before.

**Where it goes.** What's new lists each update's lines for both first, then
a Web and a Mobile subheading, so the folder you put the file in says where
the change is:

| Folder | The change is |
| ------ | ------------- |
| this one | the same on the web and on your phone |
| `web/` | only on the web |
| `phone/` | only in the phone app (say "On Android" or "On iPhone" in the line when it is just one) |

A line in `web/` or `phone/` doesn't open with "On the web" or "On your
phone": the subheading says it, so a file that does is refused in its PR. A
line written the old way, in this folder and opening "On the web, " or "On
your phone, ", still lands under that subheading with those words taken off,
and one opening "On Android, " or "On iPhone, " lands under Mobile as it is.

**How it reaches members.** After each merge to `main` that touches this folder
or the notes, the What's new fold workflow
([`release-notes-fold.yml`](../../../.github/workflows/release-notes-fold.yml),
using [`scripts/release-notes-fold.mjs`](../../../scripts/release-notes-fold.mjs))
rebuilds one bot PR, `bot/whats-new`, that moves every waiting line into the
notes under that day's date in America/New_York, the team's zone, not CI's
UTC clock (into `changes`, `web` or `phone` by its folder) and deletes the
files. It closes that PR if the
lines are removed before it merges. Merging it before a production deploy puts
the lines in that release; a line still waiting here at deploy time ships in
the next one. The bot PR merges itself once its checks pass (squash
auto-merge, the workflow's `AUTO_MERGE` switch, on since Paul asked on
2026-11-12), so nobody merges it by hand.

**Taking a line back.** Before the bot PR merges, delete the file. After, the
line is in the notes: delete it there. A revert of the PR that added the line
won't remove it, because the file is already gone.
