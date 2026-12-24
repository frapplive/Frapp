# Behavior rules

This folder holds the rules the system must keep, one file per topic, and this page holds the ones that cross topics. The code and its tests are the record of the rest. The old text is in Git history at `c731e38`.

When shipped code disagrees with a file here, [`AGENTS.md` § Spec vs code](../../AGENTS.md#spec-vs-code) says what to do.

## Behavior, not layout

A line here says what a member can do and what must hold: who may act, what gets saved, what each state means, what happens next. How a screen draws it does not belong here. That means no sheet or form, no size, no file that draws it, and no "on the phone it opens X". The look comes from the picked boards ([`../ui/reference/MANIFEST.md`](../ui/reference/MANIFEST.md)) and the `ui-development` skill (Paul, 2026-12-14: rules that pin today's screen go stale and box the next agent in).

The pages for rush, IFC recruitment, AI, permissions, billing, data retention, legal, campus spaces and council types haven't been shortened to this rule yet. Read a line there that describes a screen for what the member needs, and nothing more.

## Topics

One row per topic. No CI check asserts this table is complete — the surviving link-check only proves
the targets resolve — so add the row in the same change that adds the topic file. Which tree a behavior rule belongs in at all is settled by
[`docs/internal/DOCUMENTATION_CONVENTIONS.md` § Where things go](../../docs/internal/DOCUMENTATION_CONVENTIONS.md#where-things-go).

| Topic                                                               | File                                           |
| ------------------------------------------------------------------- | ---------------------------------------------- |
| Multi-tenancy invariants                                            | [`multi-tenancy.md`](multi-tenancy.md)         |
| RBAC, roles, presidency transfer                                    | [`rbac.md`](rbac.md)                           |
| Backwork (academic library)                                         | [`backwork.md`](backwork.md)                   |
| Rush / recruitment / intake                                         | [`rush.md`](rush.md)                           |
| IFC recruitment (approved; being built)                             | [`ifc-recruitment.md`](ifc-recruitment.md)     |
| Points ledger — security, audit, atomicity                          | [`points.md`](points.md)                       |
| Chapter billing (Stripe), grace periods, dues                       | [`billing.md`](billing.md)                     |
| Chat (channels, DMs, messages, slash commands)                      | [`chat/`](chat/README.md)                      |
| Notifications and chat push                                         | [`notifications.md`](notifications.md)         |
| Study hours                                                         | [`study-hours.md`](study-hours.md)             |
| Events, attendance, recurring events, calendar                      | [`events.md`](events.md)                       |
| Onboarding, invites, signed-in devices                              | [`onboarding.md`](onboarding.md)               |
| Photos (chapter photo albums)                                       | [`photos.md`](photos.md)                       |
| Polls and voting                                                    | [`polls.md`](polls.md)                         |
| Predictions (API only, no screen; parked)                           | [`predictions.md`](predictions.md)             |
| Member directory and profiles                                       | [`members.md`](members.md)                     |
| Activity page (what needs you, what you made)                       | [`activity.md`](activity.md)                   |
| Global search                                                       | [`search.md`](search.md)                       |
| Observability                                                       | [`observability.md`](observability.md)         |
| Service hours (philanthropy)                                        | [`service-hours.md`](service-hours.md)         |
| Tasks                                                               | [`tasks.md`](tasks.md)                         |
| Frapp links: what a task or event points at                         | [`frapp-links.md`](frapp-links.md)             |
| Chapter documents                                                   | [`chapter-docs.md`](chapter-docs.md)           |
| Semester rollover                                                   | [`semester-rollover.md`](semester-rollover.md) |
| Release rings (beta and stable)                                     | [`release-rings.md`](release-rings.md)         |
| Reports and export                                                  | [`reports.md`](reports.md)                     |
| Legal (ToS, Privacy, FERPA)                                         | [`legal.md`](legal.md)                         |
| Data retention                                                      | [`data-retention.md`](data-retention.md)       |
| Campus spaces, cross-chapter messages, campus moderation (proposed) | [`campus-spaces.md`](campus-spaces.md)         |
| Alumni features                                                     | [`alumni.md`](alumni.md)                       |
| Chapter branding                                                    | [`branding.md`](branding.md)                   |
| Settings shell, customization, audit                                | [`settings/`](settings/README.md)              |
| Ops integrations                                                    | [`integrations.md`](integrations.md)           |
| Suggestions board, shared by every chapter                          | [`suggestions.md`](suggestions.md)             |
| Meetings (AI-drafted minutes, suggested tasks)                      | [`meetings.md`](meetings.md)                   |
| Vault (encrypted private storage; parked, not built)                | [`vault.md`](vault.md)                         |
| AI features (corpus scope, citations, non-goals)                    | [`ai.md`](ai.md)                               |
| Chapter config endpoints                                            | [`chapter-config.md`](chapter-config.md)       |
| Council types: IFC, Panhellenic, NPHC, MGC (partly built)           | [`council-types.md`](council-types.md)         |
| Council events: what each chapter sends, scan check-in              | [`council-events.md`](council-events.md)       |
| Council officers: who a council can write to                        | [`council-officers.md`](council-officers.md)   |

## Error Handling Standards

- A 500 never shows database details or a stack trace. It carries a `requestId` that finds the full error in the logs.

## Security Invariants

- Every endpoint needs a sign-in. A new public one is a deliberate addition, and its token, signature or limit is its credential.
- All data access is scoped by `chapter_id`. No endpoint reaches another chapter's data, except the suggestions board, which every chapter reads without names ([`suggestions.md`](suggestions.md#who-sees-a-name)).
- The Stripe webhook has no rate limit, because Stripe sends bursts from a few shared addresses and a 429 would drop billing events. Its signature is the control.
- The calendar feed has no ordinary limit either, because calendar services share addresses the same way. Its token is the control, and only lookups that find no link are limited.
- A request over a limit that carries an invalid sign-in token gets a 401 and not a 429, so the app refreshes or signs out as it would anyway.
- Rate limits are not a chapter setting.

### Per-route rate limits

- Routes a person uses with no account, such as an invite card, have a limit above the default, because a whole pledge class opens the link at once on one campus network. The token stops guessing, not the rate. The waitlist is the exception and is far below it, because each new address is sent an email.
- Scanning in to a council event is the highest: a few hundred people scan within a minute from one campus network. The code on the screen keeps strangers out, not the rate.
- Inviting a chapter to a council, and asking to join one, are limited by the hour, because each one emails the other side's officers and can be taken back and sent again.
- Marking attendance is above the default, because an organizer taps once per person down a list.
- `POST /v1/points/adjust` has no entry on purpose. Its limit is the adjustments per hour in the points service.
- Sending a chat message keeps the default although it sends pushes, because a lower one would get in the way of normal use. So does opening a DM, because that is also how a member reopens one.
- A route that mints signed upload links gets the stricter limit by hand, since nothing passes it on.

### Daily limits

- The emailed invite limit is set so a new president can invite a chapter of 150 on the first day and send again to the addresses that bounced.
- There is no lower limit for a chapter with one member, because a real chapter has one on its first day.
- Every invite whose email went out counts, revoked or used, because the email was sent.
- A batch that would pass the limit is refused whole, before any token or email.
- The database counts and writes in one step, because two requests at once could otherwise both pass.

### School-email codes

- The three hourly limits give the same sentence and code, so a refusal doesn't say whose limit was reached.
- A mailbox already verified by another account is refused only after its code matches, so only the person who holds the mailbox learns it is taken.
- The domain is read after the last `@`, so a quoted address can't show one domain to the check and another to the mail server.
- The stored IP hash has no key, so it is not anonymous. Never describe it as that.
