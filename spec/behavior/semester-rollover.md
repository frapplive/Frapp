# Semester rollover rules

What someone changing the rollover has to know and can't get from the code or its tests, which are the record of everything else. The old text is in Git history at `c731e38`.

## On Rollover
- The archive and the promotion are one transaction, because an archive left without its promotion couldn't be retried: the once-a-month rule would refuse the second try.
- Find the two roles by `system_key`, never by name, because chapters rename system roles. If either role is missing, refuse the whole rollover instead of archiving with a promotion that did nothing.
- Promoting also needs `roles:manage`, because it rewrites roles across the chapter and a custom role can hold `semester:rollover` alone.
- Promotion is off on every new draft and never remembered, because it rewrites roles across the chapter.

## Historical Data
- The new semester starts the day after the last archive's last day, not at the moment someone pressed the button, because an archive owns its whole last day.
- Points, service hours, study hours and required events all read that one start. A second way of working it out would let two screens disagree about the same member.
- Before a chapter's first rollover, the semester is all of its history.
- Rollover deletes nothing. A total that drops to zero is a narrower window, not lost rows.

## Edge Cases
- One rollover per calendar month in UTC, not one per 30 days. Only the API checks this, with a read and then a write. No database constraint backs it, so two requests at once could both pass *(untested)*.
