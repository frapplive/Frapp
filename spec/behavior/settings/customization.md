# Customization settings rules

What someone changing the accent, roles, member fields or workflow settings has to know and can't get from the code or the tests. The code and its tests are the record of the rest. The old text is in Git history at `c731e38`.

## Accent (a page of Chapter, `?tab=theme`)
- A chapter sets one color, the seed. Every accent shade comes from it, and backgrounds, borders and text are never branded.

## Roles Tab
- Saving a role's details never sends its `permissions`, so a switch someone flipped since the page opened isn't rolled back.
- Viewing as a role is a look and not a boundary: the app holds writes back, and the API still answers as the officer.
- These pages don't need `chapter-config:view`, because roles and tiers are not chapter config. A `roles:manage` holder without it must still reach them.
- What the rank rules would refuse is shown disabled with the reason. The API stays the authority.

## Fields Tab
- A field's `key` and `type` can't change after it is made, because the values members already saved would no longer fit.
- The fields a new chapter starts with are the one write that isn't logged, because nobody has acted yet. Don't route them through the usual service.
- A new field goes last, never at a fixed position, so it doesn't land among the starting ones.
- Each chapter owns its copy of a field's options, so one chapter's edit never reaches another's.

## Workflows
- Only `wf_hours_receipt` does anything. The other keys are stored and returned, and nothing reads them.
- When a workflow can't be read, the shared default applies, so a chapter that chose otherwise gets the wrong policy until reads recover. The config endpoint fails instead, because it saves back what it read.
- Wiring `wf_budget_approval` needs a default per organization type, because its threshold differs between them and the shared list holds one.
