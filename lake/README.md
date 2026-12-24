# The lake

What happened in Frapp's API and apps, as rows in BigQuery that never say who: a person and a chapter are codes, and only a chapter's nightly row has its name. The API writes marked log lines, Google copies them to `lake_raw`, and once an hour `lake_sql.hourly()` runs the files here in this order. [`lake.sh`](../scripts/gcp/lake.sh) makes the datasets, the accounts and the hourly job.

| File | What it does |
| ---- | ------------ |
| `tables.sql` | The two tables: `lake.events`, one row for each thing that happened, kept 720 days, and `lake.forgotten` |
| `load.sql` | Adds what arrived since the last run, up to 14 days back, without the setup proof's test lines |
| `forget.sql` | Deletes the rows with the code of anyone who deleted their account, before anything is counted |
| `nights.sql` | Keeps the nights of the nightly count that arrived whole, for the answers about chapters |
| `answers/*.sql` | One question each: `answers/pulse.sql` makes the table `answers.pulse`. The console reads only these tables |
| `check/*.sql` | Proves the others on made-up records. Every deploy of a change starts with it |

## Adding to it

- **An answer** is one new file in `answers/`: a comment with the question, then one `SELECT` with no semicolon. Name it in small letters and `_`, because the name becomes the table's. In `check/answers.sql`, add the made-up rows it needs and one `ASSERT` on its numbers; that it has a row, and nothing that leads to a person, is checked by itself. Read as few days of `lake.events` as the question needs, by `arrived_on`: Google bills for each day read, every hour.
- **An answer from the nightly count**, the `state` rows, reads `whole_night`, which `nights.sql` makes, and never `lake.events`, where part of a night can be missing.
- **Removing an answer**: delete its file, and an owner drops its table by hand. Until then the old numbers stay.
- **A kind of row** goes in the list in `load.sql`. Until then its rows are counted as `skipped`.
- **A column** goes in `tables.sql`, `load.sql` and `made_up` in `check/load.sql`. One that leads to a person also goes in `LEADS_TO_A_PERSON` in `lake-deploy.mjs`. In `tables.sql` it is an `ALTER TABLE lake.events ADD COLUMN IF NOT EXISTS` below the `CREATE`, which never changes: a table that is there keeps the shape it was made with, and `check/` starts without one, so it can't notice.
- **A table with a person in it** needs its own `DELETE` in `forget.sql`, and its name in the last `ASSERT` of `check/forget.sql`.
- What a row can say, such as the words in `kind` and `outcome`, is in `packages/observability/src/row.ts`.

## How it reaches Google

Deploy production's `lake` job, after a merge that changed this folder ([`lake-deploy.mjs`](../scripts/ci/lake-deploy.mjs)). If that fails, the hourly job keeps the SQL it had and an `incident` issue tells the owner. Nothing runs this SQL before the merge, so ask someone who can open the production project to try it, as below, or expect its first run in that job.

- An answer: paste the file into BigQuery's editor, under `nights.sql` when it reads `whole_night`. Nothing in the lake changes.
- All of it, on the made-up records: `node scripts/ci/lake-deploy.mjs check | bq --project_id=<production project> --location=US query --use_legacy_sql=false`

## What it costs

A month of runs is about 144 GB with one chapter and 339 GB with 25, and Google gives 1,024 free. A day of lines is about 7 MB and 22 MB, and any table read is billed as at least 10. Forgetting someone rewrites each day they have rows in: 14 GB at most, with 25 chapters and all 720 days.

| MB in one run, at most | 1 chapter | 25 chapters |
| ---------------------- | --------: | ----------: |
| The last day loaded, whether there are lines at all, and anyone new to forget | 40 | 40 |
| Two days of lines | 15 | 47 |
| Adding them, against ten days of ids | 49 | 94 |
| The pulse | 11 | 23 |
| 32 days for the nights, and three answers from what they left | 82 | 260 |
| Together | 197 | 464 |
