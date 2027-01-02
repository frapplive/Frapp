-- What did people try in the last seven days, and what of it went wrong? Every rule is here, and
-- the answers only count what this leaves: `tried` has one row for each thing somebody did, `hurt`
-- one for each of those that went wrong, `around` what else the app did in the same visits, and
-- `words` what to call it all.
DECLARE first_day DATE DEFAULT DATE_SUB(CURRENT_DATE('America/New_York'), INTERVAL 6 DAY);

-- What the apps send by themselves, so nobody tried to. A file that didn't go up has a row of
-- its own, and needs none for the link it asked for.
DECLARE by_themselves ARRAY<STRING> DEFAULT [
  'POST /v1/channels/{id}/read', 'POST /v1/channels/{id}/important/seen', 'POST /v1/channels/{id}/threads/{rootId}/read',
  'POST /v1/channels/messages/deleted', 'POST /v1/channels/{id}/upload-url', 'POST /v1/channels/{id}/upload-urls',
  'POST /v1/activity/reads', 'PUT /v1/activity/unread-since', 'POST /v1/activity/card', 'POST /v1/activity/card/seen',
  'POST /v1/nudges/current', 'POST /v1/nudges/{id}/seen', 'POST /v1/notifications/read', 'PATCH /v1/notifications/{id}/read',
  'POST /v1/push-tokens', 'DELETE /v1/push-tokens/{id}', 'PUT /v1/users/me/whats-new', 'PUT /v1/users/me/new-frapp',
  'PUT /v1/meetings/{id}/live-recording', 'DELETE /v1/meetings/{id}/live-recording', 'POST /v1/study-sessions/heartbeat',
  'PUT /v1/events/{eventId}/attendance/check-in-screen', 'POST /v1/invites/funnel',
  'POST /v1/ai/chat-hints', 'POST /v1/ai/away-summary', 'POST /v1/ai/ask/{ask_id}/signals',
  -- And the reads they send as a POST.
  'POST /v1/frapp-links/resolve', 'POST /v1/channels/{id}/messages/avatars', 'POST /v1/invites/preview', 'POST /v1/invites/details',
  'POST /v1/council-reviews/open', 'POST /v1/calendar-feed', 'POST /v1/google-drive-links/filing'
];

