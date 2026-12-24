-- Is the lake up to date, and is anything missing from it? One row, which every page reads first.
WITH day AS (
  SELECT kind, name, happened_at, ms
  FROM lake.events
  WHERE arrived_on >= DATE_SUB(CURRENT_DATE(), INTERVAL 1 DAY)
    AND happened_at > TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL 1 DAY)
),
-- When each scheduled job started, to the nearest half minute. A start counts
-- once, because two copies of the API overlap during a deploy.
started AS (
  SELECT DISTINCT name, DIV(UNIX_MILLIS(happened_at) - ms + 15000, 30000) AS half_minute
  FROM day
  WHERE kind = 'job'
    -- An AI run is a job too, but nothing schedules it: a busy hour would look like one.
    AND NOT STARTS_WITH(name, 'ai-run-')
),
gaps AS (
  SELECT name, half_minute, half_minute - LAG(half_minute) OVER (PARTITION BY name ORDER BY half_minute) AS gap
  FROM started
),
-- A job runs every minute when most of its starts are one minute apart. This
-- finds them until half of the rows are lost, and then `newest_row_at` and the counts say so.
every_minute AS (
  SELECT COUNT(*) AS landed, DIV(MAX(half_minute) - MIN(half_minute), 2) + 1 AS due
  FROM gaps
  GROUP BY name
  HAVING APPROX_QUANTILES(gap, 2)[OFFSET(1)] = 2
)
SELECT
  CURRENT_TIMESTAMP() AS updated_at,
  -- A job leaves a row within a second, so the newest row is also the newest to arrive.
  (SELECT MAX(happened_at) FROM lake.events WHERE arrived_on >= DATE_SUB(CURRENT_DATE(), INTERVAL 14 DAY)) AS newest_row_at,
  (SELECT SUM(landed) FROM every_minute) AS minute_jobs_landed,
  (SELECT SUM(due) FROM every_minute) AS minute_jobs_due,
  (SELECT COUNT(*) FROM day WHERE kind = 'skipped') AS skipped
