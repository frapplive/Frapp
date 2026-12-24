-- What lake-proof-writer.cjs says it wrote in this run, against what arrived.
-- Nothing may be missing after a normal end or a deploy, and at most 1 line in
-- 200 after a crash or running out of memory (frapplive/Frapp#8969).
WITH line AS (
  SELECT
    timestamp AS written_at,
    JSON_VALUE(r, '$.ending') AS ending,
    JSON_VALUE(r, '$.boot') AS boot,
    CAST(JSON_VALUE(r, '$.n') AS INT64) AS n,
    CAST(JSON_VALUE(r, '$.wrote') AS INT64) AS wrote,
    CAST(JSON_VALUE(r, '$.slowest_ms') AS INT64) AS slowest_ms
  FROM lake_raw.run_googleapis_com_stdout, UNNEST(JSON_QUERY_ARRAY(jsonPayload.rows)) AS r
  WHERE timestamp > TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL 1 HOUR)
    AND JSON_VALUE(r, '$.kind') = 'proof'
    AND JSON_VALUE(r, '$.run') = @run
),
copy AS (
  SELECT ending, MIN(written_at) AS started, MAX(wrote) AS wrote, COUNT(DISTINCT n) AS arrived,
    COUNT(n) - COUNT(DISTINCT n) AS repeated, MAX(slowest_ms) AS slowest_ms
  FROM line
  GROUP BY ending, boot
)
SELECT ending, wrote, arrived, wrote - arrived AS missing, repeated, slowest_ms,
  CASE
    WHEN wrote IS NULL THEN 'LOST ITS LAST LINE'
    WHEN wrote - arrived <= IF(ending IN ('exit', 'stop'), 0, wrote / 200) THEN 'ok'
    ELSE 'TOO MANY LOST'
  END AS result
FROM copy
ORDER BY started