-- One call leaves the API's row, the app's, and the app's `waiting` one before it, all with its
-- request id. A member's rows can come without it. Then the API's row counts the try, and the
-- app's only when no answer came or for how long the member waited.
CREATE OR REPLACE TEMP TABLE tried AS
WITH recent AS (
  SELECT
    id, happened_at, kind, outcome, code, ms, person, chapter, app, platform, version, request_id, facts, visit, target, screen,
    -- Without a request id, a `waiting` row is of the try of the same thing that began in the same second. A quiet one doesn't say when.
    COALESCE(
      request_id,
      IF(outcome = 'waiting' AND ms IS NOT NULL, MIN(IF(outcome != 'waiting', id, NULL)) OVER (PARTITION BY request_id IS NULL, kind, name, chapter, app, DIV(UNIX_MILLIS(happened_at) - ms, 1000)), NULL),
      id
    ) AS try_id,
    -- One file and several go by two routes, and are the same thing to whoever adds them.
    IF(name = 'POST /v1/documents/upload-url', 'POST /v1/documents/upload-urls', name) AS name,
    -- A quiet feature's row says no app, and of its time only the day.
    app IS NULL AND kind != 'job' AS quiet,
    -- The app was put away meanwhile, or the device had no connection. What took long then, or never came, isn't the app's doing.
    IFNULL('true' IN (JSON_VALUE(facts, '$.away'), JSON_VALUE(facts, '$.offline')), FALSE) AS out_of_reach,
    MAX(IF(kind = 'request', NULL, happened_at)) OVER (PARTITION BY person, app) AS last_heard_at
  FROM lake.events
  WHERE arrived_on >= first_day
    -- Any other row without an app is a webhook's, a script's or a job's of our own. These AI runs are the ones somebody asks for.
    AND (app IS NOT NULL OR happened_at = TIMESTAMP_TRUNC(happened_at, DAY) OR name IN ('ai-run-minutes-draft', 'ai-run-meeting-transcription'))
    AND name NOT IN UNNEST(by_themselves)
),
told AS (
  SELECT
    *,
    CASE
      WHEN kind IN ('request', 'act') AND REGEXP_CONTAINS(name, '^(POST|PUT|PATCH|DELETE) ') THEN 'write'
      WHEN kind = 'request' AND outcome = 'failed' THEN 'read'
      WHEN kind = 'shown' AND name IN ('upload', 'upload-failed') THEN 'upload'
      WHEN kind = 'fact' AND name = 'notification-opened' THEN 'notification'
      WHEN kind IN ('screen', 'check') THEN kind
      -- A run that will be tried again ends `ok`, but for one whose ending couldn't be saved.
      WHEN kind = 'job' AND outcome = 'failed' AND IFNULL(code, '') != 'ai-run-execute' THEN 'job'
    END AS what,
    CASE
      -- It was still going in front of someone, and no row says how it ended: the app died, or that
      -- row was lost. A closed app keeps what it had left to say until it is opened again, so this
      -- is known once the app has said something later. A screen had been waited for already.
      WHEN outcome = 'waiting' THEN CASE
        WHEN out_of_reach THEN NULL
        -- Nobody can say which app that was, so this only says how long a member waited.
        WHEN request_id IS NULL THEN 'ok'
        WHEN kind = 'screen' OR last_heard_at > TIMESTAMP_ADD(happened_at, INTERVAL 10 MINUTE) THEN 'no-answer'
      END
      -- An answer's code is a status or has a dot in it. An error's name is neither.
      WHEN kind = 'act' AND (outcome = 'timed_out' OR outcome = 'failed' AND NOT REGEXP_CONTAINS(IFNULL(code, ''), r'^\d{3}$|\.')) THEN IF(out_of_reach, NULL, 'no-answer')
      WHEN kind = 'act' AND (code = 'client.role_preview' OR request_id IS NULL AND outcome != 'ok') THEN NULL
      WHEN name = 'upload-failed' AND outcome = 'failed' THEN CASE JSON_VALUE(facts, '$.kind')
        WHEN 'network' THEN IF(out_of_reach, NULL, 'no-answer')
        -- To the app any answer but yes is a refusal, our server's own failure too.
        WHEN 'refused' THEN IF(STARTS_WITH(JSON_VALUE(facts, '$.status'), '5'), 'failed', 'refused')
        ELSE 'failed'
      END
      -- Its `upload-failed` row says why.
      WHEN name = 'upload' AND outcome = 'failed' THEN NULL
      WHEN kind = 'check' THEN 'failed'
      -- The app said why it can't show what that was about: a message that is gone, an excuse that is answered.
      WHEN name = 'notification-opened' AND outcome = 'refused' THEN 'ok'
      WHEN name = 'notification-opened' AND outcome = 'failed' AND out_of_reach THEN NULL
      WHEN kind = 'request' AND outcome = 'abandoned' THEN NULL
      ELSE outcome
    END AS how
  FROM recent
),
one AS (
  SELECT
    what,
    how,
    -- The API never says what was saved to. When it turned the call away at the door it doesn't say
    -- who or which chapter either, and not even what for when it couldn't read the body.
    CASE what
      WHEN 'upload' THEN 'upload'
      WHEN 'notification' THEN CONCAT('notification:', IFNULL(JSON_VALUE(facts, '$.category'), 'unknown'))
      ELSE MAX(name) OVER one_try
    END AS name,
    CASE
      WHEN how = 'no-answer' THEN NULL
      WHEN what = 'notification' THEN screen
      -- What the app is told of it.
      WHEN STARTS_WITH(code, 'CustomThrottlerGuard.') THEN '429'
      ELSE code
    END AS code,
    quiet, app, version,
    CASE
      WHEN app = 'web' THEN 'Web'
      WHEN app = 'desktop' THEN 'Desktop app'
      WHEN platform = 'ios' THEN 'iPhone'
      WHEN platform = 'android' THEN 'Android'
    END AS device,
    MAX(person) OVER one_try AS person,
    MAX(chapter) OVER one_try AS chapter,
    MAX(target) OVER one_try AS target,
    visit,
    -- By the app's clock, as everything else in its visit: when somebody last waited for it, which can be long before it ended.
    COALESCE(MAX(IF(kind = 'request' OR out_of_reach, NULL, happened_at)) OVER one_try, MAX(IF(kind = 'request', NULL, happened_at)) OVER one_try, happened_at) AS happened_at,
    -- By our server's, which is one clock for everybody.
    IFNULL(MAX(IF(kind = 'request', happened_at, NULL)) OVER one_try, happened_at) AS answered_at,
    MAX(IF(kind = 'request' OR out_of_reach, NULL, ms)) OVER one_try AS waited,
    -- No row says how that wait ended, so it was longer.
    MAX(IF(kind = 'request' OR out_of_reach OR outcome = 'waiting', NULL, ms)) OVER one_try IS NULL AS went_on,
    -- When it was over, however long that took and for whatever reason.
    MAX(IF(kind = 'request', NULL, happened_at)) OVER one_try AS ended_at,
    MAX(IF(kind = 'request', NULL, ms)) OVER one_try AS took,
    -- Whether it adds to how much was tried. Not when it is only how long a member waited for what the
    -- API's row counts, nor a save by someone signed out.
    NOT (request_id IS NULL AND (kind = 'act' AND how = 'ok' OR outcome = 'waiting'))
      AND (what NOT IN ('write', 'upload') OR MAX(COALESCE(person, chapter)) OVER one_try IS NOT NULL) AS counts
  FROM told
  WHERE what IS NOT NULL
  QUALIFY
    -- Our server knows best how it ended, then the app. An app that gave up on what our server saved has only waited for it.
    -- That our server saw it cut off says the least: not why, and not whether the app was still waiting.
    ROW_NUMBER() OVER (
      one_try ORDER BY CASE WHEN kind = 'request' THEN IF(how IS NULL, 4, 1) WHEN outcome = 'waiting' THEN 3 ELSE 2 END, told.happened_at DESC
    ) = 1
    -- Whoever cancelled a save tried nothing. Whoever left a screen had waited for it.
    AND (how IN ('ok', 'refused', 'failed', 'no-answer') OR what = 'screen' AND how = 'abandoned')
  WINDOW one_try AS (PARTITION BY try_id)
)
-- The hours before the first midnight are only here to see an outage whole that went on past it.
SELECT * REPLACE (counts AND in_window AS counts)
FROM (SELECT *, quiet OR happened_at >= TIMESTAMP(first_day, 'America/New_York') AS in_window FROM one);

