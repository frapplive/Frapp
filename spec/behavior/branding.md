# Chapter branding rules

What someone changing a chapter's logo, mark or color has to know and can't get from the code or the tests. The code and its tests are the record of the rest. The old text is in Git history at `c731e38`.

## Logo
- Every upload gets a new storage key, because a fixed key would swap the picture before the confirm step checked and audited it.
- Confirming deletes only the replaced file and leftovers more than a day old, because a newer file may be another officer's upload still in progress. It deletes after the update lands, because a failed update would otherwise leave the chapter pointing at nothing.
- An app that shrinks a logo saves it as PNG or JPEG, never WebP, because the PDF reports can embed only those two.
- The member directory doesn't show the logo (Paul, 2026-09-29).

## Chapter mark
- The Greek letters can be turned off, because some organizations by custom don't display them. Turning them off hides them and deletes nothing, and a chapter that never chose shows them.
- `resolveChapterMark` doesn't know which organizations hide their letters. A surface that calls it directly shows them, so read the mark through `chapterMarkFor`, or turn the letters off by the organization's name first (#3459).
- The length limit on the short name is not repeated in a zod schema, because zod and the API's validator count some emoji differently.
- A client skips a stored value of the wrong type and keeps the rest, because refusing the whole branding would blank the nav for every member.
- Organization colors are looked up by name, never by letters, because some organizations don't display theirs.

## Accent Color
- `branding.colors.accent` is the source. The `accent_color` column is a mirror of it.
- Saving an accent runs no contrast check, because most organization colors are light, and the form sends back the stored value, so a check would block unrelated edits. The palette engine makes the text colors readable instead.
- House gold belongs to surfaces with no chapter (Paul, 2026-11-04) and to Ask. Inside a chapter it is only what shows when the chapter's palette is missing.

## Brand Boundaries
- Frapp's own mark never takes a chapter's accent.
- Sign-in stays in Frapp's brand, because no chapter is known yet.
