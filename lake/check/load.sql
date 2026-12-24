-- Does load.sql keep every good row, once, whatever reaches it? Made-up records
-- in the scratch dataset, where lake_raw.x is lake_check.raw_x, lake.x is
-- lake_check.lake_x and so on. answers.sql and then forget.sql go on from here.
DECLARE now TIMESTAMP DEFAULT CURRENT_TIMESTAMP();
DECLARE yesterday TIMESTAMP DEFAULT TIMESTAMP_SUB(now, INTERVAL 1 DAY);
DECLARE before STRING;

-- One row, as the API writes it. What could lead to a person starts with a word that says so.
CREATE TEMP FUNCTION made_up(id STRING, said_at TIMESTAMP, kind STRING, name STRING, person STRING, ms INT64) AS (
  TO_JSON_STRING(STRUCT(
    'row-' || id AS id, said_at AS `at`, kind, name, 'ok' AS outcome, 'full' AS code, ms, person, 'chapter-1' AS chapter,
    'web' AS app, 'ios' AS platform, '1.2.3' AS version, 'commit-1' AS api_commit,
    'request-1' AS request_id, 'sentry-1' AS sentry_id, '{"saved":{"tries":2}}' AS facts,
    'visit-1' AS visit, 3 AS seq, 1 AS target, 'tasks/[id]' AS screen, 'update-1' AS update_id, TRUE AS team
  ))
);

-- What an earlier check left behind is no part of this one.
FOR old IN (SELECT table_name FROM lake_check.INFORMATION_SCHEMA.TABLES) DO
  EXECUTE IMMEDIATE FORMAT('DROP TABLE lake_check.%s', old.table_name);
END FOR;

-- Google makes the raw table when the first line arrives.
CALL lake_check.sql_hourly();
ASSERT (SELECT newest_row_at IS NULL AND skipped = 0 FROM lake_check.answers_pulse) AS 'the hourly job works before the first line';
CREATE TABLE lake_check.raw_run_googleapis_com_stdout (
  timestamp TIMESTAMP, insertId STRING, jsonPayload STRUCT<`rows` STRING>
) PARTITION BY DATE(timestamp);

-- The last run that worked was eleven days ago.
INSERT INTO lake_check.raw_run_googleapis_com_stdout (timestamp, insertId, jsonPayload)
SELECT arrived, 'line-0', STRUCT('[' || made_up('first', arrived, 'state', 'POST /v1/things', 'person-a', 120) || ']')
FROM UNNEST([TIMESTAMP_SUB(now, INTERVAL 11 DAY)]) AS arrived;
CALL lake_check.sql_hourly();

-- `arrived` and `said` are minutes ago: when Google got the line, and when its row says it happened.
INSERT INTO lake_check.raw_run_googleapis_com_stdout (timestamp, insertId, jsonPayload)
SELECT
  TIMESTAMP_SUB(now, INTERVAL arrived MINUTE), line,
  STRUCT('[' || made_up(id, TIMESTAMP_SUB(now, INTERVAL said MINUTE), kind, 'POST /v1/things', person, 120) || ']')
FROM UNNEST([
  STRUCT('line-1' AS line, 10080 AS arrived, 'missed' AS id, 10080 AS said, 'fact' AS kind, 'person-b' AS person),
  ('line-2', 60, 'save', 61, 'request', 'person-a'),
  ('line-2', 60, 'save', 61, 'request', 'person-a'),    -- Google can deliver a line twice
  ('line-3', 59, 'unknown', 2880, 'new-kind', 'person-a'), -- a kind the lake does not know, two days late
  ('line-12', 59, 'proof', 59, 'proof', 'person-a'),    -- a test line, which is no record
  ('line-4', 58, 'late', 1440, 'fact', 'person-b'),     -- a phone that was offline for a day
  ('line-5', 57, 'ahead', -60, 'fact', 'person-b'),     -- a phone with its clock an hour ahead
  ('line-6', 56, 'behind', 525600, 'fact', 'person-b')  -- and one a year behind
]);
-- A line cut short, and a row without an id beside a good one. Both lines come twice.
INSERT INTO lake_check.raw_run_googleapis_com_stdout (timestamp, insertId, jsonPayload)
SELECT TIMESTAMP_SUB(now, INTERVAL 55 MINUTE), line, STRUCT(sent)
FROM UNNEST([1, 2]) AS delivery, UNNEST([
  STRUCT('line-7' AS line, '[{"id":"row-cut' AS sent),
  ('line-8', '[' || made_up('beside', now, 'request', 'GET /v1/things', 'person-a', 5) || ',{"kind":"request","name":"x","person":"person-a"}]')
]);
-- A feature that never says who cuts its time to the day. This one has the clock a year behind.
INSERT INTO lake_check.raw_run_googleapis_com_stdout (timestamp, insertId, jsonPayload)
SELECT TIMESTAMP_SUB(now, INTERVAL 54 MINUTE), 'line-9', STRUCT('[' || made_up('quiet', cut, 'fact', 'vote', NULL, 5) || ']')
FROM UNNEST([TIMESTAMP_TRUNC(TIMESTAMP_SUB(now, INTERVAL 365 DAY), DAY)]) AS cut;

