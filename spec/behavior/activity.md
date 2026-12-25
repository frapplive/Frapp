# Activity rules

The Activity page is gone: since 2026-12-17 its addresses open Calendar's Tasks view on web and the phone. Its API stays, for store phone builds up to 0.20.0 and for a few live screens. This page holds what someone changing that API has to know. The code and its tests are the record of everything else. The old text is in Git history at `c731e38`.

## What the read returns
- `GET /v1/activity` is still read by Resources' Minutes, and by every installed phone build that has the page, so its shape is a contract: add fields, never rename or drop them.
- The rows installed builds can't draw (`minutes`, `extensions`) are sent only to a client that asks for them, because an older build would count them in its badge and never show them.
- The `archive`, `layout` and card routes are empty answers, kept only so that older builds don't fail on a 404. Delete `archive` and `layout` once production's minimum mobile version is above 0.19.0, and the card routes once it is above 0.20.0, because builds up to 0.20.0 still read the card's switch in Settings.

## Rules
- The read owns no records. Each row comes from its own module under that module's rule for who may see it, so a module the chapter turned off adds nothing.
- A part that failed is named in `unavailable`, because an empty list would read as "nothing to do".

## On now
- `GET /v1/activity/now` serves an event from when its check-in opens, because store builds offer Check in from it. The apps show it only from its start, so nothing says an event is on before it is. It ends at the event's end, not after check-in's grace.
- The row offers no Check in, because taking attendance is the organizer's job (Paul, 2026-12-21).

## Needs you
- It is notes on both apps ([#9142](https://github.com/frapplive/Frapp/issues/9142)): two on the phone's Chapter tab with the rest a page behind them, and three over the channels in web's sidebar. A task and a due reminder have a box to tick; what somebody else asks for has none, so it opens.
- `GET /v1/activity/needs-you` serves what chat asks, the council invites waiting on the chapter, the requests waiting on a council, the council's jobs the chapter hasn't matched, what the chapter's plan needs from an officer, and the running vote on bids while the member has names in it to answer (#7674). Tasks are left out, because both apps already hold them.
- A council's invite shows only to members who can answer it (`chapter-config:manage`), since it is the chapter's to answer. It has no Hide, so it stays until someone joins or declines. A council pending approval's doesn't show. In a council, a chapter's request to join shows the same way to members with `council:chapters_manage`. Either row opens the question itself, and Not now leaves it waiting.
- The council's jobs a chapter hasn't matched a role to show in one row, to members with `chapter-config:manage`, once the chapter is in an approved council ([`council-officers.md`](council-officers.md#which-role-does-a-job)). It has no Hide, and leaves when every job has an answer, "We don't have this" included.
- The plan's row shows only to who can open Plan and billing, and leaves once the card is added or the plan is kept, or once the chapter is chat only. It says until when it is free, or how many days are left once a card declined. It has no Hide, because the chapter loses everything but chat if nobody acts ([`billing.md` § Reminders](billing.md#reminders)).
- The apps add a council event that asks for a role nobody fills, from the events they already hold, for members who can choose someone ([`council-events.md` § In a chapter](council-events.md#in-a-chapter)). It has no Hide either, and leaves when the role is filled or the event is over.
- A card with no closing time asks for 14 days. Nothing ends such a card, so every old poll a member skipped would stay for good.
- Hide is a snooze of 90 days. The card stays open in its channel, so hiding answers nothing. The vote has no Hide: it leaves once the member has answered or voting closes.
- The read fails whole, unlike the rest of this page's reads. The app keeps the list it has, because half a list would read as answered. Only the vote may be missing: when it can't be read it is left out and reported, so it never takes the chat asks down with it.

## Standing
- The semester's start is the rollover's ([`semester-rollover.md` § Historical Data](semester-rollover.md#historical-data)). If it can't be read, the parts that need it fail, because a total for all time would look like this semester's.
- Its study part counts what the member owes ([`study-hours.md`](study-hours.md#who-owes-hours)), not a goal.

### Required events
- Who an event holds is the absence sweep's own rule, read in one place for both the count in Standing and Calendar's Required filter, so they can't disagree about one event.
- An event isn't a miss while the member's excuse waits on a decision, however long ago it ended.
- Once check-in has closed with no mark, it is a miss at once, before the sweep writes the ABSENT row.
- Events from before the member joined never count against them.

## Recap
- The client sends where the week begins and ends, because a week with a clock change isn't seven times 24 hours.
- The Sunday recap push still goes out, though no screen draws the recap now. It is sent between 9 AM and noon in each member's own zone. That window is written twice, in the push service and in the SQL that wakes the API (`morning_work_pending`), and the two must change together.
- A claim row per chapter, member and week is what stops a second push, because every API replica runs the sweep.

## Goals
- Goals are for points and service hours. Study hours are set person by person instead ([`study-hours.md`](study-hours.md#who-owes-hours)); the read still sends an empty study goal, and setting one is refused, for phone builds up to 0.20.0.
- A role can be set apart with no number. That means its holders have no goal, not that they fall back to everyone's.
- A member with several roles set apart is held to the highest-ranked one.
- A deleted role stays in the stored list and is dropped when goals are read.

## Polls and channel access
- A poll, form, sign-up sheet or link is listed only from a channel in the caller's own channel list, their own posts included, because this read must not become a way around channel access.
- If the caller's block list can't be read, those parts fail instead of showing a blocked member's posts.

## Links
- The list of sign-up hosts exists twice, in SQL (`activity_action_links`) and in TypeScript (`signUpLinkKind`). Change both, and add a row to `packages/validation/sign-up-link-fixtures.json`, which both are tested against. A host added to the SQL alone never gets its page's name.
- A URL with a user name in it isn't gathered, because `https://calendly.com:1@evil.example/` opens the host after the `@` under a trusted label.
- The database list decides what is gathered. The TypeScript list decides what the server may open, on every redirect too, and the address is checked in the connection itself, because a DNS answer can change between a check and the connection.
- A channel's own Links list keeps links marked Done and links older than 30 days, because it is a record of the channel and not a to-do list.
- Leaving out a link is for the whole chapter, so an officer who can't read the channel can still do it.
