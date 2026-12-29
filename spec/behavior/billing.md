# Billing rules

What someone changing billing, the Stripe webhook or AI spend has to know and cannot get from the code or the tests, which are the record of everything else. The old text is in Git history at `c731e38`.

A line marked *(untested)* is built but no test pins it.

## What a chapter pays

Paul's picks of 2026-12-22 and 2026-12-23 (#8877). The price and the offer are in [`positioning.md` § Paid tier](../product/positioning.md#paid-tier-frapp-pro).

- Every chapter carries its own terms from the moment it starts: `billing_start`, its `founding_number` and the date it is active until, `current_period_end`. Stripe holds that date and Frapp keeps a copy (Paul, 2026-12-23): credit moves it out, and nothing else in Frapp decides it. No switch in the code decides billing for every chapter at once, and who gets updates first (the beta ring) has nothing to do with it.
- The first 25 chapters are founding ones, free through August 31, 2027. A later chapter gets 30 days. Neither gives a card to start.
- The database hands out the founding numbers as a chapter is inserted, one start at a time, because two chapters reading "24 so far" at once would both be number 25. A start that fails gives its number back.
- The App Review demo chapter and the deploy walk's chapter are `on_us`: not charged, no date, and no founding number used up.
- Before the first paid invoice, or a public pricing page, Vercel moves to its paid plan: the free plan is for non-commercial use only. That purchase is Paul's.
- Every chapter that isn't `on_us` has a real Stripe subscription from the start, with no card, active until its date (Paul, 2026-12-23). With a card, Stripe charges on that date. With none it pauses, and no bill builds up.
- Credit moves the subscription's date, whether the chapter has paid yet or not. Stripe takes a date up to two years from today, and refuses to move one that is paused.
- Members never see Stripe's word for free days, `trialing`. It is stored as `active`: every gate and every shipped app reads that as "everything works".

## What a council pays

Paul's picks of 2026-12-23 (#8877). The price is in [`positioning.md` § Paid tier](../product/positioning.md#paid-tier-frapp-pro).

- A council that runs recruitment is on Frapp Council. One that doesn't is on Frapp Pro, at a chapter's price.
- Its 30 days start when Frapp approves it, not when it signs up, so the wait costs it none of them. The first council, at RPI, is free through August 31, 2027.
- It uses up no founding number.
- When it isn't paying it is chat only too, as below. Its recruitment, events and school page can be read and not changed. Its approval and its chapters stay open, so a chapter is never left waiting on it.
- Its Treasurer or VP Finance can see and pay for the plan, and hears about it first.

## When a chapter isn't paying

