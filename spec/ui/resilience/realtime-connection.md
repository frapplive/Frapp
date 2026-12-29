# Realtime connection rules

Joining, leaving and losing a Supabase Realtime channel.
Rules 1, 2, 5 and 8 of [`.claude/skills/realtime-resilience/SKILL.md`](../../../.claude/skills/realtime-resilience/SKILL.md) say how a topic is freed before it is opened again, why the chat topic is never renamed, when polling starts, and what a refused join is. This page doesn't repeat them.
The old text is in Git history at `d12b766`.

- Reconnecting goes on underneath polling, so polling stops by itself on the next join.
- An effect that keeps a subscription open must not depend on what it refreshes. Change pings are never replayed, so a needless leave and rejoin loses any that land in between. A rejoin after a drop reads again what a ping would have refreshed.
- On the phone, nothing is read for a chat or notification ping heard in the background, because the phone cuts a closed app off from the network without telling it. The return reads all of it at once, so until then the number on the app icon can be behind.

## A refused join is not a drop

- A refusal counts only once it has held for `REFUSAL_CONFIRM_MS`, because a join sent before the client has the member's token is checked as nobody and refused for a moment.
- Every private join first waits for a member token, whichever door it goes through. A join refused past that limit would give up a channel the member can read.
- Once it counts, the channel is released, not only ignored. The library keeps rejoining a channel for as long as it is registered (one phone asked about 385 times in 80 minutes for a deleted channel, #5765).
- Ask again only when the answer could have changed: a different access token, the channel list showing the channel again, another viewer, or the member opening it afresh. Coming back to the app, the network returning or a tab becoming visible are not reasons.
- A channel known to be gone gets no read stamp from any screen until its own read or the channel list shows it again.
- Any other failed join keeps its backoff and the polling fallback.
