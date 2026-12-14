-- Uptime: put right the staging API's checks that a deploy was counted as downtime (#7892, src/uptime.ts).
--
-- Until #7892 a `serving` check was up only when the service's newest revision was ready, so every staging deploy
-- (its new revision made and still starting while the old one served) stored a miss. These 11 checks, the only misses
-- on api-staging from 2026-12-08 to 12-14 bar one, each fell inside a `deploy-staging.yml` run that succeeded. By check,
-- the run(s) then running: 12-08 20:00 48147412817 and 48148048973; 12-08 21:35 48165886699; 12-10 09:00 48509109938;
-- 12-10 18:10 48611333865 and 48612637268; 12-11 00:40 48681970905; 12-12 13:00 48976834890; 12-13 01:30 49050845809;
-- 12-13 02:20 49055223099; 12-13 20:10 49155580614 and 49156482779; 12-13 23:50 49180533543; 12-14 03:00 49201152449.
-- Members saw no outage. They become up, as the new rule would have judged them.
--
-- The twelfth, 2026-12-12 18:05, was Google's admin API answering 503 with no deploy running. It is stored with status
-- 503 already, and the new rule leaves any `serving` 5xx out of the counts, so it is not written here.
--
-- Console data only. A row is matched by its target, its 200 answer and a minute either side of its time (the timer
-- may fire a little early), so a fresh database (the tests) changes nothing.
update console.uptime_checks
set up = true
where target = 'api-staging'
  and not up
  and status = 200
  and exists (
    select 1
    from unnest(array[
      '2026-12-08 20:00:00+00', '2026-12-08 21:35:00+00', '2026-12-10 09:00:00+00', '2026-12-10 18:10:00+00',
      '2026-12-11 00:40:00+00', '2026-12-12 13:00:00+00', '2026-12-13 01:30:00+00', '2026-12-13 02:20:00+00',
      '2026-12-13 20:10:00+00', '2026-12-13 23:50:00+00', '2026-12-14 03:00:00+00'
    ]::timestamptz[]) as missed(minute)
    where uptime_checks.at > missed.minute - interval '1 minute' and uptime_checks.at < missed.minute + interval '1 minute'
  );
