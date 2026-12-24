# Alumni rules

What someone changing alumni access has to know and can't get from the code or the tests: what alumni start without, and what stays tied to the role whatever the chapter changes. The code and its tests are the record of the rest. The old text is in Git history at `c731e38`.

## Alumni Role
- Alumni is a stage of membership, not a permission.
- Alumni start left out of events and tasks for everyone, study hours and points, because the role's four switches start off. A chapter turns any of them on, as on any role ([`rbac.md` § Included in](rbac.md#included-in)). Events made before the switches treat alumni as they did ([`events.md` § Who everyone leaves out](events.md#who-everyone-leaves-out)).
- These stay with the role and no switch changes them:
  - Its holders are on the Directory's Alumni list, not the Actives one, and aren't in the chapter house.
  - It is one of the three base roles, so giving it takes away New Member or Actives.
  - It can't be lifted above the Actives tier ([`rbac.md` § The Everyone role](rbac.md#the-everyone-role)).
- The role is found by its `system_key`, never its name, because chapters rename it.
- Chat has no alumni rule. The channel's own settings decide who reads and posts (Paul, 2026-11-30).

## Alumni Directory
- `GET /v1/members` returns everyone, alumni included, because attendance, tasks, points and roles need the whole chapter. Clients split the list on `is_alumni`.
- A name search covers both members and alumni, so a person is found whichever list they are on.

## Donation Link
- Frapp only stores a link. It never takes or processes a donation.