CREATE OR REPLACE TEMP TABLE hurt AS
WITH server_failed AS (
  SELECT name, code, person, answered_at, TIMESTAMP_TRUNC(answered_at, MINUTE) AS minute
  FROM tried
  -- A file never reaches our server.
  WHERE how = 'failed' AND what IN ('write', 'read') AND NOT quiet
),
-- Each minute from which our server failed at three different things within five.
busy AS (
  SELECT TIMESTAMP_SUB(minute, INTERVAL earlier MINUTE) AS from_minute
  FROM server_failed, UNNEST(GENERATE_ARRAY(0, 4)) AS earlier
  GROUP BY from_minute
  HAVING COUNT(DISTINCT name) >= 3
),
-- Those five minutes are one stretch with the next when they touch. One thing that fails all day by
-- itself joins nothing up.
stretches AS (
  SELECT MIN(from_minute) AS from_minute, TIMESTAMP_ADD(MAX(from_minute), INTERVAL 4 MINUTE) AS until_minute
  FROM (
    SELECT from_minute, COUNTIF(from_minute > TIMESTAMP_ADD(one_before, INTERVAL 5 MINUTE)) OVER (ORDER BY from_minute) AS stretch
    FROM (SELECT from_minute, LAG(from_minute) OVER (ORDER BY from_minute) AS one_before FROM busy)
  )
  GROUP BY stretch
),
outages AS (
  SELECT FORMAT_TIMESTAMP('outage|%FT%H:%MZ', MIN(answered_at)) AS outage, MIN(answered_at) AS began, MAX(answered_at) AS ended
  FROM server_failed
  JOIN stretches ON minute BETWEEN from_minute AND until_minute
  GROUP BY from_minute
  HAVING
    MAX(answered_at) >= TIMESTAMP(first_day, 'America/New_York')
    -- One place in our code that fails is one bug, whatever asked for it. But every call goes through the guards.
    AND (COUNT(DISTINCT code) != 1 OR NOT REGEXP_CONTAINS(MAX(code), r'\.') OR REGEXP_CONTAINS(MAX(code), r'Guard\.'))
    -- And one person for whom everything fails is no proof that it did for anyone else.
    AND (COUNTIF(person IS NULL) > 0 OR COUNT(DISTINCT person) > 1)
),
judged AS (
  SELECT
    * EXCEPT (all_outages),
    -- What our server failed at meanwhile, and what was sent meanwhile and heard nothing, or was a file.
    -- What doesn't say how long it was on its way, as no file that failed does, was sent five seconds before.
    (
      SELECT AS STRUCT outage, began, ended
      FROM UNNEST(all_outages)
      WHERE NOT quiet AND IF(
        what IN ('write', 'read') AND how = 'failed',
        answered_at BETWEEN began AND ended,
        what IN ('write', 'upload') AND how IN ('failed', 'no-answer')
          AND happened_at >= began AND TIMESTAMP_SUB(happened_at, INTERVAL IFNULL(waited, 5000) MILLISECOND) <= ended
      )
      LIMIT 1
    ) AS during,
    -- Somebody's next try at the same thing, in the same visit. `target` tells one message or one event from another.
    -- Nothing does for files. One that was already on its way, or left at once, is another of those picked together.
    visit IS NOT NULL AND MAX(
      IF(how = 'ok', TIMESTAMP_SUB(happened_at, INTERVAL IF(what = 'upload', IFNULL(took, 0) + 1000, 0) MILLISECOND), NULL)
    ) OVER (PARTITION BY visit, name, IFNULL(target, 0)) >= happened_at AS worked_later,
    -- A screen that a save opens is timed from the press on Save, whatever kept the save.
    visit IS NOT NULL AND IFNULL(
      MAX(IF(what = 'write' AND took > 5000, ended_at, NULL)) OVER (PARTITION BY visit ORDER BY IF(what = 'write', ended_at, happened_at)) >= TIMESTAMP_SUB(happened_at, INTERVAL 5 SECOND), FALSE
    ) AS after_a_slow_save
  FROM tried, (SELECT ARRAY_AGG(outages) AS all_outages FROM outages)
),
ruled AS (
  SELECT
    *,
    CASE
      WHEN during IS NOT NULL THEN 'outage'
      WHEN NOT in_window THEN NULL
      WHEN what IN ('write', 'upload', 'job') AND how != 'ok' THEN IF(
        worked_later OR how = 'refused' AND (
          -- The session ended, and the app asks to sign in again. The second is all the app hears of it.
          STARTS_WITH(code, 'SupabaseAuthGuard.') OR code = '401'
          -- Refusals that are the feature doing its job, so there is nothing to fix.
          OR code IN (
            'attendance.already_checked_in', -- and so they are
            'invite.already_member', -- the page opens their chapter
            'invite.possible_existing_member', -- the page asks if they are
            'invite.still_live', -- the page shows the link that works
            'ai.consent.required', -- the app asks for the yes, and does it then
            'ai.consent.stale_sheet', -- and asks again when the words changed
            'legal.acceptance_required', -- the same, for the terms
            'event.agenda_stale', -- the app reads the agenda again and saves again
            'chat.timed_out', -- an officer did that, and the box says until when
            'chat.muted', -- the same, in one channel
            'suggestion.daily_limit', -- the page says when the next one can go
            'google_drive.share_by_hand', -- the first step of connecting a folder
            'contact_email.code.wrong', -- somebody mistyped the code from an email
            'school.code.wrong', -- the same, for a school's
            'interest_form.code.wrong' -- and on a chapter's form
          )
        ),
        NULL, how
      )
      WHEN waited > 5000 AND (
        what = 'screen' AND NOT after_a_slow_save
        -- These get 90 seconds, because a model answers or a whole file is copied.
        OR what = 'write' AND NOT REGEXP_CONTAINS(name, r'^\w+ /v1/(ai/|backwork/(sort|find-names)$|google-drive-links$)')
      ) THEN 'slow'
      WHEN what = 'notification' AND how = 'failed' THEN 'wrong-screen'
      WHEN what = 'check' THEN 'check'
    END AS rule
  FROM judged
),
told_apart AS (
  SELECT * REPLACE (IF(quiet, 'quiet', rule) AS rule, IF(quiet OR rule = 'slow', NULL, code) AS code)
  FROM ruled
  WHERE rule IS NOT NULL
)
-- A cause's key says what tells it from another, with nothing for what it doesn't say. An outage's is the minute it began.
SELECT
  IF(rule = 'outage', during.outage, ARRAY_TO_STRING([rule, name, code, app], '|', '')) AS key,
  rule, name, code, device, version, visit, happened_at, waited, went_on, during.began, during.ended
