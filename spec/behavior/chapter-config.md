# Chapter config rules

What someone changing the chapter profile or config routes has to know and can't get from the code or the tests. The code and its tests are the record of the rest. The old text is in Git history at `c731e38`.

## PATCH /chapters/:id/config
- Any write to `branding` recomputes the palette, changed color or not, because the write stores the whole merged branding as it was read, accent included.
- Custom fields are not written here. They have their own routes.
- A module is reported the way the guard enforces it, not with the type's defaults laid under it, so Settings never says off for what the guard allows.

## PATCH /chapters/current — core chapter profile
- An accent change goes through this route, so the column and `branding.colors.accent` move together. The exception is an explicit `accent_color: null`, which clears the column and leaves the branding value: a known gap (#1601).
- Only fields that really changed are audited. A missing mirror is not a change, and two hex values that differ only in case are the same color.
- The audit rows are written after the update and not in one transaction, so a failed audit write leaves a change with no record, and a retry finds nothing changed and writes no row either. This is a known gap (#1599), so never treat the log as complete.

### The logo routes
- Every logo confirm writes an audit row, even one that changes nothing, because a spare row costs less than a missed change.

## POST /chapters/:id/theme-palette
- The palette is saved only if the accent it was made from is still the stored one. After losing that race, the palette in the response is not the stored one, so a caller must read it again.
