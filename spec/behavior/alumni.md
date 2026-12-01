# Alumni Features

## Alumni Role

Alumni is a system role seeded on chapter creation with limited default permissions: chat, wherever each channel's lists admit them, and view member directory — the seeded set is stated exactly below. No study hours and no event check-in, the two paths where a member earns points without an officer signing off. An officer can still adjust an alumnus's points ([`points.md` § Admin Adjustments](points.md#admin-adjustments)).

### Enforcement

Alumni status is a **lifecycle state, not a permission level** — holding the Alumni role is what restricts, so a member who still needs to act operationally should not carry it. The seeded Alumni permission set (`members:view`, `alumni:post`) is deliberately not the mechanism: `members:view` satisfies the same permission gate active members pass, so the restrictions are enforced in the domain services rather than by the permission guard. `alumni:post` no longer decides who posts anywhere (#3722, and the Alumni posting rule went on 2026-11-30); see [`rbac.md`](rbac.md) for what still reads it.

Enforced restrictions:

- **Study hours** — starting a session or sending a heartbeat returns `403 Forbidden`, so no minutes accrue and the STUDY award is never reached. **Stopping is deliberately allowed**: nothing else moves a session out of ACTIVE (expiry is computed lazily inside heartbeat/stop, there is no sweeper), so denying the stop would strand a session forever for anyone granted the Alumni role mid-session — and block them from ever starting another. An alumnus closing a session completes it with **no points awarded**.
- **Event check-in** — checking in returns `403 Forbidden`, before the atomic attendance + ATTENDANCE points write. **Exception:** an event that lists a role of theirs, or names them one by one (#6304), as required or optional ([attendance by role](events.md#event-creation)) is an explicit chapter decision about who attends, so an alumni-facing event (e.g. homecoming) that lists the Alumni role stays reachable — the role check governs, not the lifecycle rule. For the same reason alumni are **excluded from auto-absent marking** when only the event's default, not a role of theirs or their own name, makes them required: they can neither check in nor self-excuse, so including them would hand every alumnus a guaranteed ABSENT record on every mandatory event.
- **Chat posting** — no rule of its own since 2026-11-30. A channel's **Who can see** and **Who can post** decide what an alumnus reads and posts, exactly as for any member ([who can see and post](chat/README.md#who-can-see-and-post)). To keep grads out of a channel, or let them read it without posting, an officer sets that channel's lists.

  *Until 2026-11-30 holding the Alumni role let a member post only in direct conversations and in channels whose lists named the Alumni role or its tier, whatever the channel's settings said. Paul's chapter found every grad could read the chapter's open channels and post in none, and no screen said why; Paul picked "the channel's settings decide" over keeping the rule and showing it (2026-11-30).*

If a chapter has no Alumni role, the checks above fail open to the caller's normal permissions rather than denying everyone.

> **Role identity:** the Alumni role is resolved by its stable `roles.system_key` (`ALUMNI`), not by name, so renaming it does not affect these restrictions — see [`rbac.md`](rbac.md#role-lifecycle). One legacy exception: a chapter that renamed the role *before* `system_key` was introduced has no key on it and keeps the fail-open behavior above.

## Alumni Directory

- A separate, searchable directory of alumni members.
- **Actives and alumni don't overlap.** The directory's Actives list and count are the chapter minus its alumni, and its Alumni list is `GET /v1/alumni`. A member is an alumnus when they hold the Alumni role, resolved by `system_key` as under Role identity above. Every member profile carries that answer as `is_alumni`, computed by the same lookup that builds `GET /v1/alumni`, so the two lists can't both count one member (#2484). A chapter whose Alumni role has no key has no alumni on either count. `GET /v1/members` itself still returns everyone: its other readers (attendance, tasks, points, roles) need the whole chapter. Name search is not split: on web and mobile it spans both lists, since it is the directory's only name, email and custom-field search.
- In addition to the standard profile fields (name, role, join date), alumni can self-report: graduation year, current city, and current company/organization.
- The alumni directory is visible to all chapter members (active and alumni).
- Search/filter by graduation year, city, or company. The filters pick from the values the alumni have reported, one option per value with case, accents and punctuation folded, and narrow the list on the device by exact match on that value (#6265); `GET /v1/alumni` still takes them as free text (`graduation_year`, partial `city` and `company`) for app builds from before #6265.

## Alumni Chat Channel

- A default `#alumni` channel is seeded on chapter creation alongside the other default channels (full definitions: [`chat/README.md` § Channels](chat/README.md#channels)).
- `#alumni` is ROLE_GATED: visible to members with the Alumni role AND active members. This allows current brothers and alumni to communicate.

## Donation Link

- Chapter settings include an optional `donation_url` field.
- If set, a "Support the Chapter" button/link appears in the mobile app for alumni members.
- Frapp does not process donations. The link opens an external URL (e.g. a university giving page or a Venmo link).
