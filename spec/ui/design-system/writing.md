# UX Writing

How Frapp words its screens, on web and on the phone; the landing site, forms, emails and legal pages follow it too.
The words themselves are in the code: the components' in `packages/validation/src/component-words.ts`, the rest in the shared `*_WORDS` and `*_COPY` objects beside the logic they word, and the tests hold many of them.
What copy may say at all is the first line of the [rulebook](../../../.claude/skills/ui-development/rulebook.md#the-five-that-matter-most).
The old text, with every string the screens before 2026-12-17 used, is in Git history at `d12b766`.

## 1. Voice and tone

- Direct, clear and operational: the fewest words that stay clear.
- Product surfaces state facts. The landing page persuades; the app does not.
- No em dashes in product copy.
- Vague copy is banned: never "Something happened", or "Please try again later" with no context.

## 2. CTA conventions

- A CTA names the action it performs: `Create event`, not `Submit`, and not `Continue` when the action is specific.
- A CTA is in sentence case: `Get started`, not `Get Started`.
- Nav labels, page and screen titles, segmented options and a document's own name (`Terms of Service`, `Privacy Policy`) aren't CTAs.
  A link is one when it asks for an action (`Open billing`), and isn't when it names a thing.

## 3. Error copy pattern

An error says three things: what failed, why if that is known, and what to do next.

- The screen's own title says what failed.
  `errorCopy` in `@repo/hooks/error-copy` says why and what next, from the strings in [`packages/validation/src/error-copy.ts`](../../../packages/validation/src/error-copy.ts), so one cause reads the same everywhere.
- A new API refusal that a member can act on gets a line in that map in the same change.
  Without one the member reads only what the status means, because the server's own sentence isn't shown.
  A screen whose routes already write their sentences for a member or an officer opts out with `serverWritesForMembers`.
- The map is keyed on the exact sentence the API throws, and some screens match one too (`ACCOUNT_DELETED_MESSAGE`, the module and subscription gates).
  Don't reword such a sentence in `apps/api` to improve what a member reads: change the map's words instead, because phone builds already installed still match the old sentence.
- A message client code wrote for members is thrown as `MemberFacingError`. A plain `Error`'s message is never shown.
- Name the cause the app knows, never a guess.
- A failed action says what failed, then why, in one line in an error toast ([`frapp-ui.md` § Toast](frapp-ui.md#toast), which lists the failures that stay in place instead). When there is no reason a member could use, say only what failed.
- Offer Try again only when sending the same write again may go through (`canTryAgain`).
  A refusal the API decided shows its reason and no button, because pressing it would be refused again.
- Name a permission with its words in [`permission-registry.ts`](../../../packages/validation/src/permission-registry.ts), never its key (`roles:manage`).

## 3a. Form copy

- A placeholder never asks for what another field holds.
- A placeholder never repeats its label. Say something the label doesn't ("First and last name" under Name), or draw none.
- A placeholder is a hint, not a value: a format (`YYYY`) or an `e.g.` example, because a bare plausible value ("2027") reads as already filled in.
- A purpose that several fields share is said once, as the group's heading, not in each placeholder.
- A placeholder is the only label only for a sheet's one primary field, whose purpose the title already names: a composer, a search, a task title, a code.
- A free-text prompt can be light, because it is a member talking to their chapter.

## 4. Empty state pattern

What an empty place shows is [`frapp-ui.md` § EmptyPlace](frapp-ui.md#emptyplace), and what stays a plain line is [§ EmptyLine](frapp-ui.md#emptyline).

A place's line is a joke about the place, in a few words (Paul, 2026-12-24: "fun stuff", and "It doesn't need to be narration PLEASE"): "Suspiciously free." on an empty calendar.

- It never explains: not what the page is for, what will show up there, or what to press.
- It holds for anyone, years in or new, in any organization, and never teases the reader.
- What failed, is gone or isn't theirs is never a joke.

A plain line, and a search's:

- One sentence, two at most, ending in a period.
- A search or filter that matched nothing offers the way back as its link: `Clear search`, `Clear filters`.
- A search line names its query only when the field showing it is out of sight.

## 5. Status labels

- A status is a word in the backend's own terms, not its token: Active, Paid, Open, Overdue, Pending, Failed.
  Both apps use one term for one state.
- Each stored status's word lives once, in `STATUS_LABELS` ([`packages/validation/src/status-labels.ts`](../../../packages/validation/src/status-labels.ts)).
  A screen that needs its own phrasing builds it from there.
- `STATUS_WORDS` in `component-words.ts` names the status symbols. It isn't a second map of stored statuses.
- Status color is never decorative.

## 5a. Dates and times

Dates are written out on every screen (owner, 2026-11-07 and 2026-11-19): Today, Tomorrow, the weekday within the week, then `November 14`, with the year only when it differs.
A duration reads `1h 5m` in a figure (`formatMinutesRounded`) and in words in a sentence.
Where the weekday matters it leads: `Friday, November 6 · 5:00 PM`.
Format through `@repo/formatting`, never a screen's own `toLocaleDateString` options, so one change reaches every row.

A chat message's time always shows its minutes. Before today the day comes first (`Yesterday at 2:00 PM`, then the weekday, then the date), except in Compact, where the day line above names it (Paul, 2026-12-21).

Two short forms stay:

- The Messages list's last-sent time (`formatConversationTime`: `Nov 6`), because it ends a name line as a messaging inbox puts it (#5519).
- A calendar grid's column headings (`Fri`) and date tiles (`NOV` over `6`), because they are the calendar's drawing, not text read as a sentence.

## 6. Trust copy rules

Billing, legal and data-sensitive screens use concrete language, promise less instead of adding conditions, and say so when the data shown is a preview or a demo.

## 7. Approved state microcopy

What a string can't show about itself:

- The refusal of a wrong email or password (`WRONG_CREDENTIALS_COPY` in `packages/hooks/src/auth-error-copy.ts`) reads the same whether or not the address has an account, so a stranger can't find out who has one.
- Don't promise that something will send or sync later unless a queue holds it.
  A chat message has one; an ordinary save doesn't.
- The words a member agrees to or deletes an account under (`START_WORDS.terms`, `DELETE_ACCOUNT_WORDS`) repeat the Terms and the Privacy Policy.
  Change one only with Paul's yes, and with the page it repeats ([`legal.md`](../../behavior/legal.md)).

### Get the app (dashboard, phones)

Paul approves store-facing words: the strip that offers the phone app on web, the phone's invite page, and any line that says whether Frapp is in the App Store or on Google Play.

### Push opt-in (mobile)

Joining's last step on the phone (`START_WORDS` in `@repo/validation`), and Chat's card while push is off (`apps/mobile/frapp/chat/notifications-card.tsx`). When each shows: [`../mobile/patterns.md` § Push notifications](../mobile/patterns.md#push-notifications).

| State                | Title                    | Copy                                                                                                                                |
| -------------------- | ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| Step                 | `Turn on notifications?` | `Mentions, event reminders and your tasks.` Gold `Turn on notifications`, and `Not now` under it.                                   |
| Step, no prompt left | `Turn on notifications?` | As above, with the gold button reading `Open Settings`. Stored as a deferral, so Chat's card can still ask.                         |
| Chat's card          | `Notifications are off`  | `Mentions, messages and new events don’t reach this phone.` Action `Turn on` (`Open Settings` when no prompt is left), and a close. |
