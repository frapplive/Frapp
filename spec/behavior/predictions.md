# Predictions rules

What someone changing predictions has to know and can't get from the code or the tests. Only the API is built: no app has a screen for it, and none is to be built until after the beta, while the tables and code stay (Paul, 2026-11-24, #5951). The code and its tests are the record of the rest. The old text, with the design of the screens, is in Git history at `c731e38`.

- No real money, ever. Points can't be bought or cashed out, because a stake with cash value is gambling.
- The stake is house points in the same ledger as every other point (Paul, 2026-11-16, over play chips and over no stake).

## The pool: predictions never create or destroy points
- A market pays out exactly what was staked. There is no market maker, subsidy or house share, because any of them would mint or burn points.
- A member who leaves the chapter keeps their stake in the pool and is still paid, because removing it would leave the pool short.

## Who can stake, and how much
- Neither the creator nor the settler may stake. Barring only the settler would let a creator have a friend settle.
- A member the question names can't stake on it, because the outcome is theirs.
- Someone left out of points can't stake ([`rbac.md` § Included in](rbac.md#included-in)), because a payout earns points with no officer signing off.
- The default stake limit is small next to a usual event award, because points carry standing in the chapter.
- Stakes are final, because withdrawing one would let a member move the chance and then pull out.
- A market nobody has staked on has no chance to show, not even the creator's guess, because no points stand behind it.
- Who staked what is served by name on purpose, because being right in front of the chapter is the point.

## Ledger rows
- Payouts are not flagged as anomalies, because the pool already limits them. Only manual adjustments carry the flag.

## Lifecycle
- A stake placed after the time the outcome was known is refunded, so nobody profits from a sure thing.
- Nobody can pay an unquestioned result early, and an officer can't decide a market they staked on.
- A stake locks the staker first and the market second, always in that order. The first stops two stakes on two markets from both passing the balance check. The second stops two members from both reading an old pool.
- Deleting a channel voids its unpaid markets in a database trigger, not in the service, so every way of deleting a channel is covered.
- If a chat card is built, neither its sender nor a `channels:manage` holder may delete it once anyone has staked. A `predictions:manage` holder voids it instead, because deleting a losing card would hand its creator a free refund.

## Module and permissions
- The module is off by default and is read as `=== true`, never through `isModuleEnabled`, because that helper treats a missing key as on.
- With the module off, reading, settling and voiding still work, so points already staked are not stranded.
- The tables have RLS on with no policies: only the API reads them.
