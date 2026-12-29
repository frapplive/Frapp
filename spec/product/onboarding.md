# Onboarding Flow

## Chapter Creation

1. Prospect visits frapp.live, clicks "Set up your chapter."
2. Lands on sign-in at app.frapp.live, with an Apple or Google account or an emailed code (Supabase Auth). The line under the ways in is the acceptance of the Terms and the Privacy Policy.
3. Finds their chapter: picks it from the directory search, or adds it by hand when the directory doesn't know it (organization, chapter, school and type). Then picks its color and logo, and gives their own name ([`../behavior/onboarding.md` § Find your chapter](../behavior/onboarding.md#find-your-chapter)).
4. Setting it up sends that acceptance, which records the chapter's and the founder's own ([`legal.md`](../behavior/legal.md#acceptance-record) § Acceptance record).
5. API creates the chapter `active`, in its free period, with its own end date. Its Stripe subscription is opened a few minutes later by a sweep ([`billing.md` § What a chapter pays](../behavior/billing.md#what-a-chapter-pays)).
6. Default system roles and default channels are seeded. Full seeded definitions: [`spec/behavior/rbac.md` § Role Lifecycle](../behavior/rbac.md#role-lifecycle) (roles) and [`spec/behavior/chat/README.md` § Channels](../behavior/chat/README.md#channels) (channels).

Payment is **not** part of chapter *creation*: nothing in steps 1-6 touches Stripe, and the founder lands on chat with everything working. How a chapter adds its card, and what happens when it doesn't pay, cancels or comes back: [`billing.md`](../behavior/billing.md).

## Invite System

1. Admin generates an invite token (valid for 7 days, assigned a role).
2. Token is shared as a link (e.g. `app.frapp.live/join?token=abc123`), or the admin enters a list of email addresses and the API emails each one its own token's join link directly.
3. The link opens on that chapter's own house. A new user signs in there with Apple, Google or an emailed code, gives their name, and presses Join: signing in never joins by itself. The Terms line, under the ways in and beside Join, is the acceptance, so every join sends it.
4. API validates the token (not expired, not used), refuses a user who hasn't accepted the current Terms and didn't send the acceptance (403, and the token stays usable), and links the user to the chapter with the token's role. The full rules are [`spec/behavior/onboarding.md`](../behavior/onboarding.md) § Invite Token Rules.
5. Token is marked as used.
