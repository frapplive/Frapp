-- Does every rule in tries.sql hold, with the near miss beside it? Each story has a name of its
-- own where a route would stand, so a cause says which story made it, and ten minutes to itself,
-- so that no two become one outage. Goes on with the records of load.sql and answers.sql.

-- A New York clock time, so many days ago.
CREATE TEMP FUNCTION clock(days INT64, t STRING) AS (
  TIMESTAMP(DATETIME(DATE_SUB(CURRENT_DATE('America/New_York'), INTERVAL days DAY), PARSE_TIME('%T', t)), 'America/New_York')
);

-- `api` is how a call ended for our server and `saw` how it ended for the app: a row each. A story
-- of something else says its kind in `more`, with whatever isn't as usual. p1 is a member, t1 is
-- one of the team, and nobody is a member whose rows carry no person, visit, order or request id.
INSERT INTO lake_check.lake_events (
  id, arrived_on, happened_at, kind, name, outcome, code, ms, person, team, chapter,
  app, platform, version, request_id, facts, visit, seq, target, screen
)
WITH line AS (
  SELECT
    *,
    -- No time is five minutes ago.
    IFNULL(clock(days, t), TIMESTAMP_SUB(now, INTERVAL 5 MINUTE)) AS said_at,
    IF(who IS NULL, NULL, CONCAT('request-tries-', IFNULL(JSON_VALUE(more, '$.request'), CAST(n AS STRING)))) AS request_id,
    -- Our server couldn't read it, so it knows neither who sent it nor what for.
    side = 'api' AND IFNULL(JSON_VALUE(more, '$.unread') = 'true', FALSE) AS unread
  FROM UNNEST(ARRAY<STRUCT<days INT64, t STRING, who STRING, name STRING, api STRING, saw STRING, code STRING, more STRING>>[
    -- Never worked.
    (1, '08:00:00', 'p1', 'POST /v1/worked-in-the-end', 'failed', 'failed', '503', NULL),
    (1, '08:00:09', 'p1', 'POST /v1/worked-in-the-end', 'failed', 'failed', '503', '{"ms":8000}'),
    (1, '08:00:12', 'p1', 'POST /v1/worked-in-the-end', 'ok', 'ok', NULL, NULL),
    (1, '08:10:00', 'p1', 'POST /v1/same-second', 'failed', 'failed', '503', NULL),
    (1, '08:10:00', 'p1', 'POST /v1/same-second', 'ok', 'ok', NULL, NULL),
    (1, '08:20:00', 'p1', 'POST /v1/worked-before', 'ok', 'ok', NULL, NULL),
    (1, '08:20:04', 'p1', 'POST /v1/worked-before', 'failed', 'failed', 'ThingService.save', '{"saw_code":"500"}'),
    (1, '08:30:00', 'p1', 'POST /v1/in-front-of-us', 'ok', 'ok', NULL, NULL),
    (1, '08:30:03', 'p1', 'POST /v1/in-front-of-us', NULL, 'failed', '503', NULL), -- our server was starting
    -- Each message is a target of its own, so the next one doesn't make up for it, and the same one sent again does.
    (1, '08:40:00', 'p1', 'POST /v1/next-message', 'failed', 'failed', '503', '{"target":1}'),
    (1, '08:40:04', 'p1', 'POST /v1/next-message', 'ok', 'ok', NULL, '{"target":2}'),
    (1, '08:40:10', 'p1', 'POST /v1/same-message', 'failed', 'failed', '503', '{"target":3}'),
    (1, '08:40:14', 'p1', 'POST /v1/same-message', 'ok', 'ok', NULL, '{"target":4}'),
    (1, '08:40:20', 'p1', 'POST /v1/same-message', 'ok', 'ok', NULL, '{"target":3}'),
    (1, '08:50:00', 'p1', 'PATCH /v1/next-visit', 'failed', 'failed', '503', NULL),
    (1, '08:58:00', 'p1', 'PATCH /v1/next-visit', 'ok', 'ok', NULL, '{"visit":"p1-later"}'),
    (1, '09:00:00', NULL, 'POST /v1/members-retry', 'failed', 'failed', '503', NULL),
    (1, '09:00:04', NULL, 'POST /v1/members-retry', 'ok', 'ok', NULL, NULL),
    (1, '09:10:00', 'p1', 'POST /v1/mixed', 'failed', 'failed', '503', NULL),
    (1, '09:10:02', 'p1', 'POST /v1/mixed', 'failed', 'failed', '503', NULL),
    (1, '09:10:10', 't1', 'POST /v1/mixed', 'failed', 'failed', '503', '{"chapter":"small"}'),
    (1, '09:10:20', 'old', 'POST /v1/mixed', 'failed', 'failed', '503', '{"platform":"android","version":"1.9.0"}'), -- from before `team`
    (1, '09:10:30', NULL, 'POST /v1/mixed', 'failed', 'failed', '503', '{"version":""}'),
    (1, '09:18:00', 'p1', 'POST /v1/mixed', 'ok', 'ok', NULL, '{"visit":"p1-later"}'),
    (1, '09:20:00', 'p1', 'POST /v1/as-it-should', 'refused', 'refused', 'attendance.already_checked_in', NULL),
    (1, '09:20:05', 'p1', 'PUT /v1/closed', 'refused', 'refused', 'attendance.check_in.window_closed', NULL),
    (1, '09:30:00', NULL, 'POST /v1/session-ended', 'refused', NULL, 'SupabaseAuthGuard.canActivate', '{"chapter":""}'), -- the two rows of one call
    (1, '09:30:00', 'p1', 'POST /v1/session-ended', NULL, 'refused', '401', NULL),
    (1, '09:30:05', NULL, 'POST /v1/joining', 'refused', 'refused', 'invite.expired', '{"chapter":"","app":"web","platform":""}'),
    (1, '09:30:09', NULL, 'POST /v1/joining', 'refused', 'refused', 'invite.expired', '{"app":"web","platform":""}'),
    (1, '09:30:20', NULL, 'POST /v1/door-stuck', 'failed', NULL, 'SupabaseAuthGuard.canActivate', '{"chapter":""}'),
    (1, '09:35:00', NULL, 'POST /v1/too-many', 'refused', NULL, 'CustomThrottlerGuard.throwThrottlingException', '{"chapter":""}'), -- the two rows of one call
    (1, '09:35:00', 'p1', 'POST /v1/too-many', NULL, 'refused', '429', NULL),
    (1, '09:36:00', 'p1', 'POST /v1/mistyped', 'refused', 'refused', 'school.code.wrong', NULL),
    (1, '09:37:00', 'p1', 'POST /v1/documents/upload-url', 'failed', 'failed', '503', NULL),
    (1, '09:37:09', 'p1', 'POST /v1/documents/upload-urls', 'ok', 'ok', NULL, NULL),
    (1, '09:40:00', 'p1', 'POST /v1/role-preview', NULL, 'refused', 'client.role_preview', NULL),
    (1, '09:50:20', 'p1', 'POST /v1/gave-up', 'ok', 'timed_out', NULL, '{"ms":20000}'), -- saved, though the app had stopped listening
    (1, '09:50:40', NULL, 'POST /v1/gave-up', 'ok', 'timed_out', NULL, '{"ms":20000}'), -- nothing ties the two rows, so it is two tries
    (1, '09:55:00', 'p1', 'POST /v1/in-a-pocket', NULL, 'timed_out', NULL, '{"ms":900000,"facts":{"away":true}}'),
    (1, '09:55:09', NULL, 'POST /v1/in-a-pocket', 'ok', 'failed', 'TypeError', '{"ms":900000,"facts":{"away":true}}'),
    (1, '09:55:20', 'p1', 'POST /v1/failed-in-a-pocket', 'failed', 'timed_out', '503', '{"ms":900000,"facts":{"away":true}}'),
    -- Without a connection as in a pocket.
    (1, '09:56:00', 'p1', 'POST /v1/no-connection', NULL, 'failed', 'TypeError', '{"facts":{"offline":true}}'),
    (1, '09:56:09', 'p1', 'POST /v1/lost-the-connection', NULL, 'waiting', NULL, '{"ms":10000,"request":"lost"}'),
    (1, '09:56:39', 'p1', 'POST /v1/lost-the-connection', NULL, 'failed', 'TypeError', '{"ms":40000,"request":"lost","facts":{"offline":true}}'),
    (1, '10:00:00', 'p1', 'POST /v1/nothing-more', NULL, 'waiting', NULL, '{"ms":10000}'),
    (1, '10:00:09', 'p7', 'POST /v1/app-closed', NULL, 'waiting', NULL, '{"ms":10000}'), -- how it ended may still be on the phone
    (1, '10:00:20', 'p1', 'POST /v1/app-died', 'abandoned', 'waiting', NULL, '{"ms":10000}'),
    (1, '10:10:00', 'p1', 'POST /v1/left-with-it-open', 'abandoned', 'waiting', NULL, '{"ms":300,"facts":{"away":true}}'),
    (1, '10:10:20', 'p1', 'POST /v1/left-with-it-open', NULL, 'waiting', NULL, '{"ms":300,"facts":{"away":true}}'),
    (1, '10:10:40', 'p1', 'POST /v1/left-without-a-connection', NULL, 'waiting', NULL, '{"ms":10000,"facts":{"offline":true}}'),
    -- Nothing ties a member's rows, but for the moment they began at. How the first of these ended, nobody can say.
    (1, '10:20:00', NULL, 'POST /v1/member-waiting', NULL, 'waiting', NULL, '{"ms":10000}'),
    (1, '10:20:20', NULL, 'POST /v1/member-put-away', NULL, 'waiting', NULL, '{"ms":10000}'),
    (1, '10:20:50', NULL, 'POST /v1/member-put-away', 'ok', 'ok', NULL, '{"ms":40000,"facts":{"away":true}}'),
    (1, '10:21:00', NULL, 'POST /v1/member-cancelled', NULL, 'waiting', NULL, '{"ms":10000}'),
    (1, '10:21:05', NULL, 'POST /v1/member-cancelled', 'abandoned', 'abandoned', NULL, '{"ms":15000}'),
    (1, NULL, 'p1', 'POST /v1/still-open', NULL, 'waiting', NULL, '{"ms":10000}'), -- p1's last row
    (1, '10:30:00', NULL, 'POST /v1/member-in-front', NULL, 'failed', '503', NULL),
    (1, '10:40:00', NULL, 'POST /v1/webhook', 'failed', NULL, '500', '{"app":"","chapter":""}'),
    (1, '10:50:00', 'p1', 'POST /v1/push-tokens', 'failed', 'failed', '503', NULL), -- the app's own
    (1, '11:00:00', 'p1', 'POST /v1/cancelled', 'abandoned', 'abandoned', NULL, NULL),
    (1, '11:00:05', NULL, 'POST /v1/cancelled', 'abandoned', 'abandoned', NULL, NULL),
    (1, '11:00:20', 'p1', 'POST /v1/cancelled', NULL, 'waiting', NULL, '{"ms":10000,"request":"cancelled"}'),
    (1, '11:00:25', 'p1', 'POST /v1/cancelled', 'abandoned', 'abandoned', NULL, '{"ms":15000,"request":"cancelled"}'),
    (1, '11:10:00', 'p1', 'POST /v1/no-signal', NULL, 'failed', 'TypeError', NULL),
    (1, '11:10:05', NULL, 'POST /v1/no-signal', NULL, 'failed', 'response-cut-off', NULL),
    (1, '11:10:09', 'p1', 'POST /v1/no-signal', NULL, 'failed', NULL, NULL),
    (1, '11:20:00', 'p1', 'DELETE /v1/said-why', NULL, 'failed', 'database.unavailable', '{"chapter":""}'), -- our server's own row was lost, and p1 was in no chapter yet
    (1, '11:30:00', 't2', 'POST /v1/unread-body', 'refused', 'refused', '413', '{"unread":true,"chapter":"small"}'),
    (1, '11:40:00', 'p1', 'POST /v1/answered-twice', 'failed', NULL, '503', '{"request":"twice"}'),
    (1, '11:40:01', 'p1', 'POST /v1/answered-twice', 'ok', 'ok', NULL, '{"request":"twice"}'),
    (1, '12:00:00', 'p1', 'GET /v1/one-page', 'failed', 'failed', '503', NULL),
    -- What an AI run was asked for and never made. The first will be tried again, and nobody asked for the last two.
    (1, '12:10:00', NULL, 'ai-run-minutes-draft', NULL, 'failed', 'ai-run-execute', '{"kind":"job","app":"","platform":"","version":""}'),
    (1, '12:10:09', NULL, 'ai-run-minutes-draft', NULL, 'ok', 'ai-run-handler-threw', '{"kind":"job","app":"","platform":"","version":""}'),
    (1, '12:10:20', NULL, 'ai-run-minutes-draft', NULL, 'failed', 'ai-run-failed', '{"kind":"job","app":"","platform":"","version":""}'),
    (1, '12:10:25', NULL, 'ai-run-corpus-index', NULL, 'failed', 'ai-run-failed', '{"kind":"job","app":"","platform":"","version":""}'),
    (1, '12:10:30', NULL, 'a-sweep', NULL, 'failed', 'a-sweep-read', '{"kind":"job","app":"","platform":"","version":""}'),
    -- Seven days are today and the six before it.
    (6, '00:01:00', 'p1', 'POST /v1/window', 'refused', 'refused', '400', NULL),
    (7, '23:59:00', 'p2', 'POST /v1/window', 'refused', 'refused', '400', NULL),
    (7, '23:59:30', 'p1', 'the-day-before', NULL, 'ok', NULL, '{"kind":"screen"}'), -- a step to the first of these

    -- A file is a try of its own, and says how it failed in a row of its own.
    (1, '12:20:00', 'p1', 'upload', NULL, 'waiting', NULL, '{"kind":"shown","ms":10000,"request":"file-1"}'),
    (1, '12:21:00', 'p1', 'upload', NULL, 'failed', NULL, '{"kind":"shown","ms":70000,"request":"file-1"}'),
    (1, '12:21:00', 'p1', 'upload-failed', NULL, 'failed', 'TypeError', '{"kind":"shown","facts":{"kind":"network"}}'),
    (1, '12:21:09', NULL, 'upload', NULL, 'failed', NULL, '{"kind":"shown","ms":70000}'),
    (1, '12:21:09', NULL, 'upload-failed', NULL, 'failed', NULL, '{"kind":"shown","facts":{"kind":"network"}}'),
    (1, '12:30:00', 'p2', 'upload-failed', NULL, 'failed', '413', '{"kind":"shown","facts":{"kind":"refused","status":413}}'), -- before the ten seconds were over
    (1, '12:30:09', 'p2', 'upload-failed', NULL, 'failed', '500', '{"kind":"shown","facts":{"kind":"refused","status":500}}'),
    (1, '12:30:20', 'p2', 'upload-failed', NULL, 'failed', 'odd', '{"kind":"shown","facts":{"kind":"refused"}}'),
    (1, '12:40:00', 'p3', 'upload-failed', NULL, 'failed', 'TypeError', '{"kind":"shown","facts":{"kind":"error","offline":true}}'), -- by the app's own doing
    (1, '12:50:00', 'p4', 'upload', NULL, 'ok', NULL, '{"kind":"shown","ms":60000}'),
    (1, '13:00:00', 'p5', 'upload-failed', NULL, 'failed', NULL, '{"kind":"shown","facts":{"kind":"network"}}'),
    (1, '13:00:09', 'p5', 'upload', NULL, 'ok', NULL, '{"kind":"shown","ms":3000}'),
    -- One of three picked together. Another was on its way, and the third left as this one failed.
    (1, '13:05:00', 'p6', 'upload-failed', NULL, 'failed', '500', '{"kind":"shown","facts":{"kind":"refused","status":500}}'),
    (1, '13:05:05', 'p6', 'upload', NULL, 'ok', NULL, '{"kind":"shown","ms":8000}'),
    (1, '13:05:12', 'p6', 'upload', NULL, 'ok', NULL, '{"kind":"shown","ms":11900}'),
    (1, '13:00:20', 'p1', 'upload-failed', NULL, 'failed', 'TypeError', '{"kind":"shown","facts":{"kind":"network","away":true}}'),
    (1, '13:00:30', 'p1', 'upload-failed', NULL, 'failed', 'TypeError', '{"kind":"shown","facts":{"kind":"network","offline":true}}'),

    -- Slow.
    (1, '13:10:00', 'p1', 'POST /v1/five-seconds', 'ok', 'ok', NULL, '{"ms":5000}'),
    (1, '13:10:09', 'p1', 'POST /v1/over-five', 'ok', 'ok', 'saved.in_part', '{"ms":5001}'),
    (1, '13:10:20', NULL, 'POST /v1/over-five', 'ok', 'ok', NULL, '{"ms":7000}'), -- the wait of the try our server's row counts
    (1, '13:20:00', 'p1', 'POST /v1/put-away', 'ok', 'ok', NULL, '{"ms":12000,"facts":{"away":true}}'),
    (1, '13:20:20', 'p1', 'POST /v1/put-away-late', NULL, 'waiting', NULL, '{"ms":10000,"request":"late"}'),
    (1, '13:20:50', 'p1', 'POST /v1/put-away-late', 'ok', 'ok', NULL, '{"ms":40000,"request":"late","facts":{"away":true}}'),
    (1, '13:21:00', 'p1', 'POST /v1/connection-came-back', 'ok', 'ok', NULL, '{"ms":12000,"facts":{"offline":true}}'),
    (1, '13:30:00', 'p1', 'POST /v1/saved-anyway', 'ok', 'waiting', NULL, '{"ms":10000}'),
    (1, '13:40:00', 'p1', 'POST /v1/ai/ask', 'ok', 'ok', NULL, '{"ms":30000}'),
    (1, '13:40:01', 'p1', 'POST /v1/google-drive-links', 'ok', 'ok', NULL, '{"ms":30000}'),
    (1, '13:40:02', 'p1', 'POST /v1/google-drive-links/pause', 'ok', 'ok', NULL, '{"ms":6000}'),
    (1, '13:40:03', 'p1', 'GET /v1/slow-read', 'ok', 'ok', NULL, '{"ms":30000}'),
    (1, '13:50:00', 'p1', 'left-after-six', NULL, 'abandoned', NULL, '{"kind":"screen","ms":6000}'),
    (1, '13:50:09', 'p1', 'left-after-four', NULL, 'abandoned', NULL, '{"kind":"screen","ms":4000}'),
    (1, '10:09:00', 'p7', 'still-empty', NULL, 'waiting', NULL, '{"kind":"screen","ms":9999}'), -- p7's last row, by a timer that went off early
    (1, '13:50:30', 'p1', 'came-late', NULL, 'waiting', NULL, '{"kind":"screen","ms":10000,"request":"screen"}'),
    (1, '13:50:32', 'p1', 'came-late', NULL, 'ok', NULL, '{"kind":"screen","ms":12000,"request":"screen"}'),
    (1, '13:50:50', NULL, 'signed-out', NULL, 'ok', NULL, '{"kind":"screen","ms":6000,"chapter":""}'),
    (1, '13:51:00', 'p1', 'behind-another', NULL, 'ok', NULL, '{"kind":"screen","ms":900000,"facts":{"away":true}}'),
    (1, '13:51:09', 'p1', 'put-behind', NULL, 'waiting', NULL, '{"kind":"screen","ms":10000,"request":"behind"}'),
    (1, '13:52:30', 'p1', 'put-behind', NULL, 'ok', NULL, '{"kind":"screen","ms":91000,"request":"behind","facts":{"away":true}}'),
    (1, '13:52:40', 'p1', 'in-front-all-along', NULL, 'waiting', NULL, '{"kind":"screen","ms":10000,"request":"front"}'),
    (1, '13:54:01', 'p1', 'in-front-all-along', NULL, 'ok', NULL, '{"kind":"screen","ms":91000,"request":"front"}'),
    (1, '13:54:10', 'p1', 'without-a-connection', NULL, 'waiting', NULL, '{"kind":"screen","ms":10000,"request":"without","facts":{"offline":true}}'),
    (1, '13:54:40', 'p1', 'without-a-connection', NULL, 'ok', NULL, '{"kind":"screen","ms":40000,"request":"without","facts":{"offline":true}}'),
    (1, '13:54:43', 'p1', 'members-came-late', NULL, 'ok', NULL, '{"kind":"screen","ms":3000}'), -- somebody with a name, at the same moment
    (1, '13:54:50', NULL, 'members-came-late', NULL, 'waiting', NULL, '{"kind":"screen","ms":9999}'),
    (1, '13:54:52', NULL, 'members-came-late', NULL, 'ok', NULL, '{"kind":"screen","ms":12000}'),
    (1, '13:54:55', NULL, 'members-came-late', NULL, 'waiting', NULL, '{"kind":"screen","ms":10000}'), -- five seconds after it, another
    (1, '13:54:50', NULL, 'members-put-behind', NULL, 'waiting', NULL, '{"kind":"screen","ms":10000}'),
    (1, '13:59:40', NULL, 'members-put-behind', NULL, 'ok', NULL, '{"kind":"screen","ms":300000,"facts":{"away":true}}'),
    (1, '13:55:00', 'p1', 'POST /v1/slow-save', 'ok', 'ok', NULL, '{"ms":7000}'),
    (1, '13:55:05', 'p1', 'opened-by-the-save', NULL, 'ok', NULL, '{"kind":"screen","ms":12000}'),
    (1, '13:55:06', 'p1', 'slow-by-itself', NULL, 'ok', NULL, '{"kind":"screen","ms":13000}'),
    (1, '13:55:06', NULL, 'POST /v1/slow-save', 'ok', 'ok', NULL, '{"ms":7000}'),
    (1, '13:55:07', NULL, 'slow-by-itself', NULL, 'ok', NULL, '{"kind":"screen","ms":7300}'), -- nothing ties it to the save
    (1, '13:56:00', 'p1', 'POST /v1/quick-save', 'ok', 'ok', NULL, NULL),
    (1, '13:56:04', 'p1', 'slow-after-a-quick-save', NULL, 'ok', NULL, '{"kind":"screen","ms":8000}'),
    -- What kept these saves was no connection. What they opened wasn't slow for that either.
    (1, '13:56:20', 'p1', 'POST /v1/save-in-a-tunnel', 'ok', 'ok', NULL, '{"ms":7060,"facts":{"offline":true}}'),
    (1, '13:56:20', 'p1', 'opened-after-the-tunnel', NULL, 'ok', NULL, '{"kind":"screen","ms":7261}'),
    (1, '13:56:40', 'p1', 'POST /v1/save-cut-off', NULL, 'waiting', NULL, '{"ms":10000,"request":"cut-off"}'),
    (1, '13:57:10', 'p1', 'POST /v1/save-cut-off', 'ok', 'ok', NULL, '{"ms":40000,"request":"cut-off","facts":{"offline":true}}'),
    (1, '13:57:10', 'p1', 'opened-after-the-cut', NULL, 'ok', NULL, '{"kind":"screen","ms":40201}'),
    (1, '13:57:30', 'p1', 'POST /v1/save-still-going', NULL, 'waiting', NULL, '{"ms":10000,"request":"still-going"}'),
    (1, '13:57:32', 'p1', 'slow-meanwhile', NULL, 'ok', NULL, '{"kind":"screen","ms":8000}'),
    (1, '13:58:10', 'p1', 'POST /v1/save-still-going', 'ok', 'ok', NULL, '{"ms":50000,"request":"still-going","facts":{"offline":true}}'),

    -- The wrong screen, and what an app found wrong by itself.
    (1, '14:00:00', 'p1', 'notification-opened', NULL, 'failed', NULL, '{"kind":"fact","screen":"chat","facts":{"category":"events"}}'),
    (1, '14:00:09', 'p1', 'notification-opened', NULL, 'ok', NULL, '{"kind":"fact","screen":"event","facts":{"category":"events"}}'),
    (1, '14:00:20', NULL, 'notification-opened', NULL, 'failed', NULL, '{"kind":"fact","screen":"chat"}'),
    (1, '14:00:30', 'p1', 'notification-opened', NULL, 'refused', NULL, '{"kind":"fact","screen":"channel","facts":{"category":"chat"}}'), -- the message was gone, and its chat said so
    (1, '14:00:35', 'p1', 'notification-opened', NULL, 'failed', NULL, '{"kind":"fact","screen":"chat","facts":{"category":"points","offline":true}}'), -- the screen had no way to come
    (1, '14:00:40', 'p1', 'notification-opened', NULL, 'abandoned', NULL, '{"kind":"fact","screen":"sign-in","facts":{"category":"chat"}}'),
    (1, '14:10:00', 'p1', 'mine-on-screen', NULL, NULL, NULL, '{"kind":"check"}'),
    (1, '14:10:09', NULL, 'messages-in-order', NULL, 'failed', 'twice', '{"kind":"check"}'),

    -- What a page is called on the web, and on a phone.
    (1, '14:20:00', NULL, 'settings/notifications', NULL, 'ok', NULL, '{"kind":"screen","app":"web","platform":""}'),
    (1, '14:20:01', NULL, 'settings-page/notifications', NULL, 'ok', NULL, '{"kind":"screen"}'),
    (1, '14:20:02', NULL, 'settings', NULL, 'ok', NULL, '{"kind":"screen"}'),
    (1, '14:20:03', NULL, 'events/task', NULL, 'ok', NULL, '{"kind":"screen","app":"desktop","platform":""}'),
    (1, '14:20:04', NULL, 'choose-chapter', NULL, 'ok', NULL, '{"kind":"screen","platform":"android"}'),
    (1, '14:20:05', NULL, 'choose-chapter', NULL, 'abandoned', NULL, '{"kind":"screen","platform":"android"}'),

    -- What led up to it. Of one thing changed twice and another between. The last doesn't say what it changed.
    (1, '14:50:00', 'p4', 'PATCH /v1/things', 'failed', 'failed', '503', '{"target":5}'),
    (1, '14:50:10', 'p4', 'PATCH /v1/things', 'ok', 'ok', NULL, '{"target":6}'),
    (1, '14:50:15', 'p4', 'real-names', NULL, 'failed', 'typing', '{"kind":"check"}'),
    (1, '14:50:30', 'p4', 'PATCH /v1/things', NULL, 'waiting', NULL, '{"ms":10000,"target":5,"request":"thing"}'),
    (1, '14:50:40', 'p4', 'PATCH /v1/things', 'failed', 'failed', '503', '{"ms":20000,"target":5,"request":"thing"}'),
    (1, '14:50:50', 'p4', 'PATCH /v1/things', 'failed', 'failed', '503', NULL),
    -- The visit of p9 has only the one step.
    (1, '14:57:59', 'p8', 'too-early', NULL, 'ok', NULL, '{"kind":"screen"}'),
    (1, '14:58:00', 'p8', 'calendar', NULL, 'ok', NULL, '{"kind":"screen","ms":900000,"facts":{"away":true}}'),
    (1, '14:58:10', 'p8', 'sheet', NULL, NULL, NULL, '{"kind":"shown","facts":{"sheet":"new-event"}}'),
    (1, '14:58:20', 'p8', 'notification-opened', NULL, 'ok', NULL, '{"kind":"fact","screen":"event","facts":{"category":"tasks"}}'),
    (1, '14:58:30', 'p8', 'POST /v1/push-tokens', 'ok', 'ok', NULL, NULL),
    (1, '14:58:32', 'p8', 'GET /v1/one-page', 'ok', 'ok', NULL, '{"ms":2000}'), -- read by a screen, and nobody's doing
    (1, '14:59:00', 'p8', 'POST /v1/left-with-it-open', 'abandoned', 'waiting', NULL, '{"ms":250,"facts":{"away":true}}'),
    (1, '14:59:10', 'p8', 'POST /v1/left-without-a-connection', NULL, 'waiting', NULL, '{"ms":10000,"facts":{"offline":true}}'),
    (1, '14:59:20', 'p8', 'upload', NULL, 'ok', NULL, '{"kind":"shown","ms":2000}'),
    (1, '14:59:25', 'p8', 'upload-failed', NULL, 'failed', 'TypeError', '{"kind":"shown","facts":{"kind":"error"}}'),
    (1, '14:59:30', 'p8', 'upload', NULL, 'failed', NULL, '{"kind":"shown","ms":70000}'),
    (1, '14:59:30', 'p8', 'upload-failed', NULL, 'failed', NULL, '{"kind":"shown","facts":{"kind":"network"}}'),
    (1, '15:00:00', 'p8', 'POST /v1/steps', 'failed', 'failed', '503', '{"facts":{"offline":true}}'), -- it was back in time to hear so
    (1, '15:00:00', 'p8', 'toast', NULL, NULL, NULL, '{"kind":"shown","facts":{"toast":"not-saved"}}'),
    (1, '15:00:01', 'p8', 'afterwards', NULL, 'ok', NULL, '{"kind":"screen"}'),
    (1, '15:10:00', 'p9', 'POST /v1/steps', 'failed', 'failed', '503', NULL),

    -- An outage: our server failed at three things within five minutes, and again in the next five.
    -- One of them fails all day long.
    (2, '09:55:00', 'p6', 'GET /v1/down/c', 'failed', 'failed', '503', NULL),
    (2, '10:00:00', 'p6', 'GET /v1/down/c', 'failed', 'failed', '503', NULL),
    (2, '10:02:00', 'p1', 'POST /v1/down/a', 'failed', 'failed', 'AService.save', NULL),
    (2, '10:02:09', 'p1', 'POST /v1/down/a', 'ok', 'ok', NULL, NULL),
    (2, '10:04:00', 't1', 'POST /v1/down/b', 'failed', 'failed', 'BService.save', '{"app":"web","platform":""}'),
    (2, '10:07:00', 'p1', 'POST /v1/down/a', 'failed', 'failed', 'AService.save', NULL),
    (2, '10:09:00', NULL, 'POST /v1/down/b', 'failed', 'failed', 'BService.other', '{"chapter":"small"}'),
    (2, '10:09:05', 'p6', 'GET /v1/down/c', 'failed', 'failed', '503', NULL),
    (2, '10:11:00', 'p6', 'GET /v1/down/c', 'failed', 'failed', '503', NULL),
    (2, '10:12:00', 'p6', 'GET /v1/down/c', 'failed', 'failed', '503', NULL),
    -- What heard nothing meanwhile is in it, and a file. What heard nothing before or after is not.
    (2, '09:59:00', 'p2', 'POST /v1/before-it', NULL, 'timed_out', NULL, '{"ms":20000}'),
    (2, '10:01:00', 'p2', 'POST /v1/down/b', NULL, 'timed_out', NULL, '{"ms":20000}'),
    (2, '10:06:00', 'p3', 'upload-failed', NULL, 'failed', NULL, '{"kind":"shown","facts":{"kind":"network"}}'),
    (2, '10:06:30', 'p3', 'upload-failed', NULL, 'failed', '503', '{"kind":"shown","facts":{"kind":"refused","status":503}}'),
    (2, '10:11:09', 'p3', 'upload-failed', NULL, 'failed', '503', '{"kind":"shown","facts":{"kind":"refused","status":503}}'),
    (2, '10:11:11', 'p3', 'upload-failed', NULL, 'failed', 'too-late', '{"kind":"shown","facts":{"kind":"error"}}'),
    (2, '10:11:20', 'p2', 'POST /v1/down/b', NULL, 'timed_out', NULL, '{"ms":20000}'),
    (2, '10:12:00', 'p2', 'POST /v1/after-it', NULL, 'timed_out', NULL, '{"ms":20000}'),
    -- Every call goes through a guard, and one that can't ask the database fails them all.
    (3, '09:00:00', NULL, 'GET /v1/door/a', 'failed', NULL, 'ChapterGuard.find', NULL),
    (3, '09:00:05', NULL, 'GET /v1/door/b', 'failed', NULL, 'ChapterGuard.find', NULL),
    (3, '09:00:10', NULL, 'PUT /v1/door/c', 'failed', NULL, 'ChapterGuard.find', NULL),
    -- Ten minutes later, another.
    (3, '09:10:00', NULL, 'GET /v1/door/a', 'failed', NULL, 'ChapterGuard.find', NULL),
    (3, '09:10:05', NULL, 'GET /v1/door/b', 'failed', NULL, 'ChapterGuard.find', NULL),
    (3, '09:10:10', NULL, 'PUT /v1/door/c', 'failed', NULL, 'ChapterGuard.find', NULL),
    -- One bug that three things meet.
    (3, '09:30:00', NULL, 'GET /v1/bug/a', 'failed', NULL, 'ThingService.read', NULL),
    (3, '09:30:05', NULL, 'GET /v1/bug/b', 'failed', NULL, 'ThingService.read', NULL),
    (3, '09:30:10', NULL, 'PUT /v1/bug/c', 'failed', NULL, 'ThingService.read', NULL),
    -- One person for whom everything fails.
    (3, '09:40:00', 'p1', 'POST /v1/alone/a', 'failed', 'failed', '503', NULL),
    (3, '09:40:05', 'p1', 'POST /v1/alone/b', 'failed', 'failed', '500', NULL),
    (3, '09:40:10', 'p1', 'GET /v1/alone/c', 'failed', 'failed', '503', NULL),
    -- Two things, one of them twice, and a file.
    (3, '10:00:00', 'p1', 'POST /v1/two/a', 'failed', 'failed', '503', NULL),
    (3, '10:00:05', 'p2', 'POST /v1/two/a', 'failed', 'failed', '503', NULL),
    (3, '10:00:10', 'p1', 'POST /v1/two/b', 'failed', 'failed', '503', NULL),
    (3, '10:00:15', 'p1', 'upload-failed', NULL, 'failed', 'TypeError', '{"kind":"shown","facts":{"kind":"error"}}'),
    -- Phones with too weak a signal, which didn't say so.
    (3, '11:00:00', 'p1', 'POST /v1/signal/a', NULL, 'failed', 'TypeError', NULL),
    (3, '11:00:00', 'p2', 'POST /v1/signal/b', NULL, 'failed', 'TypeError', NULL),
    (3, '11:00:00', 'p1', 'POST /v1/signal/c', NULL, 'failed', 'TypeError', NULL),
    -- Three things, the last of them in the sixth minute.
    (3, '12:00:00', 'p1', 'POST /v1/apart/a', 'failed', 'failed', '503', NULL),
    (3, '12:02:00', 'p2', 'POST /v1/apart/b', 'failed', 'failed', '503', NULL),
    (3, '12:05:00', 'p1', 'POST /v1/apart/c', 'failed', 'failed', '503', NULL),
    -- An outage that went on past the first midnight is whole, and one that didn't is gone.
    (7, '23:57:00', 'p8', 'POST /v1/midnight/a', 'failed', 'failed', '503', NULL),
    (7, '23:58:00', 'p9', 'POST /v1/midnight/a', 'failed', 'failed', '503', NULL),
    (7, '23:59:30', 'p8', 'GET /v1/midnight/b', 'failed', 'failed', '503', NULL),
    (6, '00:00:30', 'p9', 'DELETE /v1/midnight/c', 'failed', 'failed', '503', NULL),
    (7, '23:20:00', 'p1', 'POST /v1/gone/a', 'failed', 'failed', '503', NULL),
    (7, '23:20:05', 'p2', 'POST /v1/gone/b', 'failed', 'failed', '503', NULL),
    (7, '23:20:10', 'p1', 'POST /v1/gone/c', 'failed', 'failed', '503', NULL),

    -- By now the next day in UTC.
    (2, '23:30:00', 'p1', 'POST /v1/late-evening', 'ok', 'ok', NULL, NULL)
  ]) WITH OFFSET AS n, UNNEST(['api', 'app']) AS side
  WHERE side = 'api' AND api IS NOT NULL
    OR side = 'app' AND (saw IS NOT NULL OR JSON_VALUE(more, '$.kind') IS NOT NULL)
)
SELECT
  FORMAT('row-tries-%d-%s', n, side), DATE(said_at),
  -- Our server's clock is five seconds ahead of theirs.
  IF(side = 'api', TIMESTAMP_ADD(said_at, INTERVAL 5 SECOND), said_at),
  IF(side = 'api', 'request', IFNULL(JSON_VALUE(more, '$.kind'), 'act')),
  IF(unread, 'POST (unread)', name),
  IF(side = 'api', api, saw),
  IFNULL(IF(side = 'app', JSON_VALUE(more, '$.saw_code'), NULL), code),
  -- What our server took is nobody's wait.
  IF(side = 'api', 90000, IFNULL(CAST(JSON_VALUE(more, '$.ms') AS INT64), IF(JSON_VALUE(more, '$.kind') IS NULL, 300, NULL))),
  IF(unread, NULL, 'person-' || who),
  IF(unread, NULL, CASE LEFT(who, 1) WHEN 't' THEN TRUE WHEN 'p' THEN FALSE END),
  IF(unread, NULL, NULLIF(IFNULL(JSON_VALUE(more, '$.chapter'), 'north'), '')),
  NULLIF(IFNULL(JSON_VALUE(more, '$.app'), 'mobile'), ''),
  NULLIF(IFNULL(JSON_VALUE(more, '$.platform'), 'ios'), ''),
  NULLIF(IFNULL(JSON_VALUE(more, '$.version'), '1.8.0'), ''),
  request_id,
  IF(side = 'api', NULL, JSON_QUERY(more, '$.facts')),
  'visit-' || IF(who IS NULL, NULL, IFNULL(JSON_VALUE(more, '$.visit'), who)),
  -- Only the app says a row's place in the visit, and what it saved to.
  IF(side = 'api' OR who IS NULL, NULL, n),
  IF(side = 'api' OR who IS NULL, NULL, CAST(JSON_VALUE(more, '$.target') AS INT64)),
  IF(side = 'api', NULL, JSON_VALUE(more, '$.screen'))
