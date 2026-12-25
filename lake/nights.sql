-- Which nights of the nightly count arrived whole? The answers about chapters read only
-- what this file makes, so all of them are of the same night, and each day is read once.
CREATE OR REPLACE TEMP TABLE whole_night AS
WITH whole AS (
  SELECT arrived_on, name, chapter, facts
  FROM lake.events
  WHERE kind = 'state' AND (
    arrived_on >= DATE_SUB(CURRENT_DATE(), INTERVAL 14 DAY)
    -- From before that, Sundays only. A night counts its own week and the eight before, so the
    -- last to count a week is a Sunday's. If that one was lost, the week stays as the Sunday
    -- before counted it. The Sundays of 18 weeks hold 26 weeks of answers.
    OR arrived_on IN UNNEST(GENERATE_DATE_ARRAY(
      DATE_TRUNC(DATE_SUB(CURRENT_DATE(), INTERVAL 18 WEEK), WEEK), CURRENT_DATE(), INTERVAL 1 WEEK
    ))
  )
  -- A night's last row says how many the others are. With fewer here, part of it is missing.
  QUALIFY COUNTIF(name != 'night') OVER (PARTITION BY arrived_on)
    >= MAX(SAFE_CAST(JSON_VALUE(facts, '$.rows') AS INT64)) OVER (PARTITION BY arrived_on)
)
SELECT arrived_on AS night, arrived_on = MAX(arrived_on) OVER () AS is_last, name, chapter, facts FROM whole;

-- What did each chapter's people do, week by week? One row for each kind of thing done in a week, and
-- one for `any` of them, 0 included. `ago` is how many weeks before the one the last night counted.
CREATE OR REPLACE TEMP TABLE chapter_weeks AS
WITH last_night AS (
  SELECT
    chapter, night,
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
  -- On a Monday that is the week before, whole, and not a week of a few hours.
  DATE_DIFF(DATE_SUB(night, INTERVAL 1 DAY), week, WEEK(MONDAY)) AS ago,
  week > since AS whole_week,
  JSON_VALUE(done, '$.kind') AS kind,
  SAFE_CAST(JSON_VALUE(done, '$.times') AS INT64) AS times,
  SAFE_CAST(JSON_VALUE(done, '$.people') AS INT64) AS people,
  -- Who has left since is not in it. A night can hold rows of two runs, with somebody new in the second.
  LEAST(SAFE_CAST(JSON_VALUE(done, '$.still_in') AS INT64), members) AS still_in
FROM counted
JOIN last_night USING (chapter)
CROSS JOIN UNNEST(JSON_QUERY_ARRAY(facts, '$.kinds')) AS done
-- Nothing from before its record begins, and so nothing of a chapter with recording off. What
-- one or two members did is what a person did.
WHERE week >= DATE_TRUNC(since, WEEK(MONDAY)) AND members >= 3;

-- The Mondays of the weeks when most schools are in class. The gap in November is Thanksgiving's.
-- Spring break isn't here, because each school has its own.
CREATE OR REPLACE TEMP TABLE school_weeks AS
SELECT week
FROM UNNEST(GENERATE_DATE_ARRAY(DATE_TRUNC(DATE_SUB(CURRENT_DATE(), INTERVAL 30 WEEK), WEEK(MONDAY)), CURRENT_DATE(), INTERVAL 1 WEEK)) AS week,
  UNNEST([FORMAT_DATE('%m%d', week)]) AS day
WHERE day BETWEEN '0108' AND '0503' OR day BETWEEN '0820' AND '1118' OR day BETWEEN '1126' AND '1214';
