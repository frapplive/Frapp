# Web dashboard rules

What a person or an agent changing the web dashboard has to know and cannot get from the code or the tests: invariants that span more than one path, screen or app, choices that look like mistakes but were made on purpose, risks that were accepted, and the reason behind a rule that someone would otherwise "simplify" away. What each page draws and does is not here; the code and its tests are the record of that.

A line belongs here only if it is an invariant across more than one path, a deliberate choice that looks like a mistake, an accepted risk, or the reason a behaviour must not change.

This page replaced a 49,973-word spec of the old look in December 2026 (#8487). Section names are the old spec's, so links from other docs and code still land. The old text is in Git history at `89a0421`.

## Sources and precedence
- Behaviour specs outrank this page. Deleting a route, a permission or a data contract is a behaviour change with its own issue, never part of a chrome cleanup.

## Brand and copy locks
- The mark and logo never take the chapter accent. Wiring the mark to `--primary` with everything else is the easiest way to break this.

## Navigation map
- The `can()`, `canAny()` and `canAll()` helpers live in `@repo/validation`, not in an app, because the phone needs the same gate and the `*` rule has to match the server's `PermissionsGuard`. A per-app copy is how that drifts.
- The Chapter settings entry shows only when Settings holds a tab or a tool whose module is on for the viewer, because an ungated entry point sent members without `chapter-config:view` to a screen that could not load.
- No presence dot is not Offline. Before the first presence sync, and while the network is offline, no dot renders, because Offline drawn from our own unfinished join or dead socket states something false about every person on screen.
- A stale roster is never drawn as current. A teardown we start bumps an attach generation, a counter rather than a stamp of the inputs, because the inputs come back after a wifi flap and an input stamp would re-adopt the pre-outage roster. A channel that simply stops is caught by the subscription reporting its own disconnection, since a quiet channel and a dead one look the same from inside.
- The dashboard shell publishes presence, not a screen, so a dot means "has the app open", not "has this page open". It also keeps the topic to one channel: `attachRealtimeChannel` frees an occupied topic before minting, so a second subscriber would tear the first down.

## Account menu
- The custom status is set in a dialog, not a field inside the menu, because a text field fights a menu's typeahead and arrow keys.
- In Do Not Disturb, "Until I turn it off" is first because a submenu row can only open its submenu, never select, so Enter on the first row takes the default.

## What's new
- Web and phone decide what to show through one shared function, `decideWhatsNew`, so the two surfaces cannot disagree on which entries are new.
- "Seen" is kept per browser and on the account. A browser whose account already saw the entry marks the menu row instead of opening the dialog again.
- A new member is anyone whose account is no older than the newest entry, because a browser cannot tell an old install from a fresh one. Accepted gap: someone older than the entry who reaches the dashboard for the first time is shown the newest entry once.
- It never opens over a flow in progress: not before the member has a chapter, not over an open dialog or menu, and not anywhere on Chapter settings, because Plan and billing there is a checkout landing and the shell reads only the pathname.

## Top bar
- Find carries no list of destinations, so nav gating stays in one place. A hand-maintained list there is the defect the old palette's derived list once fixed.
- Find's channel results list channels only, because a DM's stored `name` is not the other person's name. Typing a person finds the member, not the DM.
- Find is not Ask: Find lists places from everything the member can read, chat included; Ask answers from official sources only.
- The New actions follow `availableNewActions`, the one rule the phone's + panel reads too.

## Surface decisions

### Activity
- Activity's panel draws chat's own cards, never a fork: the page hands each card a message built from the row, and the card reads the record's live state as it does in chat.
- A task for everyone opens its group in the task panel, never Activity's panel, which draws one task and would show one member's copy as if it were the group.
- A poll's votes are re-read every 15 seconds while its card is open, because the page holds no live channel subscription. A vote or close made here is also written into that channel's chat cache when loaded, so the thread does not show a stale tally.
- The list is re-read every time the page opens or the window regains focus, and after each action, because the records it gathers change from other surfaces. A re-read that fails keeps the list already on screen.

### Chat
- While the channel list is showing, the channel left behind is not counted as being read: a message landing in it stays unread for the next visit.
- Escape closes the thread or the pane opened from the conversation, or cancels a reply or an edit, first. Members left open beside a channel is how the member keeps it, so Escape leaves it. It never leaves a conversation that is the page; one opened over a page closes once those are done.
- Until it is known whether the member has Ask, a message or reply naming `@Frapp` is held with a toast and never posted.

### New and Frapp Intelligence
- New opens a menu under its button, in the sidebar and in the rail. A pick opens that thing's form. Changed in [#9510](https://github.com/frapplive/Frapp/issues/9510), 2027-01-01: New was in the panel beside the page ([#8548](https://github.com/frapplive/Frapp/issues/8548)), across the window from its button.
- A thread and All threads share one panel docked beside the page, one at a time. Neither is a page of its own (Paul, 2026-12-22, [#8548](https://github.com/frapplive/Frapp/issues/8548)).
- The panel stays while the page beside it changes, so a member can ask about one thing and open another. Beside it there is room for one page, so what an answer opens takes the middle alone, with its arrow. In a window too narrow for both, it takes the page's room and any move closes it.
- The panel opening never hides the chat it opened beside, because the chat is what the question is about. A pane already open in that chat steps aside until the panel closes, and one the member then opens shows over the chat, with an arrow back.
- New holds only the things the member may start, whether or not they have Frapp Intelligence, because one button that opened two different things was the complaint. A member who may start nothing has no New.
- The panel closing never stops a question being answered ([`ai.md` § Threads](../../behavior/ai.md#threads)).

### Resources: files, meetings and Backwork
- One page has all three (Paul, 2026-12-26, [#9147](https://github.com/frapplive/Frapp/issues/9147)), with no switch between them: the last meeting and the classes added to last, and the files beside them where there is room. Every meeting, every class, one class and one folder is a page of its own that Back steps out of, with its path across the top.
- The search on that page finds files, meetings and Backwork. The one on any other page looks only in it.
- A folder's files are under its name there, the last few that changed, and the folder's own page has the rest. What is pinned for the chapter is first, and isn't listed again under its folder.

### Directory
- Someone is a small card hung from what was pressed, over whatever page that is. Your own row opens your Profile.
- The card is read by `users.id`, so chat can open it with only a sender or mention id.

### Profile
- It stands at the side of the page you are on. Points, Hours, one of your entries and each form stay in its pane, each with an arrow back to the one it was opened from. A form's arrow, Back and Escape keep what was typed. Opened straight from another page, Points and Hours go back there.
- The Service hours panel is always the viewer's alone. An approver's chapter-wide read is filtered to them, which is also what keeps Withdraw, whose `DELETE` an approver may aim at anyone's entry, off other members' rows.

### Council and school links
- A chapter shows to a council by its public listing: its text mark in its own color, name, kind and school. The one thing more is who to write to ([`council-officers.md`](../../behavior/council-officers.md)).

### Billing
What a chapter or council pays, and when checkout or the Customer Portal applies: [`billing.md`](../../behavior/billing.md).
Who sees the page, and what the phone shows: [`settings/README.md` § Plan and billing](../../behavior/settings/README.md#plan-and-billing-tabbilling).
- Omit, never placeholder. A charge whose date isn't known isn't drawn, because a "Next charge" row with no value claims there is one.
- The plan's heading is derived (`planLines`), never written, and an unresolved status asserts no plan.
- Which plan it is follows from what the chapter or council is (`billingPlanOf`), so nothing offers an upgrade.
- The plan's action needs the `subscription_status` on the chapter payload, the same query the subscription gate uses, and none renders while it is unresolved, so a slow or failed fetch never asserts a lock.
- A chapter's plan table lists modules a member can reach, not every paid module, because the catalog lists paid modules with no route at all.
- Nothing is optimistic but the pick of monthly or yearly, which goes back if it can't be saved.
- The webhook, not the redirect, activates the chapter, so a `success` return polls on a bounded schedule and invalidates both the chapter and billing caches so the page cannot half-update.
- A stale `?checkout=success` never hides the action of an active or past-due chapter. One that is `canceled` or `incomplete` gets its action back with "I haven't paid yet", once the poll runs out.

### Settings
- The list of pages is drawn at once, from the grants this browser last had, and the live ones correct it. Nothing waits to learn whether the server has AI: its pages are listed until the answer says there is none. A page opens only by the live grants.
- The page that is opened loads first. The code of the others comes while the app is idle, or as the pointer rests on a row.
- In a window too narrow for the list and a page side by side, Settings shows one of them: the list at its own address, a page at the page's, with an arrow back to the list. A level inside a page has one arrow too, to the level above it. A link straight to a page opens that page.
- A page opened from another page of Settings, as from a line of Logs, has an arrow back to it, which finds it as it was left. The arrow is there again when Back returns to that page.
- A member's card, and anything else drawn over the window, leaves it open: only a press on the dark beside the window, its X or Escape closes it.
- With the room, a page's groups stand in two columns that fill the window, and hold their places while they load. In one column they keep the order they are read in, Permissions last on a feature's page.
- View as a role is for looking only. The API still answers as the officer, so pages show the officer's data; the client refuses every write but the app's own bookkeeping (`BOOKKEEPING_WRITES`, shared with the phone), and Ask, Do and Catch me up are off because each starts with a request the preview would refuse. It lives in memory only.
- Rank controls are disabled with their reason from shared code the phone also reads, but the API stays the authority.

### Errors and tab titles
- `app/error.tsx` reports to Sentry. Catching render errors here without `captureException` would make the product look better and report less.
- The recovery prop is `retry`, not `reset`. Both exist, so `reset` from memory type-checks and ships a Retry that replays the same failed render against the same cache.
- One title template, `"%s · Frapp"`, so no route spells the product name.

### Get the app (phones)
- Closing the card is remembered per browser, not per account, because it is about this phone.

### Get the desktop app (computers)
- The bar shows only once that environment has released a version to everyone on the visitor's kind of computer, so it never offers a dead link. Production shows nothing until Frapp itself is released.
- A page can't tell whether the app is installed, so the app records it on the account the first time it runs signed in.
- The app's open link, `frapp-desktop://open`, can do nothing but bring the window forward and land on a channel.

### Update the desktop app (inside the app)
- A current copy gets only Restart to update once an update is waiting. An older copy gets a download link instead, because its own updating may be what failed.

## What opens where

A press says what the member wants to do, and that decides where it opens ([#9526](https://github.com/frapplive/Frapp/issues/9526), 2027-01-01). Comparables: Linear and Asana open a record beside its list, Notion reads a page at the side or in the middle, and Slack keeps a thread beside its channel.

- **To check or tick something, it opens at the side** and the page stays in the middle: an event, a task, a prospect, a suggestion, your Profile, Permissions, Upload, the hours waiting for approval.
- **To read or write something, it takes the middle** and the page it was pressed on moves to the side: minutes, a file, an album, a transcript, an event's form, a form's responses.
- **A person is a small card** hung from what was pressed, and **a question is a box** over the page (Log hours, Invite). Neither moves the address.
- **A place takes the whole page**, and only a place changes which sidebar row is lit. A place has no X: there is nothing under it to close to.
- **Settings is a window** over the page, which stays drawn behind it.

What an address opens, and where, is one table, [`opens-as.ts`](../../../apps/web/frapp/shell/opens-as.ts). A page never decides it. Only a conversation can go either way, so its press says which: at the side from someone's card, a forward or Send in chat, in the middle from a search or an answer's source.

- **Never more than two pages at once.** What opens from the page at the side takes the place of what was open beside it. What takes the middle from a page with something at its side goes back to both. Another part of the page at the side, pressed in the middle (Mark who was there, in a meeting's minutes), opens over both, so the middle's arrow still goes to that page. A pane of a page's own (a thread, a conversation's details) has the side while it is open.
- **Expand** on a side pane trades the two. In the middle it takes the window, and the sidebar folds to its symbols. Pressed again, it gives the room back.
- **The arrow goes back to where the member was, and is named for it.** The browser's Back and Escape do the same, wherever a header has an arrow; a field keeps it only when its words were changed since it took the cursor. That Escape takes the cursor out of the field and the next one leaves, as a form keeps what was typed or asks; a saved value nobody touched never holds it. A conversation's message box keeps its cursor and has its own rules ([§ Chat](#chat)). Only a pane at the side has an X, and it closes only that pane. What took another's pane (the next event, a form for what was open) has an arrow back to it. So does a page under its place's own, Tasks under Calendar, opened from anywhere else; opened from Calendar or by a link, its way back is Calendar, by the name before its own. One of a conversation's own panes has one way out too: its arrow, its X, Escape and Back all land on what it was opened over, or on the conversation.
- **Opened by the keyboard, a record takes the focus**, so the next Tab is in it: a form's first field, or the pane itself, which a screen reader names. A row in a list that Up and Down step through keeps it while the list is beside the record. Leaving gives the focus back to what was pressed, and to Search's button or the bell for what was opened from either's list. A mouse moves nothing.
- **A page moved to the side shows only its name, expand and X**, so there are never two sets of controls. Its list stays pressable, and a row opens in the middle. A conversation's search stays at the side, in place of the conversation, beside a result from another one, and its expand gives back the conversation with the search beside it.
- **With room for one** (a narrow window, or Frapp Intelligence at the side) what was opened last shows alone, with the arrow, named for the page or the pane that shows next. The other page is kept as it was. What is pressed in minutes or a form that is about the page out of sight under it (Mark who was there, Open event) opens over them, as it does with room for two, so nothing being written is dropped and every way back goes to it.
- **A level of a place** (a folder, a class, an album) opens in the place's own pane. From another page it opens over that page.
- **A link from outside** opens the thing over its own place: an event beside Calendar, minutes alone with an arrow to Meetings.

A page that is out of sight is still mounted, so nothing in it may act as though it is being looked at: a conversation under a file marks nothing read.

## Addresses

Every screen the shell opens on web has an address, so Back, Forward, a reload and a shared link each land on it, and the phone opens the same screen from the same link (epic [#6034](https://github.com/frapplive/Frapp/issues/6034); scheme approved by Paul, 2026-11-25, on [its decision comment](https://github.com/frapplive/Frapp/issues/6034#issuecomment-7149459567)).
Comparables: Slack web and Discord web keep the open channel and thread in the address, and Linear and Notion give an opened record its own link.

- **The address names what was opened last**, whatever page it was opened over, so a copied address opens that thing. The page under it, and how the two stand, are on the browser's own entry (`history.state`): Back, Forward and a reload put both back.
- **The path is the thing's own place** (`/events`, `/documents`, `/settings`, `/meetings/<id>`), which needn't be the lit row: an event opened from a chat is at `/events?event=` with the channel still lit.
- **The query is anything that draws its own way out**: a folder, a record, an editor, a Settings page, a named view.
  Query parameters, not deeper paths.
- **The panel beside the page** (Frapp Intelligence's threads) is remembered, not addressed, so Back keeps moving through the page. A reload closes it (#8548).
- **Never in the address:** typing, filter chips, menus, popovers, a person's card, centred dialogs, Find, the bell, What's new, the image viewer.
  The table's named exceptions stand: Documents' Minutes view (`type=minutes`, a filter value that is where `/meetings` lands) and its Permissions (`access=`).

### History rules

- **Push:** a page; a named view; a folder, a record or a form; a conversation, a thread or one of a conversation's own panes on `/chat` and `/messages`, and a search jump there.
- **Replace:** moving through days and months, changing the sort, stepping through a list with a row open beside it, another row of the page at the side, and every expand or trade. A conversation's pane pressed for with others open takes the place of them all, so Back is the conversation. Another row takes the place of everything opened from the last one, so Back is the list in one press.
- **Closing.** An arrow, X or Escape on something opened in this tab goes Back to the entry that shows what was under it, so Forward opens it again and Back never does.
  On something that arrived from a link, a notification or a reload, it replaces the address with what is under it.
- **What is opened large** (a photo, a PDF, a service hours proof, a sign-up code) is a step of Back with no address of its own: Back closes it and leaves the page as it was, and Forward doesn't open it again. An album's photo has an address, so Forward does.
- **A form that made something is replaced by it,** and a form that saved, or a record that was deleted, leaves as its arrow does.
- **One-shot marks erase themselves** with a replace once acted on: `&message=` once the jump lands, `&excuse=1` and `?setting=`.
- **A dead or forbidden id** keeps its address. Its pane is headed with the kind of thing it was for (Prospect, Event) and says in one line that it is gone. A card or a level of a page (a member, an album) is said in a toast or a line, and its parameter is replaced away.

Each pane has an address of its own, so a page reads it with `usePathname` and `useSearchParams` from `@repo/ui/web/page-move` and moves it with `useAddress` ([`use-address.ts`](../../../apps/web/frapp/shell/use-address.ts)). Next's own hooks name only what was opened last, and a lint rule keeps them out of pages. [`screen-history.ts`](../../../apps/web/frapp/shell/screen-history.ts) writes every entry.

**A move between two of the shell's pages never asks the web server** ([#9423](https://github.com/frapplive/Frapp/issues/9423)). After a deploy the server answers with the new build, and Next then loads the whole app again to show it, on the member's press. So the shell draws its own pages from one table, [`page-views.tsx`](../../../apps/web/frapp/shell/page-views.tsx), and fetches their code while the app is idle, before a later deploy can take it away. A new page joins that table as well as getting its route file, which serves the address when it is opened from outside. An old address goes on by the server's own rules, read in the app too ([`moved-addresses.ts`](../../../apps/web/frapp/shell/moved-addresses.ts)). Links and the router come from `@repo/ui/web/page-move`, never from Next: a lint rule holds that, and a test that every route is in the table.

The parameter names live in [`@repo/validation` `web-addresses.ts`](../../../packages/validation/src/web-addresses.ts): the web's own names (`EVENT_PARAM`, `TASKS_TASK_PARAM` and the rest) are read from it, and the phone reads it ([#6050](https://github.com/frapplive/Frapp/issues/6050); [`../mobile/navigation.md` § Deep links](../mobile/navigation.md#deep-links)).

### Coming back to a page

Going back to a page finds it as it was left: its view, month, filters, search, what is unfolded, and where it was scrolled, a PDF at its page and zoom (Paul, 2026-12-22, [#8644](https://github.com/frapplive/Frapp/issues/8644)).

- **The page under what is open is never left,** so closing shows it exactly as it was, typing included. One under several that were opened on top of it is drawn again from what it kept.
- **A sidebar row opens its place at the address it was left at,** so an open folder is still open. It opens the place, never what was read over it. Pressing the row of the place you are on goes to the place itself, as a phone's tab does; its view and filters stay.
- **A link says what it wants.** A day, a view, a list or an order in an address wins over what was kept, each time the link is followed, and a list it names shows whole. Coming back to that same address (Back, a row, closing what was over it) finds the page as it was left instead.
- **Files that were picked are kept too,** for the folder or album they were picked for, until they are sent or discarded. Once sent they go on uploading wherever the member goes, and a toast there says what didn't go up, with Try again.
- **A save goes on when its form is left,** by its X too, which asks about nothing while it is being saved. If it fails, a toast wherever the member is says so, with Try again where that could work, and the form opens again on what was typed ([`useSaveFailure`](../../../packages/hooks/src/use-failure-line.ts)).
- **Kept in memory, for this tab.** A reload keeps only the address and what was under it. Signing out, another account or another chapter drops all of it. While picked files aren't uploaded, closing or reloading the tab, signing out and switching chapters each ask first.

A new page keeps its state with `useKeptView` ([`kept-view.ts`](../../../packages/hooks/src/kept-view.ts), the phone's too) and its scroll with `keep`, on web's `PaneBody` or the phone's `Screen` (a record's `PaneBody` needs none: it opens at its top, and where it was left once gone back to; one that puts itself back, as a PDF does by its page, uses `useLeftAt`); where each place was left is [`kept-places.ts`](../../../apps/web/frapp/shell/kept-places.ts).

### The table

[`every-page-has-an-address.spec.ts`](../../../apps/web/frapp/shell/every-page-has-an-address.spec.ts) fails for a dashboard route missing from `web-addresses.ts`, and for a row of it, or a parameter in its Address cell, missing here.
It can't see a parameter a page reads without listing it there, so each family's PR adds its own.

| Address | What opens, and how it moves | Phone screen |
| --- | --- | --- |
| `/chat?channel=&thread=&message=&responses=&pane=&item=` | A conversation is the page, or opens over one where the press says so. A pick, a DM or a thread pushes. A bare `/chat` has its landing conversation written in place. `message=` is a search jump: it opens in the middle with the page it was pressed on at the side, and is replaced away once it lands or is found unreachable; one in the open conversation moves nothing with the search beside it, and is a step from a pane over it, so Back is the pane again. With `thread=` it names a reply in that thread (#4975). `responses=<message id>` is everyone's answers to a form, for who posted it: in the middle, with the conversation at the side. `pane=` is what is open beside the conversation: `search`, `pinned`, `details`, `members`, `meeting`, or a form (`poll`, `event`, `find_time`, `task`, `form`, `schedule`, `suggested-task`). `item=` is which one: `links` or `members` in the details, else the message or card the form is from. From the details or a thread it is a step, and every way out of it goes back to them. A search gone back to has its words and results; after a reload it is open and empty. Members that a channel keeps open is remembered, not addressed. | `/chat-thread` (`channelId`, `threadRootId`, `focusMessageId`); bare: Chat home |
| `/messages?channel=&thread=&message=&responses=&pane=&item=&others=&request=` | As on `/chat`. A group between chapters has no threads. A link that names the wrong kind of conversation is replaced with the other path. Over New message, `others=all` lists the other chapters an officer can write to and `others=<chapter id>` is one of them; each pushes. `request=all` lists the requests from other chapters that wait, and `request=<id>` is one of them, or one the member sent; one accepted since opens its conversation in its place. | `/chat-thread` (`channelId`); bare: Messages |
| `/documents?folder=&document=&access=&type=&panel=&view=&class=` | `folder=` is a folder (a space is No folder), and each one opened pushes. `type=minutes` is every meeting, `view=backwork` every class, and `class=` one of them by its code (`MATH 2010`). `document=` is a file, in the middle: opening pushes, and its previous and next replace. Beside `view=backwork` it is a Backwork file, in the same viewer. These open at the side of any page: `access=` (Permissions), `panel=upload` or `new=1` (Upload), `panel=import`, `panel=drive` (Google Drive settings) and `new=minutes` (New minutes). `panel=drive-access`, who would lose and get access in Drive, is in the middle with those settings at the side. One the member can't open stays on the page under it. | Documents; a Backwork file opens Backwork |
| `/events?day=&event=&edit=&hours=&excuse=&attend=&tab=&part=&minutes=&meeting=&task=&view=&whose=&posting=&duplicate=&suggestion=&item=&ask=&who=&council=` | `day=` is the picked day, replaced as days are picked; today has none. `view=tasks` is the Tasks page and `whose=` its list. **At the side:** `event=`, `council=` (a council's event), `task=`, `posting=` (a task up for grabs), and a task's or a posting's `edit=1`, where `who=1` opens the people picker. `new=task` is New task. Another one pressed in the list takes its place, and Up and Down step through the list. **In the middle:** an event's `edit=1`, `new=1` (New event, `day=` its day), and `minutes=`, the minutes' editor. A form is filled in from another by `duplicate=`, `suggestion=` (This time last year's, and the form leaves once that is decided) or `ask=` (what Frapp Intelligence drafted). With `minutes=` a new task or event is filled in from those minutes, by `suggestion=` or `item=` (a line of theirs, by its place), and opens at their side. `part=` is a part of an event's minutes, pushed in the event's own pane, and `tab=` the tab of an event with none, replaced. `excuse=1` and `attend=1` (an older link, to People) are one-shot. Old: `hours=` opens its day, and `meeting=` goes to `/meetings/<id>`. | `/event-details` (`id`, `excuse`), `/calendar-day` (`day`), Events |
| `/activity?view=&task=&group=&posting=&item=&review=&extension=` | Old address, as `/tasks` is: opens Calendar's Tasks view, or the task, posting or New task it names (`WEB_FLIP_MAP` in [`flip-map.js`](../../../apps/web/frapp/flip-map.js)) | `/tasks` (`task`), `/activity` (`review`) |
| `/members?tab=&member=&points=&sort=&office=&asks=` | `tab=` is a list (`new`, `alumni`, `all`, `invited`), replaced as it is picked. `member=<user id>` is that member's card: a press opens it over the page and moves no address, and a link opens it over the Directory. With `points=1` it is their points, at the side. `office=` is one office's officers, in the list sorted by office, pushed. `sort=` replaces. `new=1` is Invite, over any page. `asks=actives` is one-shot: the members whole and at their top, which who asked to join a council is over (#9332). A member the roster lacks, or may not show, is said and replaced away. | `/member` (`userId`), `/directory` (`sort`) |
| `/photos?album=&panel=&photo=` | `album=<id>` is an album, a level of Photos or, from another page, in the middle over it. `panel=add` is its Add photos, in the album's pane; a reload reopens it empty. `photo=<id>` is the photo open over the album: opening pushes, stepping replaces, so Back closes only the photo. An album that is gone, or no longer theirs to see, is said and replaced away. | `/photo-album` (`id`), Photos |
| `/rush?view=&prospect=&vote=&code=&form=` | `view=` is who the page was asked to show (`joined`, `closed`, `unowned`, `follow-up`), Summary (`summary`), Sign-ups (`signups`) or Bounties (`bounties`), pushed; Board or List is remembered, not addressed. `prospect=<id>` opens at the side, and another from the board takes its place. `code=<id>` is a sign-up code at the side (`main` is the link with no code), and `form=1` the sign-up form in the middle. `vote=<id>` is a bid vote, alone in the middle, for a voter with no Recruitment too. One that is gone, or isn't the viewer's to see, says so in its own pane. | `/rush-prospect` (`candidateId`), `/bid-vote` (`vote`), Recruitment |
| `/profile?open=&entry=&field=` | Your Profile, at the side of any page, or of the Directory from a link. `open=` is Points, Hours or Edit profile (`edit`), `entry=` one of your service entries and `field=` the form of one of your chapter's own fields or of your `nickname`, each pushed inside its pane. `open=service&new=1` is Log hours, over any page. | You |
| `/preferences?section=` | Old address: opens the Settings window, and a sign-in's return on the page that finishes it (`WEB_FLIP_MAP`) | Preferences |
| `/settings?tab=&page=&channel=&tool=&tier=&role=&group=&groups=&from=&class=&field=&member=&focus=` | The window's list. Its pages are `/settings/<page>` and `/settings/chapter/<page>`, and what one of them opens inside it is a step, `view=` and `item=`, pushed: a role, a channel's settings (`/settings/chapter/chat?view=channel&item=<id>`), a pledge class. The parameters named here are old links', each sent on to its page. | `/channel-settings` (`channelId`, `focus`) for a channel (#6553), `/role` (`roleId`), `/role-tier` (`tierId`); bare: Chapter settings. Any other page stays in the browser |
| `/settings/<page>?tab=&view=&item=`, `/settings/appearance`, `/settings/chapter`, `/settings/chapter/<page>` | A page of the window: a member's own, or one of the chapter's. `/settings/chapter` is the list at the chapter's pages. `tab=` is a tab of the page. | Web only |
| `/ask` | Old address: goes to Messages on the web and opens Frapp Intelligence on the phone. A thread has no address (above) | Frapp Intelligence |
| `/suggestions?view=&suggestion=&edit=&panel=` | The suggestions board (#8869), over the page it was opened from, as no row of the sidebar is its own: `view=` is `new`, `yours` or, for Frapp's team, `unanswered`, replaced as it changes; the bare address is the view the board opens on. At the side: `suggestion=<id>`, its `edit=1`, and `panel=new`, New suggestion, where a suggestion like it opens in the same pane with an arrow back to what was typed. One that was merged is replaced with the one it went into. | Suggestions, and one suggestion's own screen |
| `/whats-new` | Path only. Alone in the middle, with an arrow back | What's new |
| `/setup` | Path only. First steps, a place while there are some left | Setup |
| `/meetings/<id>?part=`, `/meetings/<id>/notes`, `/meetings/<id>/transcript` | A meeting's minutes, in the middle; from a link, alone with an arrow to Resources' Minutes. `part=` is a part of them, pushed in the same pane. `/transcript` is the transcript on its own, so the minutes can stand beside it. `/notes` is the meeting's page, whose start card holds the notes. Minutes still a draft go on to their editor, `/events?minutes=<id>`. | Web only |
| `/service-review` | The service hours waiting for an approver, at the side of any page, or of Chat from a link | Web only; a page of Settings there |
| `/channel-reports?channel=` | A channel's reports, at the side of its conversation | Web only; a page of Settings there |
| `/backwork?panel=`, `/backwork/upload?department=&number=&file=` | `/backwork` is an old address: it opens Resources' Backwork, `panel=cleanup` there and `panel=upload` at `/backwork/upload`, Add to Backwork, which is a page with an arrow to where it was opened from. `department=&number=` is the class it was opened from, filled in, and `file=` the file open on it | Web only |
| `/affiliations` | An old address: it opens Chapter profile | Web only |
| `/chapters?chapter=&view=` | A council's Chapters: `chapter=<id>` is that chapter at the side, and an event opened from it takes the same pane. `view=officers` is who to write to in each chapter (#8921), pushed, so Back returns to the chapters. | `/council-chapter` (`chapter`), a council's Chapters (`view`) |
| `/recruitment?candidate=&chapter=&season=&form=&view=` | A council's Recruitment (#8788): `candidate=<id>` or `chapter=<id>` opens at the side, and each opens the other in the same pane with an arrow back. `season=<name>` is the season, once one is picked by name. `view=chapters` is the same people by chapter, pushed, so Back returns to the candidates. `form=1` is the council's own sign-up form (#8802), alone in the middle. | `/council-candidate` (`candidate`), `/council-recruitment-chapter` (`chapter`), `/council-form` (`form`), a council's Recruitment (`view`) |
| `/council-events?council-event=&chapter=&edit=&day=` | A council's Calendar (#8909). `council-event=<id>` is the event at the side, and `chapter=<id>` one chapter at it, in the same pane. In the middle: `edit=1`, its Edit, and `new=1`, New event, with `day=` its day. The same event in a chapter's own Frapp is `/events?council=<id>`. | `/council-event` (`event`), `/council-event-chapter`, `/council-event-new`, Calendar |
| `/event-code/<key>` | The code a council event's people scan, full screen for a projector (#8909). Public and outside the shell: the key is the whole of its access. | Web only |
| `/check-in?council=&t=` | What that code opens (#8909): `council=<event id>`, and `t=` the code scanned, traded at once for a pass. Public, for people with no account. An old `/check-in?event=` still goes to that event. | The phone's own check-in |

A route kept only to send old links on (`/tasks`, `/points`, `/billing`, `/chat-admin` and the rest) never draws, so it has no row; it keeps the parameters it forwards.

### The phone

`web-addresses.ts` maps each web address to its phone screen and the phone's parameter names.
The phone reads it in three places: a link tapped inside a message and the `+native-intent` handler for a link another app hands over (both since [#6050](https://github.com/frapplive/Frapp/issues/6050)), and a tapped push for a channel, an event, a prospect, or a task's review or request for more time ([#6191](https://github.com/frapplive/Frapp/issues/6191)); [`../mobile/navigation.md` § Deep links](../mobile/navigation.md#deep-links) owns how.
One reader is still to come: Copy link on the phone's records ([#6186](https://github.com/frapplive/Frapp/issues/6186)).

A page whose row has a phone screen is one the app claims, so its links open the app; [`../mobile/navigation.md` § Deep links](../mobile/navigation.md#deep-links) says which stay in the browser. Web-only pages are never claimed.

Each row also names the new-look phone screen (`frapp`, under `/x`) its record addresses open ([#7609](https://github.com/frapplive/Frapp/issues/7609)), read by `frappAddressFor` when a link, a card or a pill is tapped in the new chat: a document (`/x/resource-file`), a place in Resources (`/x/resources`), minutes (`/x/minutes`), an event, a task, a member, a prospect, an album (`/x/photo-album`, #7694), a conversation and a thread. Each is pushed over the chat, so Back returns to it. A row's `ids` are its parameters that name one record, and each has a `frapp` screen or a reason in `frappMissing` (`web-addresses.spec.ts` fails otherwise): Settings' ids stay web pages, since new-look Settings opens by its own page key, except one channel's settings (`channel`), which opens that channel's details (`/x/channel-details`, #6450). Unlike today's table, a new-look screen never drops a parameter of its page that it doesn't name (one the page doesn't own, such as `utm_source`, is ignored), so an event's editor, a day or the hours stay on the dashboard page.

## Gating & routing semantics
- The shell reads module state from `enabled_modules` on the member's chapter read, never from the org config, because that endpoint needs `chapter-config:view`: for every role below President it errored and the gate failed open for good.
- While the module read is in flight nothing is gated, so no row flashes out; once it has failed, module rows hide.
- A module toggle writes the new `enabled_modules` into the cached chapter payload as well as the config cache, so the sidebar, the slash commands and the Vote on poll cards change at once.
- A member is sent to `/no-access` only once the permissions read has answered with an empty set, never while it loads or after it failed with nothing cached, and only when this is their only chapter, because `/no-access` has no chapter switcher.
- A visit with no session goes to `/sign-in` with its address in `redirectTo`, an address the app has no page for included. An invite link and the pages in `apps/web/lib/auth/open-pages.ts` open signed out. A page the browser draws from its own cache follows the same rule.
- Signing out in one tab takes the others to `/sign-in`. A page that opens signed out stays, and drops what it drew for the account.
- A `redirectTo` or `next` must start with `/` or it falls back. This open-redirect guard is applied in the proxy, again in `resolveRedirectPath`, and again in the OAuth callback.
- A refused or failed account link returns to Account with `linkError`, never to `/sign-in`, which would bounce a signed-in member straight back without saying why.

## Responsive contract
- Navigation is never duplicated into a separate mobile list. The drawer renders the same sidebar, so every row's permission and module gates reach it.
- A page beside chat lays out by its own width: its breakpoints are container queries on the page, not viewport breakpoints, because a window breakpoint draws the wide layout in a narrow pane. Viewport breakpoints stay for what follows the window: the shell, dialogs and sheets.

## Surviving data contracts
- Mutations default to `networkMode: "always"`, which is load-bearing. TanStack's default `"online"` pauses an offline mutation, so `await mutateAsync()` never settles, the error toast never fires and `isPending` latches; `"offlineFirst"` still pauses on the first failure. Queueless writes are meant to fail offline, not queue.
- Accepted residual: a tab hidden during a retry backoff pauses until it is refocused, then settles.
- The chat message cache uses `staleTime: Infinity`, because realtime, not polling, keeps it fresh.
- Mutations are pessimistic by default. Service approve and reject must stay pessimistic whatever the default becomes, because they are irreversible and the UI cannot roll back a state it rendered.
- The slash palette fails closed: while the module read loads, fails or can't run offline, it shows that state, never the unfiltered catalog. A module-backed command typed in full is refused the same way, and the text stays in the composer.
- On reconnect the client subscribes first, then backfills, relying on the one idempotent per-channel merge keyed by `client_message_id` to drop the overlap.
- The chat composer is never disabled offline. `sendMessage` writes to the outbox before it touches the network, so gating it would defeat the queue.
- Unread and mention counts come from `GET /v1/channels/unread` through `useChannelUnreadCounts()`, never re-derived on the client.
- Every draft and outbox row is keyed on the member who wrote it, so a shared browser cannot show one member's draft to another or send one member's queue under another's token.
- Live surfaces subscribe to a private broadcast change-ping that carries no row data and only invalidates queries, never to `postgres_changes`, because those tables are API-enforced and publishing them would move the enforcing layer into RLS.
- A colour token the theme engine writes is stored as a complete hex value and read as a bare `var()`, never wrapped in `hsl()`, which turns the value invalid and the chapter's branding silently does not paint.
- Both clients read the stored theme palette by allow-list, and those allow-lists are load-bearing: rows saved before the legacy engine was deleted still hold its dead keys.
- A no-chapter state is not gated on the chapter store's `hasHydrated`. That was tried and reverted: the flag can stay false for a whole session (storage that throws, corrupt JSON, a quota failure), leaving a permanent skeleton for exactly the members with no chapter.
