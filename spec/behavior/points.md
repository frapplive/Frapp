# Points rules

What someone changing points has to know and can't get from the code or the tests: the rules every path that writes the ledger must keep, and choices that look wrong but were made on purpose. The code and its tests are the record of the rest. The old text is in Git history at `c731e38`.

## Core Invariant
- Every point change is a row in `point_transactions`. There is no balance column, and a balance is always a sum.

## Atomic Point Awarding
- Every path that awards points commits the change that earned them and the ledger row in one transaction.
- What stops a double award is a compare-and-set on the earning row or a unique constraint. The check the service makes first is only a faster answer, because two requests can both pass it.
- Taking attendance can land on a row that already exists, so it writes the attendance row first, which locks it, and only then the points.

## Admin Adjustments
- Only a member of the chapter can be adjusted. This is checked before the replay, the rate limit and the notification, because the guards check only the caller and the foreign keys accept any user.
- Someone in another chapter, someone who left and an id that names nobody all get the same 404, so the answer says nothing about other chapters.
- A fine always takes points away. The server makes a fine's amount negative whatever was sent, because older apps send what was typed.
- Someone left out of points stays adjustable, because a wrong grant to someone who just graduated must still be correctable.

## Anti-Fraud
- The ledger is append-only. A correction is a new row with the opposite amount.
- Nobody can both earn and approve the same award. Every path with an approver refuses it: manual adjustment, task confirmation and service approval. A new path with an approver must too. Taking attendance is the one exception: an organizer may mark themselves and earn the points (Paul, 2026-12-02).
- Service approval refuses a member's own entry even when it is too short to earn points, so who may approve never depends on a rate setting.
- Check-in is outside that rule, because it has no approver.
- A flag records the chapter's rule at the time of the adjustment. Changing the threshold never re-evaluates old rows.
- Both limits have a floor of 1, because a rate limit of 0 would refuse every adjustment. To stop adjustments, take `points:adjust` away.
- Whoever holds `chapter-config:manage` can loosen both limits, so handing that permission out for branding hands this out too. Whether the limits need their own permission is open (#1582).
- Every path that writes the ledger has the same ceiling on one amount, because the ledger can't be edited and a correction has the same ceiling.
- A repeated `client_message_id` is answered before the rate limit is checked, so an officer at the limit isn't told a grant that went through was refused.
- A replay never sends the notification again, and posts the chat card only in the channel stored on the row, because another channel would announce a fine a second time.
- A key reused for a different adjustment is a 409, never the stored row, because keys are shared by the whole chapter and the stored row may be about someone else.

## Leaderboard
- The leaderboard is open to every member. A member sees only their own transactions, and anyone else's need `points:view_all`.
- A member with no points is on the board at 0, so a new chapter's board is its roster. An archived semester adds nobody, because today's roster doesn't say who was in the chapter then.
- Someone left out of points ([`rbac.md` § Included in](rbac.md#included-in)) is on the board only when they have points, and their member card shows none. What they earn still counts. The switch is read live.
- Someone who left keeps their place on the board, so nobody below them moves. The places on screen can skip a number.
- Search and filters never renumber the board.
- Equal totals share a place, and a total of 0 or less has none (Paul, 2026-11-24), because a place tied for last tells a member nothing they can act on.

## Standings
- Standings have no page of their own. They are a sort of the Directory, because a standing is a fact about a person (Paul, 2026-11-24).
- "This month" is the same rolling month everywhere, for points and for service hours, so one label never means two periods.
- A standing that can't be read shows an error and ranks nobody, because ranking everyone at 0 would be a wrong answer.

## Edge Cases
- A balance can go below zero. A fine is never refused for it.

## Chat Integration
- Only the server writes a points card, after the ledger row commits. The send path refuses one from a client, so a card can't be forged.
