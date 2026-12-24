-- What arrived since the last run? Adds the new rows to lake.events and never
-- changes one that is there. It reads again from the day before the newest row
-- it has, so a run that failed, or a line Google was late with, is made good.
DECLARE since DATE DEFAULT (
  SELECT IFNULL(DATE_SUB(MAX(arrived_on), INTERVAL 1 DAY), DATE_SUB(CURRENT_DATE(), INTERVAL 14 DAY))
  FROM lake.events
  WHERE arrived_on >= DATE_SUB(CURRENT_DATE(), INTERVAL 14 DAY)
);

CREATE OR REPLACE TEMP TABLE arrived (
  id STRING, arrived_at TIMESTAMP, said_at TIMESTAMP, kind STRING, name STRING, person STRING, r STRING
);

-- Google makes this table when the first line arrives. Until then there is
-- nothing to load. (In the test its name has a prefix.)
IF EXISTS (
  SELECT 1 FROM lake_raw.INFORMATION_SCHEMA.TABLES WHERE ENDS_WITH(table_name, 'run_googleapis_com_stdout')
) THEN
  INSERT INTO arrived (id, arrived_at, said_at, kind, name, person, r)
  WITH line AS (
    SELECT
      timestamp AS arrived_at,
      FORMAT('%s/%d', insertId, IFNULL(n, 0)) AS place,
      JSON_VALUE(r, '$.id') AS id,
      SAFE_CAST(JSON_VALUE(r, '$.at') AS TIMESTAMP) AS said_at,
      JSON_VALUE(r, '$.kind') AS kind,
      JSON_VALUE(r, '$.name') AS name,
      JSON_VALUE(r, '$.person') AS person,
      r
    FROM lake_raw.run_googleapis_com_stdout
    LEFT JOIN UNNEST(JSON_QUERY_ARRAY(jsonPayload.rows)) AS r WITH OFFSET AS n
    -- scripts/gcp/lake-proof.sh sends its thousands of test lines the same way. They stay in lake_raw.
    WHERE timestamp >= TIMESTAMP(since) AND IFNULL(JSON_VALUE(r, '$.kind'), '') != 'proof'
  ),
  judged AS (
    SELECT *, id IS NOT NULL AND name IS NOT NULL AND (
      kind IN ('request', 'job', 'fact', 'state', 'act', 'screen', 'shown', 'check')
      OR (kind = 'forget' AND person IS NOT NULL)
    ) AS good
    FROM line
  )
  -- A row that is broken or of another kind is kept as `skipped`, with where it
  -- stood in the log and the kind it said, so it is counted once, on the day it came.
  SELECT
    IF(good, id, place), arrived_at, IF(good, said_at, NULL), IF(good, kind, 'skipped'), IF(good, name, IFNULL(kind, 'unreadable')),
    IF(good, person, NULL), IF(good, r, NULL)
  FROM judged;
END IF;

-- Google can start this job twice at once, and each would add the same rows.
-- Deleting nothing locks the table, so the second one fails and changes nothing.
BEGIN TRANSACTION;
DELETE FROM lake.events WHERE FALSE;
INSERT INTO lake.events (
  id, arrived_on, happened_at, kind, name, outcome, code, ms, person, chapter,
  app, platform, version, api_commit, request_id, sentry_id, facts, visit, seq, target, screen, update_id, team
)
SELECT
  id,
  DATE(arrived_at),
  -- A phone sends a row up to seven days late, and its clock can be wrong.
  CASE
    WHEN said_at BETWEEN TIMESTAMP_SUB(arrived_at, INTERVAL 8 DAY) AND arrived_at THEN said_at
    -- A time cut to the day belongs to a feature that never says who. It stays cut.
    WHEN said_at = TIMESTAMP_TRUNC(said_at, DAY) THEN TIMESTAMP_TRUNC(arrived_at, DAY)
    ELSE arrived_at
  END,
  kind,
  name,
  JSON_VALUE(r, '$.outcome'),
  JSON_VALUE(r, '$.code'),
  SAFE_CAST(JSON_VALUE(r, '$.ms') AS INT64),
  person,
  JSON_VALUE(r, '$.chapter'),
  JSON_VALUE(r, '$.app'),
  JSON_VALUE(r, '$.platform'),
  JSON_VALUE(r, '$.version'),
  JSON_VALUE(r, '$.api_commit'),
  JSON_VALUE(r, '$.request_id'),
  JSON_VALUE(r, '$.sentry_id'),
  JSON_VALUE(r, '$.facts'),
  JSON_VALUE(r, '$.visit'),
  SAFE_CAST(JSON_VALUE(r, '$.seq') AS INT64),
  SAFE_CAST(JSON_VALUE(r, '$.target') AS INT64),
  JSON_VALUE(r, '$.screen'),
  JSON_VALUE(r, '$.update_id'),
  JSON_VALUE(r, '$.team') = 'true'
FROM arrived
WHERE kind != 'forget'
  AND (person IS NULL OR person NOT IN (SELECT person FROM lake.forgotten))
  -- Google can deliver a line twice, and a phone can send a row again for seven days.
  AND id NOT IN (SELECT id FROM lake.events WHERE arrived_on >= DATE_SUB(since, INTERVAL 8 DAY))
QUALIFY ROW_NUMBER() OVER (PARTITION BY id ORDER BY arrived_at) = 1;
COMMIT TRANSACTION;
