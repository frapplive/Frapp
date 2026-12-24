# Positioning — chat is the spine

The chat-first product (see [`spec/README.md`](../README.md#active-work)) inverts the historical "12 modules side-by-side" model. **Chat is the magnum opus**; every other capability (events, tasks, dues, points, polls) is a *chat integration* — surfaced inline in conversation, not behind a separate nav tab. Chat is non-optional, free, and the default landing route on web (`/chat`) and mobile (chat tab).

_Changed 2026-11-24 (Paul, [#5943](https://github.com/pdcarlson/Frapp/issues/5943)): "not behind a separate nav tab" no longer holds as written. Chat is still the spine, but Activity, Calendar, Resources and Directory are places of their own, one per question: [§ Three questions](#three-questions)._

Starting is free, and one paid plan covers everything ([§ Starting is free](#starting-is-free), [§ Paid tier](#paid-tier-frapp-pro)). A chapter that isn't paying keeps its chat. Delivery sequencing lives in **GitHub Issues**, not a chunk roadmap; [`spec/README.md`](../README.md#active-work) is the index. This spec captures positioning, not ship state.

## Three questions

_Added 2026-11-24 (Paul, [#5943](https://github.com/pdcarlson/Frapp/issues/5943)): "The one thing I think Frapp lacks is a clear framework for what makes us unique and what we want to provide value through."_

A member opens Frapp with one of three questions, and the product has exactly one place that answers each. This is the test a screen, a nav row or a new feature is held to.

| | The question | Its one home |
| --- | --- | --- |
| **Talk** | What is being said? | The chapter's channels, always in view, and Messages |
| **Do** | What is on me, and what is happening? | Activity (the member's own) and Calendar (the chapter's) |
| **Keep** | Where is it, and who is it? | Resources (documents, minutes, backwork) and Directory |

Three rules follow from it.

- **Frapp Intelligence works across all three, and has its own row in the chat list.** New holds the direct actions without it (changed in #8548 by Paul, 2026-12-22; [#5946](https://github.com/pdcarlson/Frapp/issues/5946) had New open it). A sentence becomes an event, posted minutes become suggested tasks, and a question is answered from the chapter's records. That connection is what a group chat, a calendar and a shared drive kept side by side cannot do, and it is why the three live in one app. Scope and non-goals: [`spec/behavior/ai.md`](../behavior/ai.md).
- **Standing is never a destination.** Points, hours and attendance are facts about a person. They are shown on the person (their profile, the directory) and on the event or task that earned them, and officers manage them in Chapter settings. They are not pages a member visits.
- **A feature that answers none of the three for a member in an ordinary week is officer setup or dead weight.** Setup lives in Chapter settings; dead weight is deleted, not kept in case.

Each question has one home, so two screens never list the same thing for the same person: a task is on the member's Activity, an event is on the Calendar, a file is in Resources. Where the apps still disagree with this (the Tasks, Points, Service hours and Study hours pages; the web shell's separate nav and channel columns; the Meetings page folded into Resources in #5949) the difference is tracked work under #5943, not a second design.

Chat is still the spine: the channels are to be the one thing on screen at all times, and events, tasks and polls still arrive in conversation as cards. What changed on 2026-11-24 is the claim, in the first paragraph and in [§ Pick one thing to be perfect at](#pick-one-thing-to-be-perfect-at--chat), that every other capability is surfaced only in conversation and never behind a place of its own. Activity, Calendar, Resources and Directory are places, one per question.

**AI features are anchored on authoritative content first.** Meeting minutes, uploaded documents and structured chapter data are the chapter's records. Chat in chapter channels is also read, announcements included, for members who agreed to it, and always cited as chat; the model is told what each source is (an officer's announcement, a reply, a posted record) and weighs it. Direct messages never are. _(Changed 2026-11-16, #4915: this sentence called announcements official sources that outrank everything else.)_ See [`spec/behavior/ai.md`](../behavior/ai.md) for scope and non-goals.

> **Changed 2026-11-11 (Paul).** This paragraph used to say the corpus was "not the general channels", as "an intentional product call: smaller AI that's reliably right, instead of bigger AI that's frequently embarrassing". Paul reversed it because chat carries much of a chapter's context. Product, landing and store copy must no longer promise that channel messages are never read by AI.

## Audience

Signet targets **normal chapters across the full Greek spectrum** — IFC, NPC, NPHC, MGC, professional, service, honor, and pre-charter colonies. Customization is the product because every chapter runs differently: vocabulary, roles, dues structure, and modules all vary by organization.

## Pick one thing to be perfect at — chat

Chat is the one thing Frapp has to be best at, and "does this make chat better?" is asked of every change that touches it. Mobile lands on chat, and web lands on the member's last channel. Events, tasks and dues arrive in conversation as cards.

_Changed 2026-11-24 (Paul, [#5943](https://github.com/pdcarlson/Frapp/issues/5943)): until then this section said every UX decision routes through that one question, and that ops "exist primarily as inline chat artifacts, not as separate destinations". The test for a screen or a feature is now [§ Three questions](#three-questions), under which a task also lives on the member's Activity and an event on the Calendar. It also said web's home is a chat catch-up; web lands on the last channel ([`surfaces.md`](surfaces.md))._

## Starting is free

- **Unlimited members, no credit card.** Anyone can sign up, start a chapter, invite members and use everything without touching Stripe.
- **The first 25 chapters are free through August 31, 2027.** The number is given out when a chapter starts and shown on its Plan and billing page.
- **Every chapter after them gets everything for 30 days** (Paul, 2026-12-23).
- **A chapter that isn't paying keeps chat.** "They keep chat only while not paying. Everything else is read only" (Paul, 2026-12-23). Recording and Frapp Intelligence are off until it pays. How: [`billing.md`](../behavior/billing.md#when-a-chapter-isnt-paying).

_Changed 2026-12-23 (Paul): this section was "Free tier (the wedge)", a free product for good with chat, members, announcements, the audit log and chapter settings._

## Paid tier (Frapp Pro)

One plan for the whole chapter, with everything in it, Frapp Intelligence included. It is called Frapp Pro so another tier can be added later (Paul, 2026-12-23).

- **$39 a month, or $390 a year, per chapter, USD, flat.** One price however many members it has. The year costs ten months and covers all twelve, the summer included. A chapter paying monthly can take June and July off instead: no charge, chat only, and it comes back by itself on August 1. The marketing site states the same numbers, so a change here changes it there too: the prices and the free date are in [`lib/site.ts`](../../apps/landing/lib/site.ts), and the summer off and what a chapter keeps are in [`components/pricing/`](../../apps/landing/components/pricing/). _(Was $149 a month until 2026-12-22.)_
- **A council that runs recruitment pays $99 a month, or $990 a year**, for Frapp Council. One that doesn't pays a chapter's price for Frapp Pro (Paul, 2026-12-23). What a council gets free: [`billing.md`](../behavior/billing.md#what-a-council-pays).
- Frapp Intelligence past everyday use is an optional top-up whose price isn't set.
- The flatness is load-bearing in the code, not only in the positioning: per-seat billing, quantity tiers and per-chapter price variation are code changes, not a different Stripe Price. Why: [`billing.md` § The chapter subscription](../behavior/billing.md#the-chapter-subscription).
- Disabling a paid module hides its slash commands and its dashboard page; data is preserved and restored on re-enable.

## Vocabulary-first

Greek organizations use different words for the same concepts — rush vs recruitment vs intake; pledge vs aspirant vs candidate; class vs line vs cohort; fraternal order vs bond number vs roll number (the chapter's order and each active's place in it, #3939, #6529). Vocabulary is resolved per chapter (`vocab(key, chapterConfig)` in `@repo/org-archetypes`, falling back to the IFC term, with `memberViewVocabulary` laying the chapter's stored words over its archetype's) and threaded into member-facing copy wherever a rendered surface names one of these concepts: Settings → Dues' pledge-tier amount label, the semester rollover confirmation/toggle copy (#351), the recruitment slash command's palette name (`/rush`, `/recruitment`, `/intake`, `/induction`), and the chat candidate card's eyebrow on web and mobile (#3383), and, for the class and order words, the Directory's order view and the member profile's pledge class row (#3939, #6529). The member directory's graduation-year filter used the class term until #3941; it now reads "Graduation year", since its options are graduation years, not pledge classes.

*(Changed in #7446, 2026-12-10, per plan 214 approved by Paul on 2026-12-08:)* points join the list (#6531): a chapter names one point and many ("merit", "merits"), `vocab("point" | "points")`, set on the new Settings' Vocabulary page. The new tree's screens read them since [#7551](https://github.com/frapplive/Frapp/issues/7551); today's screens are frozen and keep "points".

Chat channel names are not wired to this yet ([#1504](https://github.com/pdcarlson/Frapp/issues/1504)), and `vocab()` has no caller in `apps/api`. Treat "applied everywhere" above as the design intent this list is working toward, not a claim about today's coverage. *(Corrected 2026-11-05: this said the slash-command labels weren't wired and that mobile had no caller; the recruitment command has rendered the chapter's word since its catalog entry took a `displayName`, and the mobile candidate card calls `vocab()` since #3383.)*

## Member-visible audit log

Officer changes (dues, modules, roles) post into a `#chapter-audit` system channel that all members can read. Trust by default — members can see what officers change without having to ask.

*(Changed 2026-11-21, Paul's call: chapter audit "should maybe not even be a channel but rather a 'logs' thing for admins". The `#chapter-audit` channel was removed; officer changes are recorded in `chapter_audit_log` and read on the Logs page in Chapter settings by those who hold `chapter-config:view` and `members:view`, so members who read the channel no longer see the record. See [`settings/README.md` § Audit Rules](../behavior/settings/README.md#audit-rules).)*

## Officer onboarding with directory autofill

Whoever starts a chapter searches for it, picks its color and logo, gives their name, and shares its link. Typing something like "Sigma Phi Epsilon UCLA" finds it in a curated Greek-life directory, which fills in the chapter's identity (Greek letters, designation, school short, founded year, default colors). Target: under 90 seconds from signup to a chapter the officer can use, for a chapter that exists in the directory. Subsequent ops setup (enabling paid modules, configuring dues, setting workflows) is optional and surfaced as inline nudges rather than a mandatory gate.

**Starting a chapter finishes on chat.** A new chapter has everything and nothing to pay yet, so checkout is not on the path ([`billing.md` § What a chapter pays](../behavior/billing.md#what-a-chapter-pays)). The paired `activation-first-chat-message` milestone in [`../behavior/observability.md`](../behavior/observability.md) measures the first human message.

## Full chapter theming

A chapter picks an accent seed — one colour. Chrome, the viewer's own name in chat, links, and reaction highlights derive from that seed via the accent engine, not from a hand-picked second palette; the `@mention` chip is one fixed amber for every chapter. Theming runs deeper than an accent chip. Derivation: [`spec/ui/design-system/accent-engine.md`](../ui/design-system/accent-engine.md).

## Visual identity

Do not duplicate brand values here. **Signet** (dark-first, warm, Figtree, house gold) is specified in [`spec/ui/brand-identity.md`](../ui/brand-identity.md); token values live in [`spec/ui/design-system/foundations.md`](../ui/design-system/foundations.md). The landing site shipped the legacy Frapp look until the token cutover ([#2366](https://github.com/pdcarlson/Frapp/issues/2366)) merged, and is now on the Signet tokens in its staged reskin ([#2364](https://github.com/pdcarlson/Frapp/issues/2364)) — see brand-identity §5; the web dashboard cut over with the #920 shell slice. Touch targets ≥ 44px: [`foundations.md`](../ui/design-system/foundations.md). Chat swipe-to-reply / swipe-to-archive is **not** in the Signet inventory (s05 renders a quote for a web-authored reply; it does not author one — [`screens.md`](../ui/mobile/screens.md) s05) — do not resurrect NativeWind-era gesture copy from older positioning drafts.