- It keeps chat, and can read everything else and change none of it (Paul, 2026-12-23). Chat takes in photos, polls, channels, inviting people, and who holds which role, so a new officer can take over and pay. What still works, and why: [`api-architecture.md` § Subscription enforcement](../../docs/guides/api-architecture.md#subscription-enforcement-chapterguard).
- Whatever the plan's state, a member can take their own things away: a message, an album photo, a saved Ask chat. Turning Frapp Intelligence off stays open too. An officer taking away what someone else added is a change like any other, so it waits.
- It can still answer a council's invite, cancel its own ask, leave a council, and answer and choose who goes to a council's event. It can't ask a council in or change its school.
- What a member can no longer finish is read, not lost: their own draft minutes read under the event, marked Draft.
- A declined card gets three days (Paul, 2026-12-23), and so does a founding chapter whose free time ends with no card. A later chapter had 30 days with the end in sight, so it gets none.
- The API decides with its own clock and tells the apps (`chat_only`), so a phone with a wrong clock can't lock a chapter or unlock one.
- Recording and Frapp Intelligence cost money for each use, so they stop with the rest. Indexing for Ask keeps up, because a chapter that comes back would otherwise find its answers out of date.

## Canceling, half off and summer off

Paul's picks of 2026-12-23 (#8877). $390 a year covers all twelve months. A monthly chapter pays all year, or takes the summer off.

- Canceling is one screen in Frapp, and it ends in one press. The reason is optional, and there is at most one offer, beside a cancel button of the same size. New York and California allow an offer there only while it neither blocks nor slows the cancel, so never add a step before it.
- A canceled plan runs until what is paid for, or free, runs out, and until then one press keeps it. One with nothing left paid for ends at once: a chapter that owes, or one on its summer off. What it owed is voided, because Stripe would go on trying the card.
- The offer is half off the next month, for a monthly chapter that has paid before, once every 12 months. While the summer off is open, that is the offer instead.
- Half off is an amount in Stripe and not a percent, so a chapter that then goes yearly saves $19.50 and not half a year.
- A summer off runs from the first charge in June to August 1. It opens once May is paid for, so taking it only moves the next charge and never refunds one. It is chat only from that June day, not from when it is taken.
- It is Stripe's own next charge date, moved to August 1, and not Stripe's Pause. A paused subscription can't take credit, waits for somebody to resume it, and is what an unpaid chapter looks like. Stripe has no word for the June day, so it is a note on the subscription (`summer_off_from`).
- A chapter that goes yearly during it has no summer off any more, because the year covers every month.
- Undoing it before it begins costs nothing. Coming back during it is charged that day, so the officer agrees to the amount first. If the card is declined, the summer off goes on and nothing is owed.
- Each change is decided on what Stripe says at that moment, not on the copy, so two officers pressing at once can't take an offer twice.
- "Missing something" is emailed to the team with what the officer typed, also when they take the offer instead. The sweep tries again for a week if the email fails, and a failure never stops the cancel.
- The president and the treasurer hear once in May that the summer off is open, and the whole exec board a week before August 1. A chapter that left hears once, on August 15, by email only: Apple allows no push that advertises. The law wants a postal address in an email like that, so it isn't sent until `FRAPP_POSTAL_ADDRESS` is set.

## Free months

Paul's picks of 2026-12-23 (#8877). A chapter shares its link, and when the chapter that came by it is up and running, both get two free months.

- What counts as up and running is private (Paul, 2026-12-23: "Keep the exact usage rules hidden please"). It is the setting `FREE_MONTHS_RULE`, and its numbers go in no code, test, issue, pull request or screen: those say "up and running" and nothing more. While it is unset the links are still kept, and nobody gets months until it is set.
- For chapters only. A council, or a chapter that is `on_us`, has no link and earns none.
- The link (`/from/<slug>`) is kept in the browser for 30 days, because signing up takes a trip through sign-in and often another day. It counts once, for the next chapter started there. A link that names no chapter is ignored, so an old one never stops anyone starting.
- Each chapter's months are one `plan_credits` row with its reason. The row is the record, and Stripe's date is what counts: the sweep moves it once for each row and writes the row's number on the subscription, so a try that stopped halfway is finished and not repeated.
- A chapter that isn't paying gets a new subscription, because Stripe moves no date on one that is paused, unpaid or over. Everything is back until its date. What it owed is voided. One that had canceled is never charged: its new subscription ends on that date by itself.
- Months given during a summer off start when it ends. Coming back early then costs nothing and starts them that day.
- A date more than two years out is refused by Stripe, so those months wait and the sweep tries again.
- The president and the treasurer get one push when the months land.

## Reminders

- They go to the president and the treasurer, and to the rest of the exec board once a week is left. Each is one push and one email. The same thing stands in Needs you for officers until somebody acts, except what only says a charge is coming.
- When each goes out is `billing-reminders.ts`. A yearly plan's is 30 days before it renews, because some states ask for a notice 15 to 45 days ahead.
- One is worked out from the chapter's copy of its plan each time, never put on a schedule, so a card added or a date moved ends it by itself.
- A claim row for each keeps it from going out twice, because every replica runs the sweep. It is given back when no email went, and the next hour tries again. After two days late it is dropped, and the next one speaks instead. The last one still goes until its day, because nothing speaks after it.
- They go out by day in New York, so nobody hears about money at night. A declined card and an ended plan are the two that go at once, because three days are already running.
- The row in Needs you leaves when chat only begins. From then the page itself says so, and Plan and billing says how to come back.
- Every subscription is read back from Stripe before the day's reminders, so one missed webhook can't tell a chapter that paid that it didn't. That check also collects from a card that was added while Frapp wasn't told.
- The phone's row and push carry dates only, never a price or a way to pay, because App Review was told that the app takes no payment. The email has the link.

## The chapter subscription

- One Price, one line item, `quantity: 1`. A per-seat or tiered Price would always bill its first tier against a quantity of 1.
- A sweep opens the subscription a chapter starts with, not the request that makes the chapter, so a chapter can start while Stripe is down. Anything on Plan and billing that needs it opens it first. Both can run at once, so the customer and the subscription are made under a key per chapter, and Stripe answers the second with the first one.
- Stripe charges at about 6 in the morning in New York, not at midnight. It renews at the same UTC time all year, so a midnight start would fall on the day before once the clocks change.
- `first_charge_pending` is true from the start of a subscription until Stripe charges it the first time, a pause at the end of the free days included. It is what tells those days from credit given to a chapter that already pays, because Stripe uses the same status for both.
- Before the first charge a chapter picks monthly or yearly in Frapp, because nothing is charged. After it the switch costs money, so it happens on Stripe's page, which says how much.
- A new card pays what the chapter owes that day: one that was paused starts, and one whose card was declined pays that bill. Stripe does neither by itself, so the webhook does it when the customer's card changes. Another decline leaves the same bill open.
- The card lives on the Stripe customer, never on the subscription. Checkout saves it on the subscription, which Stripe charges first, so a card changed in the portal later would never be used; it is moved when the checkout completes, even when that event arrives late.
- Checkout is only for a chapter whose subscription ended or never finished, and it opens no free days, so canceling and coming back earns none.

## Webhook Reliability

- Stripe's webhooks are the source of truth for subscription status. Four other paths write it: the `active` a new chapter starts with, the daily check, which corrects a copy that missed an event, a change an officer makes to the plan in Frapp, and free months being added. The last three store Stripe's own answer. The sweep that opens subscriptions and the monthly or yearly pick store the plan's dates, never the status.
- Processing is at least once, on purpose. A crash after the side effects replays the event, because losing a billing event is worse than applying one twice, so every handler must be safe to run again.
- A delivery that finds the event already being processed gets a 503, never an ack. An ack would tell Stripe it was delivered while the first attempt can still fail, and nothing would retry it.
- The event-id claim and the `last_stripe_webhook_at` ordering mark are two separate guards. The mark lets a same-second event through on purpose, so it cannot remove duplicates.
- The claim on an event id is one statement, because a read followed by a write would let two deliveries both run *(untested: the test runs them one after the other)*.
- Status changes are written only through the `apply_subscription_webhook` RPC, because its staleness check and its write are one `UPDATE`. A read followed by a write lets two deliveries both win.
- `invoice.paid` may lift only `past_due` and `incomplete`, decided against the live row, so a payment that races a cancellation cannot un-cancel the chapter. The one exception is a canceled chapter whose paid subscription Stripe says is live: it came back through a checkout whose own event is still on its way.
- Always send `past_due_since` when applying `past_due`, even when it looks like a repeat. The RPC keeps a running clock, and leaving the field out would skip restarting the clock after a concurrent cancel cleared it.
- A subscription event is matched by `subscription_id` first and `stripe_customer_id` second, because Stripe can deliver it before the checkout that writes the subscription id.
- Never use the customer match while the chapter's stored subscription is live. After a resubscribe, the old subscription's `deleted` event names the same customer, and following it would cancel the live one.
- Checkout leaves out a subscription or customer id the session doesn't carry, because a JSON `null` would clear the stored one.
- Ids in event metadata are checked to be UUIDs, and foreign ones are acked, because other integrations and environments share the Stripe account and a failed request would be retried for days.
- A checkout naming a chapter this database lacks is acked and reported as an error, because the only chapter a product path deletes is a council whose creation failed, so a retry can't help. If chapter deletion ever ships, decide this again.
- Accepted gap: a captured dues payment whose invoice is missing leaves only a warning in the log, with no Sentry event.

## Edge Cases

- Subscription state never blocks paying or member safety: billing routes, chat report and block, and cutting off calendar links and Google connections.
- Joining from an invite works in a chat only chapter, because inviting people counts as chat.
- A `past_due` chapter with no `past_due_since` keeps everything, so a missing date never locks a chapter out.

### Duplicate checkout: how the dedup holds (#929)

- `past_due` is refused at checkout like `active`, and sent to the Customer Portal, because the subscription is still live and a second one would bill the chapter twice. A paused subscription is `past_due` too.
- `canceled` is allowed on purpose. The Portal cannot resume a canceled subscription, so refusing would leave the chapter no way back.
- Every session opens against the chapter's stored customer, and the session is never given an email. Stripe makes a new customer for any email a session is given, which hides that it is the same chapter. The address goes on the customer instead.
- When a checkout replaces a different stored subscription, the new one is stored and the swap is logged as an error. Dropping it would hide the subscription that is now billing the chapter.

## Billing Adapter Pattern

- Application code talks to `IBillingProvider`, never to the Stripe SDK, so the provider can change without touching billing rules *(untested)*.

## Price / account consistency at boot

- A Price that is missing or inactive on the configured Stripe account stops the boot and fails `/health/ready`, because mocked tests can't see a key and a Price from two different accounts, and it would otherwise show first at a customer's checkout.
- `/health` never calls Stripe, and a passing Stripe fault never stops a boot, because a Stripe outage must not take Frapp down.

## Member Invoices (Dues)

- Dues was removed on 2026-12-18 to be rebuilt fresh (#8258, Paul). Don't build on the old invoice code or tables. The tables and their rows stay *(untested)*.
- The old invoice routes stay, answering empty or 404, only because store builds still call them. Nothing may create a new payment.
- The webhook still settles a dues payment that was already in flight. Keep that path while the rows stay, because the member's money has already moved.

## AI Usage Pricing

### Monthly allowance

- The monthly allowance is not built. Don't set its number by estimate, because it is a dollar promise. Read it off the 90th percentile of about a quarter of real usage across chapters. Until then the chapter cap stands in for it.

### Caps

- Every AI call is held against the caps at its worst-case cost before it is made, in one transaction, so two calls at once can't both take the last of a cap.
- Defaults are $50 a month for a chapter and $10 a day for a member (Paul, 2026-11-18, once one long meeting could hold about $2.70). They are guards for the beta, not prices.
- Work that caches its input is held at the cache-write rate, and settled at the cache rates (#8421, 2026-12-20).
- Indexing for Ask counts against the chapter and platform caps but no member's day, because a backfill would otherwise use up the day of whoever uploaded the file.
- A hold nobody settled keeps counting in full after it expires, because the call may have run and been billed.
- Scripted calls skip the platform cap only, because they cost nothing.
- Only error-level production issues email Paul, so the 90% alert and a platform-cap refusal must stay errors. The 50% and 75% alerts are warnings on purpose.
- Caps follow the calendar month in UTC, not the chapter's billing period (#3281).

### Abandoned and unanswered calls

- A call that fails without the provider saying what it used is charged its whole hold, marked as an estimate (decided 2026-11-12, #714). Charging zero would let a client spend without limit by closing every stream early.
- Only failures the provider answers before doing any work are free: rate limit, auth, invalid request and unsupported.
- Known gap: the Anthropic SDK retries a time-out itself, so one hold can cover three attempts (#3284).

### At-cost overage

- Charging for overage is not built, and no chapter can run up a bill. The recorded plan (2026-11-12, #714) is pending Paul: a Stripe Billing Meter fed from our ledger. It rejects invoice items, because they slip to the next month, and Stripe credit grants, because Stripe would then hold the balance. Who absorbs Stripe's fee is Paul's call.

### Member-facing UX

- A member may be told a daily or monthly limit was reached, but never sees a meter, a price or what a call cost, because that would discourage using what the chapter already pays for. Cost is for whoever manages billing *(untested)*.

### Implementation invariants

- Every provider call writes one ledger row, settled before the answer goes back, failed calls included. If the ledger write fails the call fails, so there is no unrecorded spend.
- Costs are in millionths of a dollar, because a cached read costs less than a cent and would round to zero.
- A transcription is held for the longest recording the feature takes, not the length the upload states, because that length is the uploader's word and an understated one would pass the caps.
- A meeting recording's hold is taken when its upload is confirmed, before the device deletes its copy (#8890), and its first attempt spends it. An attempt a restart cut short has spent it, so the next takes its own. A recording removed before that attempt begins keeps its hold counting in full, like any hold nobody settled.
- A transcription attempt that dies and resumes is counted twice against the caps on purpose, the safe side of the error *(untested)*.
- Spend is always computed from the ledger. Never add a stored balance column *(untested)*.
- Caps are enforced on the server only. A client never decides whether a call may go ahead *(untested)*.
- The ledger has no text column, and no client role can read it.
