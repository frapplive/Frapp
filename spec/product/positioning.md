# Positioning — chat is the spine

The chat-first product (see [`spec/README.md`](../README.md#active-work)) inverts the historical "12 modules side-by-side" model. **Chat is the magnum opus**; every other capability (events, tasks, dues, points, polls) is a *chat integration* — surfaced inline in conversation, not behind a separate nav tab. Chat is non-optional, free, and the default landing route on web (`/chat`) and mobile (chat tab).

_Changed 2026-11-24 (Paul, [#5943](https://github.com/pdcarlson/Frapp/issues/5943)): "not behind a separate nav tab" no longer holds as written. Chat is still the spine, but Activity, Calendar, Resources and Directory are places of their own, one per question: [§ Three questions](#three-questions)._

The paid tier gates the ops integrations (events with check-in, dues invoicing, points ledger, reports) and the AI features (meeting transcription/summary, Q&A over chapter content). The free tier — unlimited chat, unlimited members, unlimited chapters — is the wedge. Delivery sequencing lives in **GitHub Issues**, not a chunk roadmap; [`spec/README.md`](../README.md#active-work) is the index. This spec captures positioning, not ship state.

## Three questions

_Added 2026-11-24 (Paul, [#5943](https://github.com/pdcarlson/Frapp/issues/5943)): "The one thing I think Frapp lacks is a clear framework for what makes us unique and what we want to provide value through."_

A member opens Frapp with one of three questions, and the product has exactly one place that answers each. This is the test a screen, a nav row or a new feature is held to.

| | The question | Its one home |
| --- | --- | --- |
| **Talk** | What is being said? | The chapter's channels, always in view, and Messages |
| **Do** | What is on me, and what is happening? | Activity (the member's own) and Calendar (the chapter's) |
| **Keep** | Where is it, and who is it? | Resources (documents, minutes, backwork) and Directory |

Three rules follow from it.

- **Frapp Intelligence works across all three, and is to be what New opens.** Today it opens from its own bar on both apps, and the phone's + starts the direct actions without it; New opening it, with those actions under its field, is [#5946](https://github.com/pdcarlson/Frapp/issues/5946). A sentence becomes an event, posted minutes become suggested tasks, and a question is answered from the chapter's records. That connection is what a group chat, a calendar and a shared drive kept side by side cannot do, and it is why the three live in one app. Scope and non-goals: [`spec/behavior/ai.md`](../behavior/ai.md).
- **Standing is never a destination.** Points, hours and attendance are facts about a person. They are shown on the person (their profile, the directory) and on the event or task that earned them, and officers manage them in Chapter settings. They are not pages a member visits.
- **A feature that answers none of the three for a member in an ordinary week is officer setup or dead weight.** Setup lives in Chapter settings; dead weight is deleted, not kept in case.

Each question has one home, so two screens never list the same thing for the same person: a task is on the member's Activity, an event is on the Calendar, a file is in Resources. Where the apps still disagree with this (the Tasks, Points, Service hours and Study hours pages; the web shell's separate nav and channel columns; the Meetings page folded into Resources in #5949) the difference is tracked work under #5943, not a second design.

Chat is still the spine: the channels are to be the one thing on screen at all times, and events, tasks and polls still arrive in conversation as cards. What changed on 2026-11-24 is the claim, in the first paragraph and in [§ Pick one thing to be perfect at](#pick-one-thing-to-be-perfect-at--chat), that every other capability is surfaced only in conversation and never behind a place of its own. Activity, Calendar, Resources and Directory are places, one per question.

**AI features are anchored on authoritative content first.** Meeting minutes, uploaded documents and structured chapter data are the chapter's records. Chat in chapter channels is also read, announcements included, for members who agreed to it, and always cited as chat; the model is told what each source is (an officer's announcement, a reply, a posted record) and weighs it. Direct messages never are. _(Changed 2026-11-16, #4915: this sentence called announcements official sources that outrank everything else.)_ See [`spec/behavior/ai.md`](../behavior/ai.md) for scope and non-goals.

> **Changed 2026-11-11 (Paul, [ADR-28](../architecture/adr/adr-28.md) decision 5).** This paragraph used to say the corpus was "not the general channels", as "an intentional product call: smaller AI that's reliably right, instead of bigger AI that's frequently embarrassing". Paul reversed it because chat carries much of a chapter's context. Product, landing and store copy must no longer promise that channel messages are never read by AI.

## Audience

Signet targets **normal chapters across the full Greek spectrum** — IFC, NPC, NPHC, MGC, professional, service, honor, and pre-charter colonies. Customization is the product because every chapter runs differently: vocabulary, roles, dues structure, and modules all vary by organization.

## Pick one thing to be perfect at — chat

Chat is the one thing Frapp has to be best at, and "does this make chat better?" is asked of every change that touches it. Mobile lands on chat, and web lands on the member's last channel. Events, tasks and dues arrive in conversation as cards.

_Changed 2026-11-24 (Paul, [#5943](https://github.com/pdcarlson/Frapp/issues/5943)): until then this section said every UX decision routes through that one question, and that ops "exist primarily as inline chat artifacts, not as separate destinations". The test for a screen or a feature is now [§ Three questions](#three-questions), under which a task also lives on the member's Activity and an event on the Calendar. It also said web's home is a chat catch-up; web lands on the last channel ([`surfaces.md`](surfaces.md))._

## Free tier (the wedge)

This and the 14-day trial below are what billing does today. Paul replaced both on 2026-12-23: a chapter that isn't paying keeps chat with everything else read only, and a new chapter after the first 25 gets 30 days of everything with no card. The marketing site says so, and [#8877](https://github.com/frapplive/Frapp/issues/8877) builds it.

The free tier is a real, ungated product, not a teaser:

- **Unlimited chat, unlimited members, unlimited chapters. No credit card.** Anyone can sign up, create a chapter, invite members, and chat without ever touching Stripe.
- Drives adoption among casual chapters who currently use GroupMe.
- Always-on free modules: chat, members (directory + invites), announcements, audit log, chapter settings.

## Paid tier (Chapter Pro)

A per-chapter monthly subscription unlocks the ops integrations and AI:

- **$39 per chapter / month, USD, flat, with Frapp Intelligence included** (Paul, 2026-12-22; it was $149). One price for the chapter regardless of member count: no per-seat component and no quantity tiers. A year is $390, which is ten months' price for all twelve; a chapter that pays by the month can take June and July off, pays nothing for them, and keeps chat with the rest read only until August 1 (Paul, 2026-12-23). Use of Frapp Intelligence past the everyday amount is an optional top-up, whose price isn't set.
- **The first 25 chapters are free until August 31, 2027**, then pay the same. **A chapter after them gets 30 days of everything with no card**, then pays or keeps chat with the rest read only (Paul, 2026-12-23).
- The marketing site states all of this, so a change here changes it there too: the prices and the free date are in [`lib/site.ts`](../../apps/landing/lib/site.ts), and the 30 days, the summer off and what a chapter keeps are in [`components/pricing/`](../../apps/landing/components/pricing/). Billing doesn't charge this way yet: the free period, the 30 days, the yearly price, a summer off and the top-up aren't built ([`billing.md`](../behavior/billing.md) says what is).
- The flatness is load-bearing in the code, not only in the positioning: per-seat billing, quantity tiers and per-chapter price variation are code changes, not a different Stripe Price. Why: [`billing.md` § The chapter subscription](../behavior/billing.md#the-chapter-subscription).
- Events with QR check-in, points ledger, dues invoicing / Stripe collection, custom workflows, exports/reports, backwork library, and the AI features (meeting transcription/summary, Q&A over chapter content).
- **14-day trial, opened at checkout, once per chapter.** The trial begins when the chapter subscribes, not when it first activates a paid module — activation-triggered trials would need module-activation state that does not exist. A chapter that has already held a subscription is charged immediately on any later checkout. Stripe reports the window as `trialing`, which maps to `active`, so a trialing chapter is fully active to every permission gate. A card is collected up front; the first charge lands on day 15. Set by `subscription_data.trial_period_days` on the Checkout Session — Stripe's Price object has no writable trial field, so this cannot ride on `STRIPE_PRICE_ID`.
- Disabling a paid module hides its slash commands and its dashboard page; data is preserved and restored on re-enable.

## Vocabulary-first

Greek organizations use different words for the same concepts — rush vs recruitment vs intake; pledge vs aspirant vs candidate; class vs line vs cohort; fraternal order vs bond number vs roll number (the chapter's order and each active's place in it, #3939, #6529). Vocabulary is resolved per chapter (`vocab(key, chapterConfig)` in `@repo/org-archetypes`, falling back to the IFC term, with `memberViewVocabulary` laying the chapter's stored words over its archetype's) and threaded into member-facing copy wherever a rendered surface names one of these concepts: Settings → Dues' pledge-tier amount label, the semester rollover confirmation/toggle copy (#351), the recruitment slash command's palette name (`/rush`, `/recruitment`, `/intake`, `/induction`), and the chat candidate card's eyebrow on web and mobile (#3383), and, for the class and order words, the Directory's order view and the member profile's pledge class row (#3939, #6529). The member directory's graduation-year filter used the class term until #3941; it now reads "Graduation year", since its options are graduation years, not pledge classes.

*(Changed in #7446, 2026-12-10, per plan 214 approved by Paul on 2026-12-08:)* points join the list (#6531): a chapter names one point and many ("merit", "merits"), `vocab("point" | "points")`, set on the new Settings' Vocabulary page. The new tree's screens read them since [#7551](https://github.com/frapplive/Frapp/issues/7551); today's screens are frozen and keep "points".

Chat channel names are not wired to this yet ([#1504](https://github.com/pdcarlson/Frapp/issues/1504)), and `vocab()` has no caller in `apps/api`. Treat "applied everywhere" above as the design intent this list is working toward, not a claim about today's coverage. *(Corrected 2026-11-05: this said the slash-command labels weren't wired and that mobile had no caller; the recruitment command has rendered the chapter's word since its catalog entry took a `displayName`, and the mobile candidate card calls `vocab()` since #3383.)*

## Member-visible audit log

Officer changes (dues, modules, roles) post into a `#chapter-audit` system channel that all members can read. Trust by default — members can see what officers change without having to ask.

*(Changed 2026-11-21, Paul's call: chapter audit "should maybe not even be a channel but rather a 'logs' thing for admins". The `#chapter-audit` channel was removed; officer changes are recorded in `chapter_audit_log` and read on the Logs page in Chapter settings by those who hold `chapter-config:view` and `members:view`, so members who read the channel no longer see the record. See [`settings/README.md` § Audit Rules](../behavior/settings/README.md#audit-rules).)*

## Officer onboarding with directory autofill

The first-officer flow is school search → chapter search → archetype confirm → invite members. A new officer types something like "Sigma Phi Epsilon @ UCLA" and the wizard autofills chapter identity (Greek letters, designation, school short, founded year, default colors) from a curated Greek-life directory. Target: under 90 seconds from signup to a chapter the officer can use, for a chapter that exists in the directory. Subsequent ops setup (enabling paid modules, configuring dues, setting workflows) is optional and surfaced as inline nudges rather than a mandatory gate.

**The wizard finishes on `/billing`, not chat** (on chat while chapter billing is off for the beta, 2026-11-15). The target above used to read "to first chat message", which the wizard served literally; it no longer does. Why, and the store constraint that keeps checkout web-only, are owned by [`../behavior/onboarding.md`](../behavior/onboarding.md) § First-Officer Onboarding Wizard. It remains a landing rather than a gate, so the "inline nudges rather than a mandatory gate" rule above still holds. The paired `activation-first-chat-message` milestone in [`../behavior/observability.md`](../behavior/observability.md) is unchanged and still measures the first human message; expect it to trail signup by the time spent on checkout, which is the honest reading rather than a funnel regression. While chapter billing is off for the beta there is no checkout on the path, so it shouldn't trail.

## Full chapter theming

A chapter picks an accent seed — one colour. Chrome, the viewer's own name in chat, links, and reaction highlights derive from that seed via the accent engine, not from a hand-picked second palette; the `@mention` chip is one fixed amber for every chapter. Theming runs deeper than an accent chip. Derivation: [`spec/ui/design-system/accent-engine.md`](../ui/design-system/accent-engine.md).

## Visual identity

Do not duplicate brand values here. **Signet** (dark-first, warm, Figtree, house gold) is specified in [`spec/ui/brand-identity.md`](../ui/brand-identity.md); token values live in [`spec/ui/design-system/foundations.md`](../ui/design-system/foundations.md). The landing site shipped the legacy Frapp look until the token cutover ([#2366](https://github.com/pdcarlson/Frapp/issues/2366)) merged, and is now on the Signet tokens in its staged reskin ([#2364](https://github.com/pdcarlson/Frapp/issues/2364)) — see brand-identity §5; the web dashboard cut over with the #920 shell slice. Touch targets ≥ 44px: [`foundations.md`](../ui/design-system/foundations.md). Chat swipe-to-reply / swipe-to-archive is **not** in the Signet inventory (s05 renders a quote for a web-authored reply; it does not author one — [`screens.md`](../ui/mobile/screens.md) s05) — do not resurrect NativeWind-era gesture copy from older positioning drafts.
