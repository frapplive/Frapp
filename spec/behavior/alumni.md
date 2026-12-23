# Alumni rules

What someone changing alumni access has to know and can't get from the code or the tests: why the role takes things away, which paths let alumni through on purpose, and what fails open. The code and its tests are the record of the rest. The old text is in Git history at `c731e38`.

## Alumni Role
- Alumni is a stage of membership, not a permission: holding the role takes things away, so a member who still does chapter work should not carry it.

### Enforcement
- The block on checking in, studying and similar lives in each service, not in the permission guard, because alumni hold `members:view` and the guard would let them through.
- An alumni member may still stop a study timer that was running when they became alumni, so it counts what they studied and not the full 3 hours.
- An event that names the member, or a role they hold, admits them to check-in, because that is the chapter's explicit choice.
- For the same reason alumni can't pick roles for themselves: an event listing a role lets its holders check in, and a self-picked role is not an officer's choice.
- Alumni an event doesn't name are left out of auto-absent, because they can neither check in nor excuse themselves.
- The role is found by its `system_key`, never its name, because chapters rename it.
- A chapter with no Alumni role fails open: nobody is blocked.
- Chat has no alumni rule. The channel's own settings decide who reads and posts (Paul, 2026-11-30).

## Alumni Directory
- `GET /v1/members` returns everyone, alumni included, because attendance, tasks, points and roles need the whole chapter. Clients split the list on `is_alumni`.
- A name search covers both members and alumni, so a person is found whichever list they are on.

## Donation Link
- Frapp only stores a link. It never takes or processes a donation.
