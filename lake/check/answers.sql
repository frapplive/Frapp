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

-- Six nights of the nightly count, straight into the lake, because load.sql takes nothing this old.
-- Chapter north is recorded, off turned recording off, back turned it on again yesterday, and
-- small has two members. The Sunday ten weeks ago is the last night to count the week of `old`.
INSERT INTO lake_check.lake_events (id, arrived_on, happened_at, kind, name, chapter, facts)
WITH day AS (
  SELECT
    DATE(now) AS today, DATE_SUB(DATE(now), INTERVAL 1 DAY) AS last_night,
    sunday, DATE_SUB(sunday, INTERVAL 62 DAY) AS old, DATE_SUB(sunday, INTERVAL 55 DAY) AS week_after_old
  FROM UNNEST([DATE_SUB(DATE_TRUNC(DATE(now), WEEK), INTERVAL 10 WEEK)]) AS sunday
),
made AS (
  SELECT night, 'chapter-week' AS name, chapter, FORMAT(
    '{"week":"%t","kinds":[{"kind":"any","times":40,"people":%d,"still_in":2,"most_by_one":11},{"kind":"vote","times":1,"people":1,"still_in":1,"most_by_one":1}]}',
    week, people
  ) AS facts
  FROM day, UNNEST([
    STRUCT(DATE_SUB(sunday, INTERVAL 1 WEEK) AS night, 'north' AS chapter, old AS week, 6 AS people),
    (sunday, 'north', old, 5),
    (sunday, 'north', week_after_old, 4),
    (sunday, 'off', old, 7),
    (sunday, 'back', old, 8),
    (DATE_ADD(sunday, INTERVAL 1 WEEK), 'north', week_after_old, 9), -- the last row of this night never came
    (last_night, 'north', DATE_SUB(DATE_TRUNC(last_night, WEEK(MONDAY)), INTERVAL 3 WEEK), 20),
    (last_night, 'north', DATE_SUB(DATE_TRUNC(last_night, WEEK(MONDAY)), INTERVAL 2 WEEK), 30),
    (last_night, 'north', DATE_SUB(DATE_TRUNC(last_night, WEEK(MONDAY)), INTERVAL 1 WEEK), 20),
    (last_night, 'north', DATE_TRUNC(last_night, WEEK(MONDAY)), 10),
    (last_night, 'back', DATE_TRUNC(last_night, WEEK(MONDAY)), 11),
    (last_night, 'small', DATE_TRUNC(last_night, WEEK(MONDAY)), 2)
  ])
  UNION ALL
  SELECT night, 'chapter', chapter, facts
  FROM day, UNNEST([
    STRUCT(sunday AS night, 'north' AS chapter, '{"name":"Older name","recorded_since":"2026-01-06","members":3}' AS facts),
    (DATE_SUB(last_night, INTERVAL 1 DAY), 'back', '{"name":"Old name","recorded_since":"2026-01-06","members":3}'),
    (last_night, 'off', '{"recording_off":true,"free_place":true}'),
    (last_night, 'back', FORMAT('{"name":"Chapter Back","recorded_since":"%t","members":3}', last_night)),
    (last_night, 'small', '{"name":"Chapter Small","recorded_since":"2026-01-06","members":2}'),
    (last_night, 'north', '{"recording_off":false,"free_place":true,"name":"Chapter North","started_on":"2026-01-05","recorded_since":"2026-01-06","kind":"council","plan":"active","card_on_file":false,"founding_number":3,"members":24,"officers":5,"never_returned":4,"can_notify":15,"last_joined_on":"2026-01-07","invites_unused":2,"oldest_invite_days":16,"first_invite_on":"2026-01-08","tenth_member_on":"2026-01-09","five_writing_on":"2026-01-10","first_event_on":null}'),
    (today, 'north', '{"name":"Too early","members":99}')
  ])
  UNION ALL
  SELECT night, 'night', NULL, FORMAT('{"rows":%d,"team_left_out":true}', amount)
  FROM day, UNNEST([
    STRUCT(DATE_SUB(sunday, INTERVAL 1 WEEK) AS night, 1 AS amount),
    (sunday, 5),
    (DATE_SUB(last_night, INTERVAL 1 DAY), 1),
    (last_night, 10),
    (today, 2) -- one row of tonight is missing
  ])
)
SELECT 'row-' || GENERATE_UUID(), night, TIMESTAMP(night), 'state', name, chapter, facts FROM made;

