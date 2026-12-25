-- How much did people try on each of the last seven days, and how much went wrong? What went wrong adds up to the `times` in `causes`.
WITH week AS (
  SELECT CURRENT_DATE('America/New_York') AS last_day, DATE_SUB(CURRENT_DATE('America/New_York'), INTERVAL 6 DAY) AS first_day
)
SELECT day, COUNTIF(NOT wrong) AS tries, COUNTIF(wrong) AS problems
FROM week
CROSS JOIN UNNEST(GENERATE_DATE_ARRAY(first_day, last_day)) AS day
LEFT JOIN (
  -- Opening a page is nothing tried, and a quiet feature's tries are never told.
  SELECT DATE(happened_at, 'America/New_York') AS day, FALSE AS wrong
  FROM tried
  WHERE counts AND what IN ('write', 'upload') AND NOT quiet
  UNION ALL
  -- An outage can begin before the first midnight, and a quiet row's day, by UTC, can be tomorrow.
  SELECT LEAST(GREATEST(DATE(happened_at, IF(rule = 'quiet', 'UTC', 'America/New_York')), first_day), last_day), TRUE
  FROM hurt CROSS JOIN week
) USING (day)
GROUP BY day
