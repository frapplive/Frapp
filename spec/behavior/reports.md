# Reports and export rules

What someone changing reports has to know and can't get from the code or the tests. The code and its tests are the record of the rest. The old text is in Git history at `c731e38`.

## Points report time window
- The points report and the leaderboard compute their window with the same function, so the numbers an officer exports match the ones on screen.
- An unknown window is a 400, never a silent fallback to all time.

## Export Flow
- The reports bucket has no storage policies. A file is reached only through a signed link the API makes.
- Every spreadsheet cell goes through one writer that makes formulas inert, because a member's name is text someone else opens in Excel.
- The writer also quotes semicolons, because Excel splits on them where the list separator is `;`.

### Retention
- Members are told a report is kept for 24 hours, so changing the constant changes a promise.
- The sweep keeps a file whose age it can't read, because treating it as old could delete one someone is still downloading.
- Deleting an account clears every report of every chapter the member is still in, because one person can't be taken out of a finished PDF. If that fails, or they had already left a chapter, the 24-hour sweep removes the file.

### Text degradation
- The standard PDF fonts cover only Latin-1, so other text is folded. An invisible character must never become visible, and a fold must never make a different value: 1⅓ becomes `1 1/3`, never `113`.
- A notice printed in the PDF is plain ASCII, because a warning sign would fold to `?`.

### Row limits
- The cap on rows is there because a PDF is drawn on the API's event loop, so a bigger one stalls every other request.
- A cut-off report always says so, in the response and on the PDF itself. A roster's point balances have a separate limit and their own notice, because hitting it makes balances wrong and not the list short.
- A CSV file carries no such marker inside it, on purpose, because an extra line would break the programs that read it.
- The notice in the headers is reduced to ASCII, because Node throws on typographic characters in a header and the export would fail.
- `row_count` is the number of rows printed, not the number that exist.
- A long report is read in pages and not as one snapshot, so a change made during the read can show. A report is a summary, not a ledger.

### Unsupported formats
- A format the API doesn't make is a 400, never another format under the name asked for.
