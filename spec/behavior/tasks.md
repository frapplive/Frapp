# Task rules

What someone changing tasks has to know and can't get from the code or its tests, which are the record of everything else. The old text is in Git history at `c731e38`.

## Task Lifecycle
- Overdue is worked out on each read and never stored. Reads carry two states: `status` for what to show and `stored_status` for which actions are allowed, because Overdue hides whether the task was started. An optimistic update has to change both.
- `due_date` is the day on the creator's calendar, and `due_at` is the exact moment when there is a time. A task with only a day goes overdue the day after, where its assignee is (New York for someone with no zone), so it never reads overdue in one place and not in the push. The answer is the same for every reader (#8008).
- A task with no due date is never overdue, gets no reminders and can't repeat.
- An officer can edit a task until it is confirmed. After that it is the record its points were paid on, so nothing on it changes, its checklist included, except who a task for everyone is from.
- Take-backs and send-backs write only if the task is still as they read it, and edits only while it is unconfirmed, so a confirm that lands first always wins.
- Giving a task to someone else starts it over at To do and drops the old person's proof, reply and send-back reason, because none of it is theirs. It is also how a chapter with one officer clears that officer's own finished task.
- A new due date or a new assignee clears the reminders already sent, so they go out again.
- An edit that leaves a finished task with no points and no proof signs it off then, because Confirm would refuse it and it would wait for good.
- Ticking subtasks never moves the task's status, and Mark done doesn't need them ticked.
- If the checklist, photos or chat card fail to save, the task still stands and the failure is reported. Failing the whole request would invite a retry that makes a second task.

## Photos
- A photo must sit in the folder of the member attaching it, so nobody can attach another member's upload and then read or delete it. Photos the task already holds pass without that check, because older ones were saved before members had folders.
- One stored photo belongs to one task. That is why photos aren't copied to repeats, tasks for everyone or postings.
- The file type and size limits live on the storage bucket, because a signed upload link can't pin a content type.
- Never rename the codes `task.proof_required` and `task.resubmit_needs_change`. Installed phone builds match on them.
- Proof belongs to one completion, so it goes when the task is taken back, sent back or handed over.
- List reads sign every photo link in one call, because one request per photo hit the rate limit and drew empty thumbnails.

## Assignee Actions
- Only the assignee takes back Mark done. An officer moving it back is a send-back, which tells the member.
- A task with no points and no proof is confirmed as it is marked done, because there is nothing to pay or check. It can still be taken back or sent back.

## Repeating tasks
- One copy exists at a time. The sweep makes the next once the latest falls due. Copies missed while the sweep was down aren't made late.
- Editing "All upcoming tasks" changes the template and the open copy only. Copies that are done or overdue are a record. There is no "this and past".
- The open copy keeps its day in a series edit. Moving one copy's day is an edit of that task alone.
- Deleting "All upcoming tasks" deletes the open copy only when nobody has started it.

## Tasks for everyone
- It is one ordinary task per member (Paul, 2026-11-17). Who gets a copy is settled when it is made: members who join later get none, unless an officer adds them.
- Someone added later gets the version most open copies hold, because one person's copy can change alone. A confirmed copy is used only when all are confirmed, because it missed the edits made after it was paid.
- Taking out every copy is refused, because that is deleting the task and should say so.
- An edit to everyone's copy skips the confirmed ones. Who the task is from is the exception: it changes on every copy, because the group follows it as one task. If one copy fails, the rest still change, and saving again reaches it.

### Who a task leaves out
- A task for everyone skips whoever the roles' Tasks for everyone switches leave out, and members with no base role ([`rbac.md` § Included in](rbac.md#included-in)). The officer making it can add any of them back for that task.
- A task for a class, a class year, a major or a tier skips holders of a role with the switch off, but not members with no base role.
- A task for a role or a person reaches them whatever the switches say, alumni included.
- The switches are read when the task is made. Whoever holds a task already keeps it.
- Someone who holds a role with the switch off follows no tasks.

### The Who picker
- There is no rank rule: any `tasks:manage` holder can give a task to any role or group, because a task grants no access.

## Following a task
- Followers are the tier, role or group a task is from, read each time and never stored, by the same rule that decides who sees a channel.
- An officer can only name a group they are in, so "From Exec board" is true when it is set.
- A follower reads the task but never its proof, the member's reply, a send-back reason or a request for more time. Those stay between the member and the officers.
- Following doesn't give the right to sign off. Confirm stays with `tasks:manage`.

## Up for grabs
- A posting isn't a task until someone claims it. Then it is an ordinary task.
- Who may claim is read at the moment of the claim, not when it was posted, and so are the switches ([§ Who a task leaves out](#who-a-task-leaves-out)). Someone left out can't claim it, and sees it only if they manage tasks.
- An officer can hand a posting to any member, left out or not.
- A posting for a role or listed people from before the switches (#8816) still skips alumni. `skips_role_ids` says so.
- Accepted for now: a claim can slip past an officer's narrowing of who may claim, because the database checks only that the posting is open (#6314).
- A task can be given back only before it is marked done. Giving it back deletes the task and reopens the posting.

## Views
- In Calendar's Tasks, under All (the phone lists it as Up for grabs), a member sees only what is up for grabs, because everyone's tasks go only to `tasks:manage` holders (Paul, 2026-12-06).

## Admin Confirmation
- Nobody confirms or sends back their own task, because confirming pays points. That check runs before the status checks, so the refusal never depends on the task's state.
- Confirming and paying are one transaction in the database. The checks before it are only there for a clear message.
- A send-back needs a reason, though the request marks it optional, because installed builds that send none must get a refusal they can show.
- Finishing a task tells its creator and its followers, never every officer, because one evening of chores would otherwise push every officer once per task.

## Asking for more time
- AI never refuses anyone. It can only approve one extension of up to a day. Anything it calls invalid or can't judge goes to an officer.
- More than a day, a second request, or a repeating task extended last time too goes to an officer whatever the reason (Paul, 2026-11-25).
- With AI off, every request goes to an officer. Three extensions in 30 days block asking until an officer restores it. Both are defaults that Winston set on 2026-11-26, not Paul's picks.
- Only the task's title and the reason go to the model, never who asked.
- Approving moves the due date through the officer's edit, so the reminders start again.
- The request is saved only after AI answers, and the task is read again before its due date moves, because an officer may change it during that call.

## Reminders from chat
- A mention reminds someone only when the sender can read the task and the person can read the channel and hasn't blocked the sender. Otherwise pasting a link would be a way to ping anyone.
- The reminder replaces that message's chat push for the person reminded, so they get one push and not two (Winston, 2026-12-01).

## Nudges
- One nudge per task per day, whoever sends it. Nudge all sends each person one push, however many tasks it names.
- Each person's nudges are recorded just before their own push, one person at a time, because a recorded nudge with no push would block the task for a day.

## Visibility
- Everyone who can read posted minutes sees who has each task in them and whether it is overdue or done, even for tasks they can't open or are left out of (Paul, 2026-11-28).
- A mention of a task the reader can't open says only that a task is there.

## Chat Integration
- The task card is posted by the server only, so nobody can forge one. The names on it are fixed when it is posted, and its status is read live.
- The create response says whether the card posted. Without that, the sender's placeholder would wait for good.
