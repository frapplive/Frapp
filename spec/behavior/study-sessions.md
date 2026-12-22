# Study session rules

What someone changing study sessions has to know and can't get from the code or its tests, which are the record of everything else. The old text is in Git history at `c731e38`.

## Heartbeat Validation
- The credited-time mark moves forward only by the whole minutes credited, never to "now", because each heartbeat or pause would otherwise throw away the leftover seconds.
- The time a screen shows comes from the server's credited time, never a counter on the phone, so the member never watches time they won't be paid for.
- Every session write checks that the row is still as it was read, because a stop, a heartbeat and a pause can land together.

## Anti-Distraction: Foreground Requirement
- The server owns the pause, because it can't tell an app in the background from a heartbeat that is late, and it would credit the gap.
- Paused is a mark on an ACTIVE session, not a status of its own, so a paused session still counts as the member's one session.
- Nothing sweeps lapsed pauses. Start, heartbeat, pause, resume, stop and list each settle one first, and any new entry point must too. Without that, an abandoned pause would block the member from starting again.
- The read behind standing and recap settles nothing on purpose, so that a read never writes.
- While a session is paused, only the zone's grace time can end it, not the 10-minute stale rule, because a zone's grace may be longer than 10 minutes.
- A heartbeat on a paused session counts as a resume, after the grace check, so a client that never calls resume can't bank time in the background.
- Resume checks the location again, because the next heartbeat is minutes away.
- Going to the background pauses and never stops, because stopping would make the grace time pointless. The phone's "paused" notice waits for the server's answer.

### Surface Coverage
- Sessions start and run on the phone only (Paul, 2026-11-24). Web lists them.

## Points Award
- Finishing a session and paying it are one transaction. `points_awarded` records the payment. It is not what prevents a second one.
- A session that went stale or left its zone pays nothing. One that ended because its pause ran out still pays what was credited before the pause.

## Edge Cases
- Alumni can't start a session or send heartbeats, but they can always pause and stop, because nothing else would close the session of someone made an alumnus partway through. That stop pays nothing.