FROM line;

-- Six visits of fourteen steps each, the last of which fails.
INSERT INTO lake_check.lake_events (id, arrived_on, happened_at, kind, name, outcome, code, person, team, chapter, app, request_id, visit, seq)
SELECT
  FORMAT('row-many-%d-%d', v, n), DATE(said_at), said_at,
  IF(n = 14, 'act', 'screen'), IF(n = 14, 'POST /v1/many', FORMAT('step %d of %d', n, v)), IF(n = 14, 'failed', 'ok'), IF(n = 14, '503', NULL),
  'person-p9', FALSE, 'north', 'mobile', FORMAT('request-many-%d-%d', v, n), FORMAT('visit-many-%d', v), n
FROM (
  SELECT v, n, TIMESTAMP_ADD(clock(1, '16:00:00'), INTERVAL 600 * v + n SECOND) AS said_at
  FROM UNNEST(GENERATE_ARRAY(1, 6)) AS v, UNNEST(GENERATE_ARRAY(1, 14)) AS n
);

-- A quiet feature's rows say the day, by UTC, and neither who nor which app. Three failing on one day are no outage.
INSERT INTO lake_check.lake_events (id, arrived_on, happened_at, kind, name, outcome, code, chapter)
SELECT FORMAT('row-quiet-%d', n), day, TIMESTAMP(day), kind, name, outcome, code, 'north'
FROM (
  SELECT *, DATE_SUB(DATE(now), INTERVAL days DAY) AS day
  FROM UNNEST(ARRAY<STRUCT<days INT64, kind STRING, name STRING, outcome STRING, code STRING>>[
    (1, 'request', 'POST /v1/quiet/a', 'failed', '503'),
    (1, 'request', 'POST /v1/quiet/a', 'refused', '409'),
    (1, 'request', 'POST /v1/quiet/a', 'ok', NULL),
    (2, 'request', 'POST /v1/quiet/a', 'failed', '503'),
    (1, 'request', 'POST /v1/quiet/b', 'failed', '503'),
    (1, 'request', 'POST /v1/quiet/c', 'failed', '503'),
    (1, 'request', 'POST /v1/quiet/as-it-should', 'refused', 'chat.muted'),
    (1, 'request', 'GET /v1/quiet/page', 'failed', '503'),
    -- One that heard nothing, and another that was still going a day later.
    (2, 'act', 'POST /v1/quiet/d', 'timed_out', NULL),
    (1, 'act', 'POST /v1/quiet/d', 'waiting', NULL),
    -- Two files, and the second had no connection.
    (1, 'shown', 'upload-failed', 'failed', NULL),
    (1, 'shown', 'upload-failed', 'abandoned', NULL)
  ]) WITH OFFSET AS n
);

