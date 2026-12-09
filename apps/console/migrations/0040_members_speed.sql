-- What members wait for, on Health › Speed (#7464, src/speed.ts `readMembers`).
--
-- The speed reader also reads Sentry's browser and phone transactions (page load
-- and screen change on the web, app open and screen change on the phone), and
-- keeps their 24-hour and 7-day figures beside the routes' summaries, one row per
-- kind (`route` holds Sentry's op name). How that read went is one more row per
-- environment in speed_reads. `cold` is how many of a web route's calls over 24 hours
-- started a cold function (Vercel's `function_start_type`), null where not read.
-- Only values and a column that may be null are added, so the release before still
-- boots on this schema: it never reads a 'members' row, and its inserts leave `cold` null.
alter table console.speed_summaries drop constraint speed_summaries_source_check;
alter table console.speed_summaries add constraint speed_summaries_source_check check (source in ('api', 'web', 'members-web', 'members-mobile'));
alter table console.speed_reads drop constraint speed_reads_source_check;
alter table console.speed_reads add constraint speed_reads_source_check check (source in ('api', 'web', 'members'));
alter table console.speed_summaries add column cold integer check (cold >= 0);
