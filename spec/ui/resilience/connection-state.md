# Connection state rules

What counts as offline, what a member can still do then, and the one place it is said.
`packages/validation/src/connection-state.ts` holds the states, and each app's monitor feeds it.
The old text is in Git history at `d12b766`.

## Detection Logic

- There are two inputs, the device's link and the `/health` probe. A link is not proof that the API answers, and telling a connected member "you're offline" is a claim they can disprove by opening a browser.
- Coming back needs a probe that answers, never the browser's `online` event alone, because that event says only that there is a link.
- A 429 from `/health` counts as an answer. A house behind one address can use up that limit while everyone's real requests still work.
- On the phone, `isInternetReachable === false` only asks `/health` at once. It never means offline by itself, because a house whose network blocks the phone's own check would lose check-in at the door.
- On the phone a dropped link counts only after it has lasted a few seconds and one probe has failed, because a Wi-Fi handoff reports no network for a moment.
- On the phone, nothing seen in the background is evidence. Android reports no network for an app it is holding back, and never says when that ends.
- One failed probe is asked again before it counts, because a phone still waking its radio fails one.
- `DEGRADED` counts as online for sending and for retries, because requests there are slow, not impossible.
- It comes only from failed probes. Nothing times a slow request, so don't read "Slow connection" as a measurement.
- Presence follows the link, not this state, because it rides a different service. An API outage must not make every member look offline.
- Each app has one monitor, and chat's outbox reads the same one. Two monitors have disagreed on one screen before.

## Starting on a bad network

- The web page can arrive while one of its files doesn't. None of the app runs then, so nothing in the app can retry or say so. A script inside the page itself does both (`apps/web/frapp/root/watch-start.ts`): it fetches what is missing, then puts it back into the page, which goes on from there.
- That script stops only when the app runs and every file of the page is here. The app running isn't enough, because React runs with a file missing and stops at the first thing that needs it.
- It reloads only a page that putting files back can't mend, such as one that was cut short, and never one whose app has opened, because someone may be typing in it.
- It reloads for as long as the network is the cause. With every file here it reloads twice at most, because a page that can't start would otherwise reload for good.
- What a slow or failed start says stands in the page's place, and the sidebar stays (Paul, 2026-12-25). The app's own gate says a failed check in the same place. The sidebar's rows are held while a card is up, because a row pressed with no connection trades Frapp for the browser's own error page.
- A failed check at the gate is asked again by itself on both apps, and the card stays up until one answers, because it would otherwise blink on every try.
- The desktop app's offline page asks whether the app answers before it goes there. On a bad network the computer never says it was offline, so its `online` event can't be waited for.
- A stuck start is reported once the app runs (`start-stuck`), because a stuck page has nothing to report with. The report waits until the chapter's settings say it may be sent.

## UI Indicators

- A write with a queue behind it is never blocked offline. The chat composer stays live and keeps the message, because blocking it defeats the queue. The indicator says it will go out later.
- A write with no queue refuses offline and says why, before it clears anything the member typed. This holds inside the composer too: `/points`, `/task` and `/event` have no queue.
- Never promise that a change will sync later on a screen with no queue, because offline writes there fail.

## One indicator

- One connection indicator per screen, in one place, on both apps (Paul, 2026-11-06: "same offline indicator in 3 places. similar issue with weak connection."). A screen never draws its own offline or reconnecting notice.
- What it says comes from `connectionIndicator`. The app's state wins over the open chat's, because a chat that is reconnecting or polling is only the symptom of a dead API.
- Polling is never called reconnecting, because polling still works and the word would say a live screen is broken.
- The offline sentence promises that messages will go out only while a chat is open, because nothing else has a queue.
- On the phone a chat reports its state only while it is in front. Its screen stays mounted after the member leaves, and another screen would show its promise.
- It is announced to a screen reader, not only drawn.
- On the phone it is a mark in the header, not a pill over the screen (Paul, 2026-12-15), because the pill hid a chat's title.