FROM told_apart;

CREATE OR REPLACE TEMP TABLE around AS
SELECT visit, seq, happened_at, kind, IF(name = 'upload-failed', 'upload', name) AS name, outcome, code, ms, facts
FROM lake.events
WHERE arrived_on >= first_day
  AND visit IN (SELECT visit FROM hurt)
  -- The app's rows have a place in the visit, and the API's have none.
  AND seq IS NOT NULL
  -- Nor does anybody do what an app reads for a screen.
  AND name NOT IN UNNEST(by_themselves) AND NOT STARTS_WITH(name, 'GET ')
  -- Its `upload-failed` row says so too.
  AND NOT (name = 'upload' AND outcome = 'failed');

-- `PATCH /v1/tasks/{id}/status` is "Tasks: status (change)". Made from the name, so that a new one has words by itself.
CREATE OR REPLACE TEMP TABLE words AS
SELECT name, CONCAT(UPPER(LEFT(said, 1)), SUBSTR(said, 2)) AS said
FROM (
  SELECT name, CASE name
    WHEN 'POST /v1/channels/{id}/messages' THEN 'chat message (send)'
    WHEN 'upload' THEN 'photo or file'
    WHEN 'mine-on-screen' THEN 'own message in a chat'
    WHEN 'messages-in-order' THEN 'order of messages in a chat'
    WHEN 'real-names' THEN 'names in a chat'
    ELSE CONCAT(
      REGEXP_REPLACE(REGEXP_REPLACE(REGEXP_REPLACE(REGEXP_REPLACE(
        name, r'^[A-Z]+ /v1/|/(\{\w+\}|\[\w+\])', ''), r'^ai(-run-|/)', 'AI/'), r'[/:]', ': '), r'[-_]', ' '),
      CASE
        WHEN STARTS_WITH(name, 'DELETE ') THEN ' (delete)'
        WHEN STARTS_WITH(name, 'PATCH ') THEN ' (change)'
        WHEN STARTS_WITH(name, 'PUT ') THEN ' (set)'
        WHEN REGEXP_CONTAINS(name, r'^POST /v1/[\w-]+$') THEN ' (add)'
        ELSE ''
      END
    )
  END AS said
  FROM (SELECT name FROM hurt UNION DISTINCT SELECT name FROM around)
);
