-- Which nights of the nightly count arrived whole? The answers about chapters read only
-- what this keeps, so all of them are of the same night, and each day is read once.
CREATE OR REPLACE TEMP TABLE whole_night AS
WITH whole AS (
  SELECT arrived_on, name, chapter, facts
  FROM lake.events
  WHERE kind = 'state' AND (
    arrived_on >= DATE_SUB(CURRENT_DATE(), INTERVAL 14 DAY)
    -- From before that, Sundays only. A night counts its own week and the eight before, so the
    -- last to count a week is a Sunday's. If that one was lost, the week stays as the Sunday
    -- before counted it. The Sundays of 18 weeks hold the 26 weeks the console reads.
    OR arrived_on IN UNNEST(GENERATE_DATE_ARRAY(
      DATE_TRUNC(DATE_SUB(CURRENT_DATE(), INTERVAL 18 WEEK), WEEK), CURRENT_DATE(), INTERVAL 1 WEEK
    ))
  )
  -- A night's last row says how many the others are. With fewer here, part of it is missing.
  QUALIFY COUNTIF(name != 'night') OVER (PARTITION BY arrived_on)
    >= MAX(SAFE_CAST(JSON_VALUE(facts, '$.rows') AS INT64)) OVER (PARTITION BY arrived_on)
)
SELECT arrived_on AS night, arrived_on = MAX(arrived_on) OVER () AS is_last, name, chapter, facts FROM whole;
