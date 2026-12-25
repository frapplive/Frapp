# The lake

What happened in Frapp's API and apps, as rows in BigQuery that never say who: a person and a chapter are codes, and only a chapter's nightly row has its name. The API writes marked log lines, Google copies them to `lake_raw`, and once an hour `lake_sql.hourly()` runs the files here in this order. [`lake.sh`](../scripts/gcp/lake.sh) makes the datasets, the accounts and the hourly job.

| File | What it does |
| ---- | ------------ |
| `tables.sql` | The two tables: `lake.events`, one row for each thing that happened, kept 720 days, and `lake.forgotten` |
| `load.sql` | Adds what arrived since the last run, up to 14 days back, without the setup proof's test lines |
| `forget.sql` | Deletes the rows with the code of anyone who deleted their account, before anything is counted |
| `nights.sql` | Keeps the nights of the nightly count that arrived whole, and what each chapter did week by week, for the answers about chapters |
| `tries.sql` | What people tried in the last seven days, and what of it went wrong. Every rule for that is here, and the answers only count |
| `answers/*.sql` | One question each: `answers/pulse.sql` makes the table `answers.pulse`. A person reads only these tables, on [the dashboard](#the-dashboard) |
| `check/*.sql` | Proves the others on made-up records. Every deploy of a change starts with it |

## Adding to it

- **An answer** is one new file in `answers/`: a comment with the question, then one `SELECT` with no semicolon. Name it in small letters and `_`, because the name becomes the table's. In `check/answers.sql`, or `check/tries.sql` for what people tried, add the made-up rows it needs and one `ASSERT` on its numbers; that it has a row, and nothing that leads to a person, is checked by itself. Read as few days of `lake.events` as the question needs, by `arrived_on`: Google bills for each day read, every hour.
- **An answer from the nightly count**, the `state` rows, reads `whole_night`, which `nights.sql` makes, and never `lake.events`, where part of a night can be missing.
- **An answer about what people tried or what went wrong** reads what `tries.sql` makes and never `lake.events`, so that no two answers count differently.
- **What counts as going wrong** is one rule in `tries.sql`, with a made-up story in `check/tries.sql` that it catches and one that it only just doesn't.
- **Removing an answer**: delete its file, and drop its table at the end of `tables.sql`. Take that line out again once it has run.
- **A kind of row** goes in the list in `load.sql`. Until then its rows are counted as `skipped`.
- **A column** goes in `tables.sql`, `load.sql` and `made_up` in `check/load.sql`. One that leads to a person also goes in `LEADS_TO_A_PERSON` in `lake-deploy.mjs`. In `tables.sql` it is an `ALTER TABLE lake.events ADD COLUMN IF NOT EXISTS` below the `CREATE`, which never changes: a table that is there keeps the shape it was made with, and `check/` starts without one, so it can't notice.
- **A table with a person in it** needs its own `DELETE` in `forget.sql`, and its name in the last `ASSERT` of `check/forget.sql`.
- What a row can say, such as the words in `kind` and `outcome`, is in `packages/observability/src/row.ts`.

## How it reaches Google

Deploy production's `lake` job, after a merge that changed this folder ([`lake-deploy.mjs`](../scripts/ci/lake-deploy.mjs)). If that fails, the hourly job keeps the SQL it had and an `incident` issue tells the owner. Nothing runs this SQL before the merge, so ask someone who can open the production project to try it, as below, or expect its first run in that job.

- An answer: paste the file into BigQuery's editor, under `nights.sql` or `tries.sql` when it reads what they make. Nothing in the lake changes.
- All of it, on the made-up records: `node scripts/ci/lake-deploy.mjs check | bq --project_id=<production project> --location=US query --use_legacy_sql=false`

## The dashboard

The owner reads the answers in a Data Studio report, Google's free one (it was called Looker Studio). It is made by hand in Google and isn't in this repository, so an answer or a column renamed here breaks its chart until the report is changed too.

| Page | Reads |
| ---- | ----- |
| Every page | `pulse`, for how long ago the newest record is from |
| Problems | `causes`, `days` |
| Chapters | `chapters`, `weeks` |
| Usage | `pages`, `activity` |

## What it costs

A month of runs is about 290 GB with one chapter and 1,150 GB with 25. Google gives 1,024 free, and the next thousand costs about six dollars. A day of lines is about 8 MB and 54 MB, and any table read is billed as at least 10. Forgetting someone rewrites each day they have rows in: 14 GB at most, with 25 chapters and all 720 days. Opening the dashboard reads a few megabytes.

| MB in one run, at most, with 30 active members a chapter | 1 chapter | 25 chapters |
| -------------------------------------------------------- | --------: | ----------: |
| The last day loaded, whether there are lines at all, and anyone new to forget | 40 | 47 |
| Two days of lines | 18 | 114 |
| Adding them, against ten days of ids | 53 | 196 |
| The pulse | 12 | 52 |
| 32 days for the nights, and three answers from what they left | 125 | 606 |
| Eight days, twice, for what people tried, and three answers from that | 151 | 567 |
| Together | 398 | 1,584 |
