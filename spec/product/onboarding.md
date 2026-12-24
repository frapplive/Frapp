# Onboarding Flow

## Chapter Creation

1. Prospect visits frapp.live, clicks "Get Started."
2. Lands on sign-in at app.frapp.live, with an Apple or Google account or an emailed code (Supabase Auth). The line under the ways in is the acceptance of the Terms and the Privacy Policy.
3. Finds their chapter: picks it from the directory search, or adds it by hand when the directory doesn't know it (organization, chapter, school and type). Then picks its color and logo, and gives their own name ([`../behavior/onboarding.md` § Find your chapter](../behavior/onboarding.md#find-your-chapter)).
4. Setting it up sends that acceptance, which records the chapter's and the founder's own ([`legal.md`](../behavior/legal.md#acceptance-record) § Acceptance record).
5. API creates the chapter `active`, in its free period, with its own end date. Its Stripe subscription is opened a few minutes later by a sweep ([`billing.md` § What a chapter pays](../behavior/billing.md#what-a-chapter-pays)).
6. Default system roles and default channels are seeded. Full seeded definitions: [`spec/behavior/rbac.md` § Role Lifecycle](../behavior/rbac.md#role-lifecycle) (roles) and [`spec/behavior/chat/README.md` § Channels](../behavior/chat/README.md#channels) (channels).

Payment is **not** part of chapter *creation*: nothing in steps 1-6 touches Stripe, and the founder lands on chat with everything working. A chapter adds its card on Plan and billing, in Stripe's portal. What follows is checkout, for a chapter whose subscription ended or never finished:

7. An officer with `billing:manage` is on Plan and billing and starts checkout. `POST /v1/billing/checkout` creates the Stripe Customer (storing `stripe_customer_id`) if the chapter has none, then returns a Checkout URL carrying `chapter_id` in metadata.
8. User completes payment on Stripe and is returned to Plan and billing with `checkout=success` (`billingReturnUrl` in `packages/hooks/src/billing-paths.ts`: `/settings?tab=billing&checkout=success`, which the new Settings opens as `/settings/chapter/billing?checkout=success` since #7713; a session from before #3827 returns to `/billing?checkout=success`, which forwards there).
9. Stripe webhook (`checkout.session.completed`) fires; API activates chapter (`subscription_status: active`). The redirect does **not** activate the chapter — the client polls for the webhook rather than assuming it has landed.

Checkout is offered at `incomplete` and again at `canceled`; `past_due` recovers through the Customer Portal instead, because its subscription is still live and a second checkout would bill the chapter twice. A `canceled` subscription is terminal at Stripe and the Portal cannot resume it, so checkout is that chapter's only way back — safely, because the server reuses the stored `stripe_customer_id`. See [`spec/behavior/billing.md`](../behavior/billing.md) §Duplicate checkout.

## Chapter Lifecycle

| Status       | Meaning                                                                                                                                      |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `incomplete` | Created but not yet paid.                                                                                                                    |
| `active`     | Subscription current. Full access.                                                                                                           |
| `past_due`   | Payment failed. 3-day grace period (soft lock — can still read, cannot invite).                                                              |
| `canceled`   | Subscription ended. Data preserved, read-only (hard lock) across the guarded surface, and invite redemption honours the lock in the service (#1546); the only un-guarded writes left are the member's own notification preferences and analytics events. |

## Invite System

1. Admin generates an invite token (valid for 7 days, assigned a role).
2. Token is shared as a link (e.g. `app.frapp.live/join?token=abc123`), or the admin enters a list of email addresses and the API emails each one its own token's join link directly.
3. The link opens on that chapter's own house. A new user signs in there with Apple, Google or an emailed code, gives their name, and presses Join: signing in never joins by itself. The Terms line, under the ways in and beside Join, is the acceptance, so every join sends it.
4. API validates the token (not expired, not used), refuses a user who hasn't accepted the current Terms and didn't send the acceptance (403, and the token stays usable), and links the user to the chapter with the token's role. The full rules, including 409 and the subscription lock, are [`spec/behavior/onboarding.md`](../behavior/onboarding.md) § Invite Token Rules.
5. Token is marked as used.
