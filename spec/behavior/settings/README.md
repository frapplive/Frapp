# Chapter settings rules

What someone changing Settings has to know and can't get from the code or the tests: who sees which page, what a switch may and may not touch, and what the log can't promise. The code and its tests are the record of the rest. The old text is in Git history at `c731e38`.

## Who sees what
- The setup pages need `chapter-config:view`. `chapter-config:manage` alone opens none of them, because the API reads and writes them behind `view`.
- Plan and billing needs only `billing:view`. A config viewer without it doesn't see the page.
- A tool, such as the points ledger or reports, shows for its own permission even when the member can't view the chapter's settings.
- While permissions load, nothing for officers is drawn, so no member sees a page appear and then go. A failed read shows an error and never a guess.
- Being offline is not a denial: the way into Settings stays and the page says it is offline.

## Search settings
- Search lists only what the viewer can open or change, so it never leads to a page that says someone else can.

## Chapter Tab (`?tab=org`)
- Changing the organization type resets modules and vocabulary, and is confirmed first for that reason. It never changes roles.
- The type is always read through `getArchetype()`, because a stored key can be missing or unknown and Settings must not crash on it.
- A cleared word or branding field is sent as `""`. The PATCH merges, so a key left out keeps its old value.

## Plan and billing (`?tab=billing`)
- Dues and member invoices have no screen in either app ([`billing.md` § Member Invoices](../billing.md#member-invoices-dues)).
- The phone shows the plan's status and dates, never its price or its name, and nothing on it leads to paying, because App Review was told that the app takes no payment.

## Module pages (`?tab=<module key>`)
- There is one answer to "is it on": on unless the stored value is `false`, as the guard enforces it. The type's defaults are never laid under it, because the page would then say off for what the guard allows.
- Modules held back for the beta are hidden by the apps and not by the config read, so a save can't store one as off by accident.
- Turning a module off hides it and deletes nothing.

## Privacy Tab
- The analytics opt-out is applied in each app and again on the server, so one missed check doesn't send anything.

## AI Tab
- Only the President changes the chapter's AI switches. The API checks it again.
- "Include channel messages" can be turned off while questions are off, so a President can clear what would be read later. It can't be turned on then.

## Audit Rules
- The log is not complete, so don't build a compliance check on it. The semester rollover writes no row (#2596), and a row is written after its change and not with it, so a failure can leave a change with no row (#1599).
- A row doesn't prove that something changed, because some writers log a save that changed nothing (#1605).
- A member joining or leaving a role by themselves is logged for the President only, because the log would otherwise fill with those picks.
- Rows for the President only are filtered in the API and go to the holder of the seeded President role, never to a permission a custom role could carry.
- A new kind of log row needs its phrase and its kind, or it shows as its raw key.
- The log is a page and not a chat channel (Paul, 2026-11-21), because the channel put a copy in front of every member.
