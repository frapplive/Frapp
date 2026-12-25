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
    (last_night, 7),
    (today, 2) -- one row of tonight is missing
  ])
)
SELECT 'row-' || GENERATE_UUID(), night, TIMESTAMP(night), 'state', name, chapter, facts FROM made;

CALL lake_check.sql_hourly();
ASSERT (
  SELECT COUNT(*) = 4 AND COUNTIF(chapter = 'off' AND recording_off AND free_place AND members IS NULL) = 1
    AND COUNTIF(TO_JSON_STRING(c) = TO_JSON_STRING(STRUCT(
      'north' AS chapter, TRUE AS free_place, DATE '2026-01-05' AS started_on, DATE '2026-01-06' AS recorded_since,
      'council' AS kind, 'active' AS plan, 3 AS founding_number, FALSE AS card_on_file, FALSE AS recording_off,
      24 AS members, 5 AS officers, 4 AS never_returned, 15 AS can_notify, 2 AS invites_unused, 16 AS oldest_invite_days,
      DATE '2026-01-07' AS last_joined_on, DATE '2026-01-08' AS first_invite_on, DATE '2026-01-09' AS tenth_member_on,
      DATE '2026-01-10' AS five_writing_on, CAST(NULL AS DATE) AS first_event_on,
      TRUE AS team_left_out, DATE_SUB(DATE(now), INTERVAL 1 DAY) AS night
    ))) = 1
  FROM lake_check.answers_chapters AS c
) AS 'answers.chapters has every chapter as the last whole night left it, and no name';
ASSERT (
  SELECT COUNT(*) = 3 AND STRING_AGG(FORMAT('%s is %s', chapter, name), ', ' ORDER BY chapter) = 'back is Chapter Back, north is Chapter North, small is Chapter Small'
  FROM lake_check.answers_chapter_names
) AS 'answers.chapter_names has the names of the last whole night, and none with recording off';
ASSERT (
  SELECT STRING_AGG(FORMAT('%s %s %d %d %d %s', chapter, kind, times, people, still_in, IFNULL(CAST(most_by_one AS STRING), '-')), ', ' ORDER BY chapter, week, kind)
    = 'back any 40 11 2 11, back vote 1 1 1 -, north any 40 5 2 11, north vote 1 1 1 -, '
    || 'north any 40 4 2 -, north vote 1 1 1 -, north any 40 10 2 11, north vote 1 1 1 -'
  FROM lake_check.answers_chapter_weeks
) AS 'answers.chapter_weeks has each week as the last whole night to count it left it, none from before the record began, and nothing that comes down to one person';

-- And when no night has arrived whole for more than two weeks: the last Sunday's stands.
DELETE FROM lake_check.lake_events WHERE name = 'night' AND arrived_on > DATE_SUB(DATE(now), INTERVAL 14 DAY);
CALL lake_check.sql_hourly();
ASSERT (
  SELECT STRING_AGG(FORMAT('%s %d', name, DATE_DIFF(DATE(now), night, DAY))) = FORMAT('Older name %d', DATE_DIFF(DATE(now), DATE_TRUNC(DATE(now), WEEK), DAY) + 70)
  FROM lake_check.answers_chapters JOIN lake_check.answers_chapter_names USING (chapter)
) AS 'an outage of weeks still says which night was the last';