-- Two other things failed at that very moment, and a quiet one isn't the third of an outage.
INSERT INTO lake_check.lake_events (id, arrived_on, happened_at, kind, name, outcome, code, person, team, chapter, app, request_id, visit, seq)
SELECT CONCAT('row-midnight-', who), day, TIMESTAMP(day), 'request', CONCAT('POST /v1/at-midnight/', who), 'failed', '503', CONCAT('person-', who), FALSE, 'north', 'mobile', CONCAT('request-midnight-', who), NULL, NULL
FROM (SELECT who, DATE_SUB(DATE(now), INTERVAL 1 DAY) AS day FROM UNNEST(['p1', 'p2']) AS who);

-- answers.sql took the last nights away, and the chapters had their names from the last one.
INSERT INTO lake_check.lake_events (id, arrived_on, happened_at, kind, name, facts)
SELECT 'row-night', night, TIMESTAMP(night), 'state', 'night', '{"rows":1}' FROM UNNEST([DATE_SUB(DATE(now), INTERVAL 1 DAY)]) AS night;

CALL lake_check.sql_hourly();

-- Below, a cause and how often it happened.
ASSERT ARRAY_TO_STRING(ARRAY(
  SELECT FORMAT('%s %d', key, times) FROM lake_check.answers_causes WHERE problem IN ('Refused', 'Failed', 'No answer') ORDER BY key
), '\n') = ARRAY_TO_STRING([
  'failed|DELETE /v1/said-why|database.unavailable|mobile 1',
  'failed|PATCH /v1/next-visit|503|mobile 1',
  'failed|PATCH /v1/things|503|mobile 3',
  'failed|POST /v1/alone/a|503|mobile 1',
  'failed|POST /v1/alone/b|500|mobile 1',
  'failed|POST /v1/apart/a|503|mobile 1',
  'failed|POST /v1/apart/b|503|mobile 1',
  'failed|POST /v1/apart/c|503|mobile 1',
  'failed|POST /v1/at-midnight/p1|503|mobile 1',
  'failed|POST /v1/at-midnight/p2|503|mobile 1',
  'failed|POST /v1/door-stuck|SupabaseAuthGuard.canActivate|mobile 1',
  'failed|POST /v1/failed-in-a-pocket|503|mobile 1',
  'failed|POST /v1/in-front-of-us|503|mobile 1',
  'failed|POST /v1/many|503|mobile 6',
  'failed|POST /v1/members-retry|503|mobile 1',
  'failed|POST /v1/mixed|503|mobile 5',
  'failed|POST /v1/next-message|503|mobile 1',
  'failed|POST /v1/steps|503|mobile 2',
  'failed|POST /v1/two/a|503|mobile 2',
  'failed|POST /v1/two/b|503|mobile 1',
  'failed|POST /v1/worked-before|ThingService.save|mobile 1',
  'failed|PUT /v1/bug/c|ThingService.read|mobile 1',
  'failed|ai-run-minutes-draft|ai-run-failed| 1',
  'failed|upload|500|mobile 2',
  'failed|upload|TypeError|mobile 3',
  'failed|upload|too-late|mobile 1',
  'no-answer|POST /v1/after-it||mobile 1',
  'no-answer|POST /v1/app-died||mobile 1',
  'no-answer|POST /v1/before-it||mobile 1',
  'no-answer|POST /v1/gave-up||mobile 1',
  'no-answer|POST /v1/no-signal||mobile 3',
  'no-answer|POST /v1/nothing-more||mobile 1',
  'no-answer|POST /v1/signal/a||mobile 1',
  'no-answer|POST /v1/signal/b||mobile 1',
  'no-answer|POST /v1/signal/c||mobile 1',
  'no-answer|upload||mobile 3',
  'refused|POST /v1/joining|invite.expired|web 2',
  'refused|POST /v1/too-many|429|mobile 2',
  'refused|POST /v1/unread-body|413|mobile 1',
  'refused|POST /v1/window|400|mobile 1',
  'refused|PUT /v1/closed|attendance.check_in.window_closed|mobile 1',
  'refused|upload|413|mobile 1',
  'refused|upload|odd|mobile 1'
], '\n') AS 'answers.causes has what went wrong for good: not what worked on a later try, was saved after all or was refused as it should be, nor what the app sent by itself';
ASSERT ARRAY_TO_STRING(ARRAY(
  SELECT FORMAT('%s %d %s', key, times, detail) FROM lake_check.answers_causes WHERE problem = 'Slow' ORDER BY key
), '\n') = ARRAY_TO_STRING([
  'slow|POST /v1/gave-up||mobile 1 The longest was 20 seconds',
  'slow|POST /v1/google-drive-links/pause||mobile 1 The longest was 6 seconds',
  'slow|POST /v1/member-put-away||mobile 1 At least 10 seconds',
  'slow|POST /v1/member-waiting||mobile 1 At least 10 seconds',
  'slow|POST /v1/over-five||mobile 2 The longest was 7 seconds',
  'slow|POST /v1/put-away-late||mobile 1 At least 10 seconds',
  'slow|POST /v1/save-cut-off||mobile 1 At least 10 seconds',
  'slow|POST /v1/save-still-going||mobile 1 At least 10 seconds',
  'slow|POST /v1/saved-anyway||mobile 1 At least 10 seconds',
  'slow|POST /v1/slow-save||mobile 2 The longest was 7 seconds',
  'slow|came-late||mobile 1 The longest was 12 seconds',
  'slow|in-front-all-along||mobile 1 The longest was 91 seconds',
  'slow|left-after-six||mobile 1 The longest was 6 seconds',
  'slow|members-came-late||mobile 2 At least 12 seconds',
  'slow|members-put-behind||mobile 1 At least 10 seconds',
  'slow|put-behind||mobile 1 At least 10 seconds',
  'slow|signed-out||mobile 1 The longest was 6 seconds',
  'slow|slow-after-a-quick-save||mobile 1 The longest was 8 seconds',
  'slow|slow-by-itself||mobile 2 The longest was 13 seconds',
  'slow|slow-meanwhile||mobile 1 The longest was 8 seconds',
  'slow|still-empty||mobile 1 At least 9 seconds'
], '\n') AS 'answers.causes has every wait of more than five seconds with the app in front and a connection, but for what is given longer, and whether it went on';
-- The app was put away then, and came back more than a minute later.
ASSERT (
  SELECT last_seen = DATETIME(clock(1, '13:51:09'), 'America/New_York') AND ENDS_WITH(steps, 'Opened Put behind, still waiting after 10 seconds')
  FROM lake_check.answers_causes WHERE key = 'slow|put-behind||mobile'
) AS 'answers.causes dates a wait by when somebody waited, and its steps end there';
ASSERT ARRAY_TO_STRING(ARRAY(
  SELECT FORMAT('%s %d', key, times) FROM lake_check.answers_causes WHERE problem IN ('Wrong screen', 'Shown wrong', 'Went wrong') ORDER BY key
), '\n') = ARRAY_TO_STRING([
  'check|messages-in-order|twice|mobile 1',
  'check|mine-on-screen||mobile 1',
  'check|real-names|typing|mobile 1',
  'quiet|POST /v1/quiet/a|| 3',
  'quiet|POST /v1/quiet/b|| 1',
  'quiet|POST /v1/quiet/c|| 1',
  'quiet|POST /v1/quiet/d|| 1',
  'quiet|upload|| 1',
  'wrong-screen|notification:events|chat|mobile 1',
  'wrong-screen|notification:unknown|chat|mobile 1'
], '\n') AS 'answers.causes has each wrong screen and each check that failed, and of a quiet feature only that it went wrong';
-- The outages by when they began, each whole though the first began before the first midnight.
ASSERT ARRAY_TO_STRING(ARRAY(
  SELECT FORMAT('%t to %t: %d in %s', first_seen, last_seen, times, detail)
  FROM lake_check.answers_causes WHERE problem = 'Our server failed' ORDER BY first_seen
), '\n') = ARRAY_TO_STRING(ARRAY(
  SELECT FORMAT('%t to %t: %s', DATETIME(began, 'America/New_York'), DATETIME(ended, 'America/New_York'), said)
  FROM UNNEST([
    STRUCT(TIMESTAMP_ADD(clock(7, '23:57:00'), INTERVAL 5 SECOND) AS began, clock(6, '00:00:35') AS ended, '4 in 4 min: Midnight: a, Midnight: b, Midnight: c (delete)' AS said),
    (clock(3, '09:00:05'), clock(3, '09:00:15'), '3 in 1 min: Door: a, Door: b, Door: c (set)'),
    (clock(3, '09:10:05'), clock(3, '09:10:15'), '3 in 1 min: Door: a, Door: b, Door: c (set)'),
    (clock(2, '10:00:05'), clock(2, '10:11:05'), '12 in 12 min: Down: a, Down: b, Down: c, Photo or file')
  ]) ORDER BY began
), '\n') AS 'answers.causes has each outage with what failed in it, and none for one bug, one person or phones that heard nothing';
ASSERT (
  SELECT app = 'Android, iPhone' AND first_seen = DATETIME(clock(1, '09:10:00'), 'America/New_York') AND last_seen = DATETIME(clock(1, '09:10:35'), 'America/New_York')
  FROM lake_check.answers_causes WHERE key = 'failed|POST /v1/mixed|503|mobile'
) AS 'answers.causes says when a cause was first and last seen, and on what';

