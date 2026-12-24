-- Does each answer say what the records hold? A new answer adds here the rows it
-- needs and one ASSERT. After this file, lake-deploy.mjs looks in every answer
-- for a row, and for anything in it that leads to a person.

-- Jobs in the last hour. One runs every minute and is up to 50 seconds slow: three
-- of its rows are lost, and one run was in two copies of the API. One runs every
-- five minutes. One runs every half minute, and a quarter of its rows are lost.
-- The AI ran every minute for ten minutes, and once half an hour before.
INSERT INTO lake_check.raw_run_googleapis_com_stdout (timestamp, insertId, jsonPayload)
SELECT ended, id, STRUCT('[' || made_up(id, ended, 'job', name, NULL, ms) || ']')
FROM (
  SELECT id, name, ms, TIMESTAMP_ADD(TIMESTAMP_TRUNC(now, MINUTE), INTERVAL ms - 1000 * seconds_ago MILLISECOND) AS ended
  FROM (
    SELECT FORMAT('minute-%d-%d', n, copy) AS id, 'every-minute' AS name, 60 * n AS seconds_ago, 10000 * MOD(n, 6) AS ms
    FROM UNNEST(GENERATE_ARRAY(1, 60)) AS n, UNNEST([1, 2]) AS copy
    WHERE n NOT IN (20, 30, 31) AND (copy = 1 OR n = 10)
    UNION ALL
    SELECT FORMAT('five-%d', n), 'every-five-minutes', 300 * n, 5 FROM UNNEST(GENERATE_ARRAY(1, 12)) AS n
    UNION ALL
    SELECT FORMAT('half-%d', n), 'every-half-minute', 30 * n, 5 FROM UNNEST(GENERATE_ARRAY(1, 120)) AS n WHERE MOD(n, 4) != 1
    UNION ALL
    SELECT FORMAT('ai-%d', n), 'ai-run-corpus-index', 60 * n, 5 FROM UNNEST([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 41]) AS n
  )
);

CALL lake_check.sql_hourly();
ASSERT (
  SELECT minute_jobs_landed = 57 AND minute_jobs_due = 60 AND skipped = 3 AND updated_at >= now
    AND newest_row_at = TIMESTAMP_SUB(TIMESTAMP_TRUNC(now, MINUTE), INTERVAL 50 SECOND)
  FROM lake_check.answers_pulse
) AS 'answers.pulse has the newest row, each lost run of the every-minute job, and every skipped row, however late';
