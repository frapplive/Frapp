-- What went wrong for people in the last seven days? One row for each cause, with a link that starts a GitHub issue about it.
WITH cause AS (
  SELECT
    key,
    ANY_VALUE(rule) AS rule,
    -- An outage's are all the things that failed in it.
    STRING_AGG(DISTINCT said, ', ' ORDER BY said LIMIT 5) AS said,
    STRING_AGG(DISTINCT name, '`, `' ORDER BY name LIMIT 5) AS names,
    IF(COUNT(DISTINCT code) = 1, MAX(code), NULL) AS code,
    STRING_AGG(DISTINCT device, ', ' ORDER BY device) AS device,
    ARRAY_AGG(version IGNORE NULLS ORDER BY happened_at DESC LIMIT 1)[SAFE_OFFSET(0)] AS version,
    ARRAY_AGG(visit IGNORE NULLS ORDER BY happened_at DESC, visit LIMIT 1)[SAFE_OFFSET(0)] AS visit,
    ARRAY_AGG(IF(visit IS NULL, NULL, happened_at) IGNORE NULLS ORDER BY happened_at DESC LIMIT 1)[SAFE_OFFSET(0)] AS in_visit_at,
    -- An outage lasts from the first thing our server failed at to the last.
    MIN(IFNULL(began, happened_at)) AS first_at,
    MAX(IFNULL(ended, happened_at)) AS last_at,
    COUNT(*) AS times,
    DIV(MAX(waited), 1000) AS longest_s,
    -- No row says how one of the waits ended, so the longest was at least that.
    LOGICAL_OR(went_on) AS went_on
  FROM hurt
  JOIN words USING (name)
  GROUP BY key
),
-- What the last of them did in the two minutes before, the newest twelve steps.
step AS (
  SELECT
    key, happened_at, seq,
    CONCAT(
      IF(kind = 'screen', 'Opened ', ''),
      said,
      IFNULL(CONCAT(' ', REPLACE(COALESCE(JSON_VALUE(facts, '$.sheet'), JSON_VALUE(facts, '$.toast'), JSON_VALUE(facts, '$.category')), '-', ' ')), ''),
      CASE outcome
        WHEN 'refused' THEN ', refused'
        WHEN 'failed' THEN ', failed'
        WHEN 'timed_out' THEN ', no answer'
        WHEN 'abandoned' THEN ', left'
        WHEN 'waiting' THEN ', still waiting'
        ELSE ''
      END,
      -- The app was put away meanwhile, or the device had no connection. What took long then isn't the app's doing.
      CASE
        WHEN JSON_VALUE(facts, '$.away') = 'true' THEN ' with the app put away'
        WHEN JSON_VALUE(facts, '$.offline') = 'true' THEN ' with no connection'
        WHEN ms > 5000 THEN FORMAT(' after %d seconds', DIV(ms, 1000))
        ELSE ''
      END
    ) AS did
  FROM (SELECT key, visit, in_visit_at FROM cause WHERE rule NOT IN ('outage', 'quiet'))
  JOIN around USING (visit)
  JOIN words USING (name)
  WHERE happened_at BETWEEN TIMESTAMP_SUB(in_visit_at, INTERVAL 2 MINUTE) AND in_visit_at
  QUALIFY ROW_NUMBER() OVER (PARTITION BY key ORDER BY happened_at DESC, seq DESC) <= 12
),
last_steps AS (
  SELECT key, STRING_AGG(FORMAT('%d:%02d %s', DIV(at_s, 60), MOD(at_s, 60), did), '. ' ORDER BY happened_at, seq) AS steps
  FROM (SELECT *, TIMESTAMP_DIFF(happened_at, FIRST_VALUE(happened_at) OVER (PARTITION BY key ORDER BY happened_at, seq), SECOND) AS at_s FROM step)
  GROUP BY key
  -- One step says no more than the cause does.
  HAVING COUNT(*) > 1
),
line AS (
  SELECT
    key,
    -- A quiet feature's row says the day alone, by UTC.
    DATETIME(first_at, IF(rule = 'quiet', 'UTC', 'America/New_York')) AS first_seen,
    DATETIME(last_at, IF(rule = 'quiet', 'UTC', 'America/New_York')) AS last_seen,
    IF(rule = 'outage', 'Several things at once', said) AS what,
    CASE rule
      WHEN 'refused' THEN 'Refused'
      WHEN 'failed' THEN 'Failed'
      WHEN 'outage' THEN 'Our server failed'
      WHEN 'no-answer' THEN 'No answer'
      WHEN 'slow' THEN 'Slow'
      WHEN 'wrong-screen' THEN 'Wrong screen'
      WHEN 'check' THEN 'Shown wrong'
      ELSE 'Went wrong'
    END AS problem,
    CASE
      WHEN rule = 'outage' THEN FORMAT('%d min: %s', TIMESTAMP_DIFF(last_at, first_at, MINUTE) + 1, said)
      WHEN rule = 'slow' THEN FORMAT('%s %d seconds', IF(went_on, 'At least', 'The longest was'), longest_s)
      WHEN rule = 'wrong-screen' THEN CONCAT('Ended on ', code)
      ELSE code
    END AS detail,
    device AS app,
    times,
    steps,
    names, version
  FROM cause
  LEFT JOIN last_steps USING (key)
)
SELECT
  * EXCEPT (names, version),
  -- Whoever opens it reads it before pressing Submit. The repository is public, so it says no chapter, no time and not how often.
  CONCAT('https://github.com/frapplive/Frapp/issues/new?labels=triage', (
    -- As an address spells it: % and two hex digits for every byte.
    SELECT STRING_AGG(CONCAT('&', field, '=', REGEXP_REPLACE(TO_HEX(CAST(text AS BYTES)), r'(..)', r'%\1')), '' ORDER BY field DESC)
    FROM UNNEST([
      STRUCT('title' AS field, CONCAT(what, ': ', LOWER(problem)) AS text),
      ('body', CONCAT(
        '- What: `', names, '`',
        '\n- What went wrong: ', problem, IFNULL(CONCAT('. ', detail), ''),
        IFNULL(CONCAT('\n- Where: ', app, IFNULL(CONCAT(', version ', version), '')), ''),
        FORMAT('\n- First seen %t, last seen %t', DATE(first_seen), DATE(last_seen)),
        IFNULL(CONCAT('\n\nThe last time, before it:\n\n- ', REPLACE(steps, '. ', '\n- ')), ''),
        '\n\nFrom our own records, by the rules in `lake/tries.sql`.'
      ))
    ])
  )) AS issue
FROM line
