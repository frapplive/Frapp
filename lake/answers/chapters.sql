-- How does each chapter stand, and which needs a look? One row each, as the last night that arrived whole left it.
-- With recording off, only that and the free place are known, and the rest is NULL.
WITH stands AS (
  SELECT
    chapter,
    IFNULL(JSON_VALUE(facts, '$.name'), 'A chapter') AS name,
    JSON_VALUE(facts, '$.free_place') = 'true' AS free_place,
    SAFE_CAST(JSON_VALUE(facts, '$.started_on') AS DATE) AS started_on,
    SAFE_CAST(JSON_VALUE(facts, '$.recorded_since') AS DATE) AS recorded_since,
    JSON_VALUE(facts, '$.kind') AS kind,
    JSON_VALUE(facts, '$.plan') AS plan,
    SAFE_CAST(JSON_VALUE(facts, '$.founding_number') AS INT64) AS founding_number,
    JSON_VALUE(facts, '$.card_on_file') = 'true' AS card_on_file,
    JSON_VALUE(facts, '$.recording_off') = 'true' AS recording_off,
    SAFE_CAST(JSON_VALUE(facts, '$.members') AS INT64) AS members,
    SAFE_CAST(JSON_VALUE(facts, '$.officers') AS INT64) AS officers,
    SAFE_CAST(JSON_VALUE(facts, '$.never_returned') AS INT64) AS never_returned,
    SAFE_CAST(JSON_VALUE(facts, '$.can_notify') AS INT64) AS can_notify,
    SAFE_CAST(JSON_VALUE(facts, '$.invites_unused') AS INT64) AS invites_unused,
    SAFE_CAST(JSON_VALUE(facts, '$.oldest_invite_days') AS INT64) AS oldest_invite_days,
    SAFE_CAST(JSON_VALUE(facts, '$.last_joined_on') AS DATE) AS last_joined_on,
    SAFE_CAST(JSON_VALUE(facts, '$.first_invite_on') AS DATE) AS first_invite_on,
    SAFE_CAST(JSON_VALUE(facts, '$.tenth_member_on') AS DATE) AS tenth_member_on,
    SAFE_CAST(JSON_VALUE(facts, '$.five_writing_on') AS DATE) AS five_writing_on,
    SAFE_CAST(JSON_VALUE(facts, '$.first_event_on') AS DATE) AS first_event_on,
    LOGICAL_OR(JSON_VALUE(facts, '$.team_left_out') = 'true') OVER () AS team_left_out,
    night
  FROM whole_night AS counted
  WHERE is_last
  -- Not in the WHERE, because `team_left_out` is on the night's own row.
  QUALIFY counted.name = 'chapter'
),
-- How many members did each thing in the week the last night counted. NULL is not counted, and 0 is nobody.
did AS (
  SELECT
    chapter,
    MAX(IF(kind = 'any', still_in, NULL)) AS active,
    MAX(IF(kind = 'message', still_in, 0)) AS wrote,
    MAX(IF(kind = 'check_in', still_in, 0)) AS checked_in,
    MAX(IF(kind = 'task', still_in, 0)) AS tasks
  FROM chapter_weeks
  WHERE ago = 0
  GROUP BY chapter
),
-- The middle one of its school weeks before that, once there are three, and the last of them if that was the week before.
usually AS (
  SELECT chapter, APPROX_QUANTILES(people, 2)[OFFSET(1)] AS usual, MAX(IF(ago = 1, people, NULL)) AS week_before
  FROM chapter_weeks
  JOIN school_weeks USING (week)
  WHERE kind = 'any' AND ago > 0 AND whole_week
  GROUP BY chapter
  HAVING COUNT(*) >= 3
),
noted AS (
  SELECT
    * EXCEPT (this_week, week_before),
    CASE
      WHEN DATE_DIFF(today, night, DAY) > 1 THEN FORMAT_DATE('Last counted %b %e', night)
      WHEN recording_off THEN 'Recording is off'
      WHEN kind = 'council' THEN 'A council. Its events are not counted'
      -- Over a break nobody is called stuck.
      WHEN this_week NOT IN (SELECT week FROM school_weeks) THEN 'School is out'
      WHEN members < 10 AND days_since_joined >= 7 AND DATE_SUB(this_week, INTERVAL 1 WEEK) IN (SELECT week FROM school_weeks)
        THEN FORMAT('Nobody has joined in %d days', days_since_joined)
      -- One quiet week can be a spring break. One or two days of a week are no match for whole ones.
      WHEN GREATEST(active, week_before) * 2 < usual AND DATE_DIFF(night, this_week, DAY) >= 3 THEN 'Less than half its usual for two weeks'
      WHEN members < 3 THEN 'Too small to count'
      WHEN started_on >= this_week THEN 'Started this week'
      WHEN members < 10 THEN FORMAT('%d short of 10 members', 10 - members)
    END AS note
  FROM (
    SELECT
      *,
      DATE_TRUNC(DATE_SUB(night, INTERVAL 1 DAY), WEEK(MONDAY)) AS this_week,
      CURRENT_DATE('America/New_York') AS today,
      DATE_DIFF(CURRENT_DATE('America/New_York'), IFNULL(last_joined_on, recorded_since), DAY) AS days_since_joined
    FROM stands
  )
  LEFT JOIN did USING (chapter)
  LEFT JOIN usually USING (chapter)
)
SELECT * EXCEPT (today, days_since_joined), IFNULL(REGEXP_CONTAINS(note, '^(Nobody|Less)'), FALSE) AS needs_a_look
FROM noted