CALL lake_check.sql_hourly();
ASSERT (
  SELECT STRING_AGG(id ORDER BY id) = 'row-ahead,row-behind,row-beside,row-first,row-late,row-missed,row-quiet,row-save'
  FROM lake_check.lake_events WHERE kind != 'skipped'
) AS 'every good row is there once';
ASSERT (
  SELECT STRING_AGG(name ORDER BY name) = 'new-kind,request,unreadable' AND LOGICAL_AND(person IS NULL AND facts IS NULL)
  FROM lake_check.lake_events WHERE kind = 'skipped'
) AS 'a broken row, an unknown kind and an unreadable line are each there once as skipped, and say nothing. A test line is not there';
ASSERT (
  SELECT made_up('save', TIMESTAMP_SUB(now, INTERVAL 61 MINUTE), 'request', 'POST /v1/things', 'person-a', 120) = TO_JSON_STRING(STRUCT(
    id, happened_at AS `at`, kind, name, outcome, code, ms, person, chapter,
    app, platform, version, api_commit, request_id, sentry_id, facts, visit, seq, target, screen, update_id, team
  ))
  FROM lake_check.lake_events WHERE id = 'row-save'
) AS 'a row keeps everything it said';
ASSERT (
  SELECT LOGICAL_AND(happened_at = CASE id
    WHEN 'row-late' THEN TIMESTAMP_SUB(now, INTERVAL 1 DAY)
    WHEN 'row-ahead' THEN TIMESTAMP_SUB(now, INTERVAL 57 MINUTE)
    WHEN 'row-behind' THEN TIMESTAMP_SUB(now, INTERVAL 56 MINUTE)
    WHEN 'row-quiet' THEN TIMESTAMP_TRUNC(TIMESTAMP_SUB(now, INTERVAL 54 MINUTE), DAY)
  END) FROM lake_check.lake_events WHERE id IN ('row-late', 'row-ahead', 'row-behind', 'row-quiet')
) AS 'a time that can be true is kept, any other is when the row arrived, and one cut to the day stays cut';

-- A phone sends last week's row again, and Google hands over a line a day late.
SET before = (SELECT TO_JSON_STRING(ARRAY_AGG(e ORDER BY id)) FROM lake_check.lake_events AS e);
INSERT INTO lake_check.raw_run_googleapis_com_stdout (timestamp, insertId, jsonPayload)
VALUES
  (now, 'line-10', STRUCT('[' || made_up('missed', TIMESTAMP_SUB(now, INTERVAL 7 DAY), 'fact', 'POST /v1/things', 'person-b', 120) || ']')),
  (yesterday, 'line-11', STRUCT('[' || made_up('held-up', yesterday, 'fact', 'POST /v1/things', 'person-b', 120) || ']'));
CALL lake_check.sql_hourly();
ASSERT (
  SELECT TO_JSON_STRING(ARRAY_AGG(e ORDER BY id)) = before FROM lake_check.lake_events AS e WHERE id != 'row-held-up'
) AS 'another run changes nothing, and neither does a row sent again';
ASSERT EXISTS (SELECT 1 FROM lake_check.lake_events WHERE id = 'row-held-up') AS 'a line Google was a day late with is there';
