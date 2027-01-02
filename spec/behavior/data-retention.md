# Data retention rules

What someone changing deletion, retention or analytics has to know and cannot get from the code or the tests, which are the record of everything else. The old text is in Git history at `c731e38`.

A line marked *(untested)* is built but no test pins it.

## Chapter Cancellation

- A canceled chapter keeps all its data with no end date. It keeps chat, can read the rest ([`billing.md` § When a chapter isn't paying](billing.md#when-a-chapter-isnt-paying)), and gets full access back the moment it pays again. Nothing deletes a chapter's data because it was canceled *(untested)*. The one exception the Terms reserve is under Inactive Chapter Cleanup, and it isn't built.
- A member's own notification settings and analytics events stay writable in a locked chapter on purpose, because they are the person's settings, not the chapter's content *(untested)*.

## Individual Account Deletion

### How it runs

- The user's row is scrubbed in place and never deleted. Some history tables cascade from it and others require it, so deleting it would destroy or block the chapter's history.
- Because the row stays, a foreign key to `users` never cascades. A new table that holds a member's data needs its own delete, in `anonymize_user` or in a trigger on `users.deleted_at`, unless it hangs off `members`, which is deleted.
- The delete list is in four places: the newest migration that redefines `anonymize_user`, every trigger on `users` that checks `deleted_at`, the tables that cascade from `members` or `auth.sessions`, and `AccountDeletionService`. Read all four before you say what deletion removes, because no one of them is complete.
- `scripts/pglite/tiers/account-deletion-coverage.mjs` finds the tables that point at a person, the columns named like a contact detail, and every column of the user's row. A migration that adds one fails until deletion covers it or that file says why it stays. It can't see details inside free text, jsonb or stored files, or under a column name it doesn't know.
- Files go before the scrub, because the scrub deletes the rows that say where they are. If the photos can't be deleted, or the member's scheduled messages can't be read, the request fails with nothing in the database changed.
- A failed purge of report exports does not stop the deletion, because a sweep deletes every export within about a day anyway, and nothing sweeps profile photos.
- The Auth account goes last, and only after the analytics provider has taken the forget, because once it is gone the person can't sign in to try again.
- Every retry runs the whole scrub again, and it runs once more after the Auth account is gone, because the old token works until then and could write new details onto the row.
- There is no support tool. A deletion done by hand has to do every step of `AccountDeletionService`, because the RPC alone leaves the stored files, the Auth account and the analytics behind.
- Deletion is never blocked by role. When the only president leaves, the chapter is flagged so an officer can claim the seat.
- Deletion can't be undone.

### Where it is offered

- Every signed-in screen that keeps someone out of Settings must offer deletion, because the first sign-in already made the account and Apple 5.1.1(v) asks for deletion wherever an account can be made. Find your chapter, where an account with no chapter lands, has it in its Account menu on both apps ([`onboarding.md` § Find your chapter](onboarding.md#find-your-chapter), #8311), and the Terms page has it. One doesn't yet: the no-access screen in both apps.

### What goes

- Their asks to join a council are deleted.
- Letting people at other chapters find them goes with each membership, so leaving a chapter clears it too ([between chapters](chat/between-chapters.md#who-can-write-to-whom)).
- The requests they sent to people at other chapters, and those sent to them, are deleted. Until then a request is kept whatever its answer, because it is what stops a second one ([between chapters](chat/between-chapters.md#requests)). An accepted one's words are kept only as a message, which goes when the conversation does, and a reported one's stay with the report.
- These are deleted and no test would notice if they stopped being *(untested)*:
  - notifications and both notification-preference tables, read cursors, message bookmarks and message reminders
  - the AI apps they connected ([`ai.md` § Connected AI apps](ai.md#connected-ai-apps)), which go with the `members` row
  - their own study timer sessions, and the study hours they were set to owe
  - current company and major on the user's row
  - nudge cards and the nudge switch, and the Activity card arrangement
  - drafted minutes the member asked for or whose notes fed them, and their own meeting notes
  - requests for more time on a task, and asks for a meeting's minutes
  - their upvotes on the suggestions board, and whom they blocked there
  - custom-field values, snoozed Activity rows and scheduled messages, which go with the `members` row
- Their answers in votes on bids, and their places among a name's voters, go. The totals of a name already settled don't change, because they were stored when it was. A name still being voted on loses the answer and keeps its quorum.
- Deleting an account counts as saying No to AI. The member's passages leave the chat index, and answers in other members' Ask chats that read their messages are taken out, at the next hourly pass rather than at once.
- An invite sent to the person's current address, or that their membership says they joined with, loses its address and stays as the chapter's record. One still waiting keeps working as a one-use link, but isn't offered at sign-in any more. An address they used before can stay, because nothing ties it to them. The Discord name and account number saved when they connected a server are cleared too. Accounts deleted before this rule (2026-12-23) keep them.
- Their recruitment information goes the way the withdraw link's "Delete my recruitment information" takes it ([`ifc-recruitment.md`](ifc-recruitment.md#the-pnms-own-view)): the record and form answers are deleted, and each chapter's card closes, without the name if their own form gave it.
- An Ask photo's row goes at once, but the file waits for the hourly sweep, which deletes it once it is a day old.
- The Google Calendar link is only marked for disconnection, because Frapp still needs the token to delete its calendar from the person's Google account. It gives up after three days and deletes the row anyway.
- Where a chapter's Google Drive follows Frapp, the person's Google account comes off its folders within minutes of their membership going ([`chapter-docs.md` § Access in Google Drive](chapter-docs.md#access-in-google-drive)). The address Frapp kept with Google's id for it (`chapter_drive_access_accounts`) goes only when that is turned off or the folder is disconnected.
- Report exports are dropped for every chapter the person is in now, whole, because one person can't be cut out of a PDF. Exports can be made again and no row points at them.
- Two exports can outlive this: one whose stored date storage never reported, and one in a folder the sweep can't read. Someone has to delete those by hand.
- Clearing the Discord name on imported messages is part of the scrub, because clients fall back to that name when the sender isn't on the roster, and a deleted member never is.

### What stays, on purpose

- History stays under "Deleted User": points, attendance and excuses, messages, service entries, poll votes, reactions, invoices, and suggestions with their comments. Only points, messages and suggestions are tested.
- A conversation with people at other chapters keeps its messages and files while anyone is left in it, and for a year after ([between chapters](chat/between-chapters.md#when-someone-leaves-or-changes)).
- Their rows on a council event's sign-in sheet stay under "Deleted User", so what their chapter sent still adds up. Being picked to go, and the council roles they filled, are deleted ([`council-events.md`](council-events.md#deleting)).
- Moderation reports stay, both those the person filed and those about them, with the reported words. Otherwise anyone could clear a report by deleting their account. Reports of AI answers are different: those the person made or is quoted in are deleted.
- Blocks other members placed on the person stay, and only the person's own block list goes. Their messages stay too, so dropping those blocks would show them again to the people who blocked them.
- A reported message's files are kept, even after the sender deletes the message, until every report on it resolves.
- Text that members typed is never rewritten, even when it names the person. Only names Frapp itself wrote are: system cards, the sender name on forwarded messages, and the cards copied into reports.
- A report whose message was hard-deleted keeps its old text, because its card can no longer be read again *(untested)*.
- Chat attachments are not deleted *(untested)*, except with a whole conversation between chapters, above.
- [A role's email](rbac.md#a-roles-email) stays, even when the person set it or held the role, because it is the role's and goes to the next officer.
- Service-hour proof files are not deleted, though one can show a face or a name *(untested)*. Whether they should be is open in #3425.
- The meeting's once-a-day limit on asking for minutes outlives the asker's row, so deleting an account can't be used to send another reminder.
- Three short-lived rows are left to run out. Where an officer's phone was while it showed a check-in code goes within 10 minutes of that check-in closing. The row saying who is recording a meeting holds an id and times, and goes when the recording stops or the meeting is recorded again. Minutes just deleted are held for Undo for two minutes, and the next sweep empties them; deleting the account of anyone they name empties them at once.

### Removing a member

- Removing a member deletes their photo folder in that chapter first, and a failure stops the removal, because after the row is gone nothing points at the folder. It also clears `avatar_url` when it pointed there, because that column is shared by all their chapters.
- Chapter ids are lowercased once, in `ChapterGuard`, because storage keys are case-sensitive and Postgres ids are not. A mixed-case id would put a photo where the purge never looks. Photos stored before that fix may still be out of reach (#1489).

## Inactive Chapter Cleanup

### The reservation

- The Terms let Frapp delete a chapter's data when its subscription has been canceled for more than two years and no member has signed in during that time, after an email to the last known admin at least 30 days before. Both conditions have to hold, because the Terms promise the narrower reading, and widening it means asking everyone to accept again.
- Nothing implements this. Don't build it until Paul answers #1561: what it deletes, who may run it across chapters, and where its record is kept.

### Why it cannot be implemented as written

- `chapters.subscription_ends_at` says when a canceled plan ended, but only for one canceled since the column was added (2026-12-23). A rule that reads it has to fill in the older rows with the date the rule ships, so no chapter is eligible at once (#1559).
- Don't use lack of activity as the sign-in test. A canceled chapter can change nothing outside chat, so its members may leave almost no writes even when they read it every week.
- A chapter that canceled in its free days and a former paying chapter are both stored as `canceled`, so status alone can't tell them apart.

### What deletion would have to reach

- Stored files are outside every cascade, so they have to be deleted before the rows that locate them.
- `chapter_directory_requests` survives its chapter on purpose, and still names it.
- The chapter's rows in BigQuery ([Our own rows](#our-own-rows)) carry its code, and the nightly ones its name. The code is made from its id, so work it out before the `chapters` row goes.
- The reason accounts are scrubbed in place does not carry over, because nothing stops a `chapters` row from being deleted.

### Warning, reactivation, and authority

- Find the recipient by the wildcard system role, as `RbacService.findPresidentRole` does, not by `system_key`, which older chapters that renamed the role don't have.
- Leave out deleted accounts, because mail to their placeholder address looks sent and reaches nobody.
- There is no platform-admin role. Don't put cleanup behind the chapter guards, because a president could then delete another chapter.

### Before anything destructive ships

- Run it in report-only mode for one full warning cycle first, delete one chapter at a time, and never make deletion a scheduled job's default.
- Its record can't go in `chapter_audit_log`, which is deleted with the chapter.

## Analytics Events (Pseudonymous)

- The analytics provider never gets a raw user or chapter id. The API does the hashing and no client ever gets the salt, because a salt in a client bundle could be used to undo the hash. Keep the salt out of the provider's own settings too, so a leak there can't be traced to people.
- A chapter counts as opted out until its setting has been read, because the client SDKs send straight to the provider and no server check stands behind them. Once read, only an explicit `true` opts out.
- The SDK's `reset()` clears its stored opt-out, so apply it again after every reset.
- An event that names no chapter is dropped only when every chapter the person is in has opted out. It is sent when one of them hasn't, or when they are in none, because there is no single chapter to check.
- The identity endpoint still answers for an opted-out chapter, because Sentry uses the same ids. The opt-out stops events, not identity.
- Events say what someone did, never what they wrote: no message, document or transcript text and no personal details.
- The deletion workflow in PostHog finds people, not hashes, so events from an account that never got a person profile are not deleted. Anyone who stops before having a chapter is in that group, with what the [start funnel](observability.md#start-funnel) recorded. The API can confirm only that the forget was delivered. An end-to-end deletion is still unproven (#709).

### Our own rows

- Every row ([`observability.md` § Records](observability.md#records)) is a line in Google's log, which keeps it for 30 days. Every hour the lines are copied to BigQuery ([the lake](../../lake/README.md)), which keeps them for 14 days and the records for 720.
- What an app recorded waits on the device until the API has it: at most 500 rows (in a browser, 500 for each tab), under the account that made them, sent only with that account's sign-in and never once seven days old. What an account left is removed when it, or anyone else after those seven days, next signs in there.
- Signing out sends what is left, for half a second at most, and removes it from the device; a quiet feature's rows are only removed. Deleting the account removes what waits on that device. A session that ended any other way leaves its rows for the account's next sign-in, because they say how it ended.
- Deleting an account deletes the rows that carry its code from BigQuery the next night, and none with that code is let in again. Only the code stays, with how many rows it had. Every other copy of those rows is gone within 30 days: the log's, the one Google makes in BigQuery (14 days) and what BigQuery keeps of deleted rows (nine). No real account's deletion has been followed through yet *(untested)*.
- A row with no code can't be found by account, so it stays until it ages out: every row of a quiet feature, and every member's written while `MEMBERS_CARRY_A_PERSON` is off.
- A chapter's opt-out covers all of them but its one nightly row, by the same rule as events: a row that names no chapter is dropped only when every chapter the person is in has opted out. The API holds the list in memory, and reads it again every minute and before it answers a chapter's save, so the choice holds from then on. What was written before stays until it ages out, the nightly rows with the chapter's name too.
- What people do counts again only from the moment recording is turned back on. The nightly count reads the database, which still holds what they did while it was off.
- While the API can't tell who opted out (it has just started, or the list couldn't be read after a save), a row of its own names no chapter and nobody, and it asks the apps to send theirs again later.
- While a deploy swaps one copy of the API for the next, the other copy can take up to a minute to hear of a save.
- The deploy test's own chapter is opted out by a database rule and leaves rows all the same, because they are how a deploy check proves that rows arrive.

### Replay, dual-capture, and production ingest

- The chapter opt-out covers session replay as well as events. Replay stays off until chat and documents are proven masked and Paul approves it.