CALL lake_check.sql_hourly();
ASSERT (
  SELECT COUNT(*) = 4 AND COUNTIF(chapter = 'off' AND recording_off AND free_place AND members IS NULL AND active IS NULL) = 1
    AND COUNTIF(TO_JSON_STRING((SELECT AS STRUCT c.* EXCEPT (usual, note, needs_a_look))) = TO_JSON_STRING(STRUCT(
      'north' AS chapter, 'Chapter North' AS name, TRUE AS free_place, DATE '2026-01-05' AS started_on, DATE '2026-01-06' AS recorded_since,
      'council' AS kind, 'active' AS plan, 3 AS founding_number, FALSE AS card_on_file, FALSE AS recording_off,
      24 AS members, 5 AS officers, 4 AS never_returned, 15 AS can_notify, 2 AS invites_unused, 16 AS oldest_invite_days,
      DATE '2026-01-07' AS last_joined_on, DATE '2026-01-08' AS first_invite_on, DATE '2026-01-09' AS tenth_member_on,
      DATE '2026-01-10' AS five_writing_on, CAST(NULL AS DATE) AS first_event_on,
      TRUE AS team_left_out, DATE_SUB(DATE(now), INTERVAL 1 DAY) AS night,
      2 AS active, 0 AS wrote, 0 AS checked_in, 0 AS tasks
    ))) = 1
  FROM lake_check.answers_chapters AS c
) AS 'answers.chapters has every chapter as the last whole night left it, with what its members did that week';
-- What this says hangs on the day it runs: over a break, in the first week after one, and later.
ASSERT (
  SELECT STRING_AGG(CONCAT(IF(needs_a_look, '! ', ''), name, ': ', REGEXP_REPLACE(note, r'\d+ days$', 'N days')), ', ' ORDER BY name)
  FROM lake_check.answers_chapters
) IN (
  'A chapter: Recording is off, Chapter Back: School is out, Chapter North: A council. Its events are not counted, Chapter Small: School is out',
  'A chapter: Recording is off, Chapter Back: 7 short of 10 members, Chapter North: A council. Its events are not counted, Chapter Small: Too small to count',
  'A chapter: Recording is off, Chapter Back: 7 short of 10 members, Chapter North: A council. Its events are not counted, ! Chapter Small: Nobody has joined in N days'
) AS 'answers.chapters says which chapter needs a look, and none over a break';
ASSERT (
  SELECT STRING_AGG(CAST(active AS STRING), ', ' ORDER BY week) = '5, 4, 20, 30, 20, 21' FROM lake_check.answers_weeks
) AS 'answers.weeks has each week as the last whole night to count it left it, and none from before a record began or of a chapter of two';
ASSERT (
  SELECT STRING_AGG(FORMAT('%s: %d, %d, %d, %d', what, members, this_week, last_week, chapters)) = 'Voted in a poll: 2, 2, 1, 2' FROM lake_check.answers_activity
) AS 'answers.activity has this week beside the last, for each kind of thing';

-- And when no night has arrived whole for more than two weeks: the last Sunday's stands.
DELETE FROM lake_check.lake_events WHERE name = 'night' AND arrived_on > DATE_SUB(DATE(now), INTERVAL 14 DAY);
CALL lake_check.sql_hourly();
ASSERT (
  SELECT STRING_AGG(FORMAT('%s %d', name, DATE_DIFF(DATE(now), night, DAY))) = FORMAT('Older name %d', DATE_DIFF(DATE(now), DATE_TRUNC(DATE(now), WEEK), DAY) + 70)
    AND LOGICAL_AND(STARTS_WITH(note, 'Last counted ') AND NOT needs_a_look)
  FROM lake_check.answers_chapters
) AS 'an outage of weeks still says which night was the last';