-- And of what somebody did before it.
ASSERT ARRAY_TO_STRING(ARRAY(
  SELECT steps FROM lake_check.answers_causes WHERE REGEXP_CONTAINS(key, '/(things|window)[|]|^no-answer[|]upload') ORDER BY key
), '\n') = ARRAY_TO_STRING([
  '0:00 Things (change), failed. 0:10 Things (change). 0:15 Names in a chat, failed. 0:30 Things (change), still waiting after 10 seconds. '
  || '0:40 Things (change), failed after 20 seconds. 0:50 Things (change), failed',
  '0:00 Opened Too early. 0:01 Opened Calendar with the app put away. 0:11 Sheet new event. 0:21 Notification opened tasks. '
  || '1:01 Left with it open (add), still waiting with the app put away. 1:11 Left without a connection (add), still waiting with no connection. '
  || '1:21 Photo or file. 1:26 Photo or file, failed. 1:31 Photo or file, failed',
  '0:00 Opened The day before. 1:30 Window (add), refused'
], '\n') AS 'answers.causes has the two minutes before a cause, in order and in words';
ASSERT (
  SELECT ARRAY_LENGTH(SPLIT(steps, '. ')) = 12 AND STARTS_WITH(steps, '0:00 Opened Step 3 of 6. ')
  FROM lake_check.answers_causes WHERE key = 'failed|POST /v1/many|503|mobile'
) AND (
  SELECT LOGICAL_AND(steps IS NULL) FROM lake_check.answers_causes WHERE REGEXP_CONTAINS(key, '^(outage|quiet)|/members-retry')
) AS 'answers.causes has the newest twelve steps, and none for an outage, a quiet feature or somebody unnamed';
-- The link as GitHub reads it, and nothing in it that says whose it was.
ASSERT ARRAY_TO_STRING(ARRAY(
  SELECT CONCAT(REGEXP_EXTRACT(issue, '^[^&]*'), '\n', (
    SELECT STRING_AGG(SAFE_CONVERT_BYTES_TO_STRING(FROM_HEX(REPLACE(SPLIT(part, '=')[OFFSET(1)], '%', ''))), '\n' ORDER BY n)
    FROM UNNEST(SPLIT(issue, '&')) AS part WITH OFFSET AS n WHERE n > 0
  ))
  FROM lake_check.answers_causes WHERE key IN ('failed|POST /v1/mixed|503|mobile', 'refused|POST /v1/window|400|mobile') ORDER BY key
), '\n\n') = REPLACE(REPLACE(ARRAY_TO_STRING([
  'https://github.com/frapplive/Frapp/issues/new?labels=triage',
  'Mixed (add): failed',
  '- What: `POST /v1/mixed`',
  '- What went wrong: Failed. 503',
  '- Where: Android, iPhone, version 1.9.0',
  '- First seen (day), last seen (day)',
  '',
  'From our own records, by the rules in `lake/tries.sql`.',
  '',
  'https://github.com/frapplive/Frapp/issues/new?labels=triage',
  'Window (add): refused',
  '- What: `POST /v1/window`',
  '- What went wrong: Refused. 400',
  '- Where: iPhone, version 1.8.0',
  '- First seen (night), last seen (night)',
  '',
  'The last time, before it:',
  '',
  '- 0:00 Opened The day before',
  '- 1:30 Window (add), refused',
  '',
  'From our own records, by the rules in `lake/tries.sql`.'
], '\n'), '(day)', CAST(DATE_SUB(DATE(now, 'America/New_York'), INTERVAL 1 DAY) AS STRING)),
  '(night)', CAST(DATE_SUB(DATE(now, 'America/New_York'), INTERVAL 6 DAY) AS STRING)) AS 'answers.causes starts an issue about a cause';

-- One of these tries is load.sql's.
ASSERT (SELECT SUM(tries) = 123 AND COUNT(*) = 7 FROM lake_check.answers_days) AS 'answers.days counts each try once, and no quiet or signed-out one';
ASSERT (SELECT SUM(problems) FROM lake_check.answers_days) = (SELECT SUM(times) FROM lake_check.answers_causes) AS 'answers.days adds up to answers.causes';
ASSERT ARRAY_TO_STRING(ARRAY(
  SELECT FORMAT('%s, %s: %d', page, app, times) FROM lake_check.answers_pages WHERE page IN ('Settings', 'Tasks', 'Calendar', 'Choose chapter') ORDER BY page, app
), '; ') = 'Calendar, iPhone: 1; Choose chapter, Android: 1; Settings, Web: 1; Settings, iPhone: 2; Tasks, Desktop app: 1' AS 'answers.pages has each page that opened under one name';
