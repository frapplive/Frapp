-- Is someone who deleted their account gone for good, and nobody else? Goes on
-- with the records of load.sql and answers.sql.

SET before = (SELECT TO_JSON_STRING(ARRAY_AGG(e ORDER BY id)) FROM lake_check.lake_events AS e WHERE IFNULL(person, '') != 'person-a');

-- person-a deletes their account. The list also names someone with no rows, one
-- entry has no code, and one more row of person-a arrives in the same hour.
INSERT INTO lake_check.raw_run_googleapis_com_stdout (timestamp, insertId, jsonPayload)
SELECT now, 'line-' || id, STRUCT('[' || made_up(id, now, kind, 'any', person, NULL) || ']')
FROM UNNEST([
  STRUCT('forget-1' AS id, 'forget' AS kind, 'person-a' AS person),
  ('forget-2', 'forget', 'person-z'),
  ('forget-3', 'forget', NULL),
  ('same-hour', 'fact', 'person-a')
]);
CALL lake_check.sql_hourly();
ASSERT NOT EXISTS (SELECT 1 FROM lake_check.lake_events WHERE person = 'person-a') AS 'a forgotten person has no row left';
ASSERT (
  SELECT STRING_AGG(FORMAT('%s %d', person, rows_removed) ORDER BY person) = 'person-a 4,person-z 0' FROM lake_check.lake_forgotten
) AS 'what was removed is counted, for each code';
ASSERT (
  SELECT TO_JSON_STRING(ARRAY_AGG(e ORDER BY id)) = before FROM lake_check.lake_events AS e WHERE id != 'line-forget-3/0'
) AND EXISTS (
  SELECT 1 FROM lake_check.lake_events WHERE id = 'line-forget-3/0' AND kind = 'skipped'
) AS 'nobody else lost a row, and an entry without a code is skipped';

-- The next night's list has person-a again and someone new.
INSERT INTO lake_check.raw_run_googleapis_com_stdout (timestamp, insertId, jsonPayload)
SELECT now, 'line-' || id, STRUCT('[' || made_up(id, now, 'forget', 'any', person, NULL) || ']')
FROM UNNEST([STRUCT('forget-4' AS id, 'person-a' AS person), ('forget-5', 'person-y')]);
CALL lake_check.sql_hourly();
ASSERT (
  SELECT STRING_AGG(FORMAT('%s %d', person, rows_removed) ORDER BY person) = 'person-a 4,person-y 0,person-z 0' FROM lake_check.lake_forgotten
) AS 'a code seen before stays as it was';

-- An hour later person-a's phone sends one more row.
INSERT INTO lake_check.raw_run_googleapis_com_stdout (timestamp, insertId, jsonPayload)
VALUES (now, 'line-next-day', STRUCT('[' || made_up('next-day', now, 'fact', 'any', 'person-a', NULL) || ']'));
CALL lake_check.sql_hourly();
ASSERT NOT EXISTS (SELECT 1 FROM lake_check.lake_events WHERE person = 'person-a') AS 'a forgotten person never comes back';

ASSERT (
  SELECT STRING_AGG(table_name ORDER BY table_name) = 'lake_events,lake_forgotten'
  FROM lake_check.INFORMATION_SCHEMA.COLUMNS WHERE STARTS_WITH(table_name, 'lake_') AND column_name = 'person'
) AS 'forget.sql deletes from every table in lake that holds a person';
