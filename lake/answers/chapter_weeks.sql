-- What did each chapter's people do, week by week? One row for each kind of thing done in a week, and one for `any` of them, 0 included.
WITH last_night AS (
  SELECT
    chapter,
    SAFE_CAST(JSON_VALUE(facts, '$.recorded_since') AS DATE) AS since,
    SAFE_CAST(JSON_VALUE(facts, '$.members') AS INT64) AS members
  FROM whole_night
  WHERE is_last AND name = 'chapter'
),
counted AS (
  SELECT chapter, SAFE_CAST(JSON_VALUE(facts, '$.week') AS DATE) AS week, facts
  FROM whole_night
  WHERE name = 'chapter-week'
  -- Each week as the last night that counted it left it.
  QUALIFY night = MAX(night) OVER (PARTITION BY chapter, week)
)
SELECT
  chapter,
  week,
  JSON_VALUE(done, '$.kind') AS kind,
  SAFE_CAST(JSON_VALUE(done, '$.times') AS INT64) AS times,
  SAFE_CAST(JSON_VALUE(done, '$.people') AS INT64) AS people,
  SAFE_CAST(JSON_VALUE(done, '$.still_in') AS INT64) AS still_in,
  -- With fewer than five people, one's share all but names them.
  IF(SAFE_CAST(JSON_VALUE(done, '$.people') AS INT64) >= 5, SAFE_CAST(JSON_VALUE(done, '$.most_by_one') AS INT64), NULL) AS most_by_one
FROM counted
JOIN last_night USING (chapter)
CROSS JOIN UNNEST(JSON_QUERY_ARRAY(facts, '$.kinds')) AS done
-- Nothing from before its record begins, and so nothing of a chapter with recording off. What
-- one or two members did is what a person did: `GROUP` in apps/console/src/http/members-data.ts.
WHERE week >= DATE_TRUNC(since, WEEK(MONDAY)) AND members >= 3
