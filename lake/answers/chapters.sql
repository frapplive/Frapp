-- How does each chapter stand? One row each, as the last night that arrived whole left it.
-- With recording off, only that and the free place are known, and the rest is NULL.
SELECT
  chapter,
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
FROM whole_night
WHERE is_last
-- Not in the WHERE, because `team_left_out` is on the night's own row.
QUALIFY name = 'chapter'
