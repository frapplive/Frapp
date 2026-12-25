-- Where are the records kept? `events` has one row for each thing that happened.
-- `forgotten` has the code of everyone who deleted their account.
CREATE TABLE IF NOT EXISTS lake.events (
  id STRING NOT NULL,
  arrived_on DATE NOT NULL OPTIONS (description = 'The day Google got the row. Only the day: some rows may not say more.'),
  happened_at TIMESTAMP NOT NULL OPTIONS (description = 'By the clock of whoever wrote it, unless that cannot be true.'),
  kind STRING NOT NULL OPTIONS (description = '`skipped` is a row load.sql could not keep.'),
  name STRING NOT NULL,
  outcome STRING,
  code STRING,
  ms INT64,
  person STRING OPTIONS (description = 'A code, never an id.'),
  chapter STRING OPTIONS (description = 'A code, never an id.'),
  app STRING,
  platform STRING,
  version STRING,
  api_commit STRING,
  request_id STRING,
  sentry_id STRING,
  facts STRING OPTIONS (description = 'One JSON object: words, numbers and yes or no.')
)
PARTITION BY arrived_on
CLUSTER BY kind, name
OPTIONS (partition_expiration_days = 720);

-- What rows say since the table was made. `seq`, `target` and `screen` are on the apps' rows only.
ALTER TABLE lake.events
  ADD COLUMN IF NOT EXISTS visit STRING OPTIONS (description = 'One launch of the phone app, or one load of the web app, for one account.'),
  ADD COLUMN IF NOT EXISTS seq INT64 OPTIONS (description = 'Its place in the visit. A gap is a row that never arrived.'),
  ADD COLUMN IF NOT EXISTS target INT64 OPTIONS (description = 'A write to the first, second or third different thing in the visit.'),
  ADD COLUMN IF NOT EXISTS screen STRING OPTIONS (description = 'Where it happened. Where it was opened from, for a screen.'),
  ADD COLUMN IF NOT EXISTS update_id STRING OPTIONS (description = 'The update the phone runs on top of its version.'),
  ADD COLUMN IF NOT EXISTS team BOOL OPTIONS (description = 'Whether the person is one of the Frapp team. Only on a row with a person.');

CREATE TABLE IF NOT EXISTS lake.forgotten (
  person STRING NOT NULL,
  forgotten_at TIMESTAMP NOT NULL,
  rows_removed INT64 NOT NULL OPTIONS (description = '0 is normal for someone whose rows never carried a code. For anyone else it means the code was wrong.')
);

-- Two answers that `chapters` and `weeks` have replaced (#8969).
DROP TABLE IF EXISTS answers.chapter_names;
DROP TABLE IF EXISTS answers.chapter_weeks;
