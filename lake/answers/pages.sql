-- Which pages did people open in the last seven days, and on what? The web and the phone name their screens by themselves, and one page here is all that belong to it.
SELECT
  CASE
    WHEN STARTS_WITH(name, 'settings') OR name = 'chapter-settings' THEN 'Settings'
    WHEN REGEXP_CONTAINS(name, r'(^|/)(task|posting)') THEN 'Tasks'
    WHEN REGEXP_CONTAINS(name, r'(^|/)(meeting|minutes)') THEN 'Minutes'
    WHEN REGEXP_CONTAINS(name, r'^council') THEN 'Council'
    WHEN REGEXP_CONTAINS(name, r'^(chat|messages|channel|thread|new-message|arrange-channels)\b') THEN 'Chat'
    WHEN REGEXP_CONTAINS(name, r'^(events?|calendar)\b') THEN 'Calendar'
    WHEN REGEXP_CONTAINS(name, r'^(resources?|documents|backwork)\b') THEN 'Resources'
    WHEN REGEXP_CONTAINS(name, r'^(directory|members)\b') THEN 'Directory'
    WHEN REGEXP_CONTAINS(name, r'^(edit-)?profile\b') THEN 'Profile'
    WHEN REGEXP_CONTAINS(name, r'^photos?\b') THEN 'Photos'
    WHEN REGEXP_CONTAINS(name, r'^(rush|recruitment|prospect|bid)\b') THEN 'Recruitment'
    WHEN REGEXP_CONTAINS(name, r'^ask\b') THEN 'Frapp Intelligence'
    WHEN name IN ('home', 'index') THEN 'First screen'
    ELSE INITCAP(REPLACE(SPLIT(name, '/')[OFFSET(0)], '-', ' '), '')
  END AS page,
  IFNULL(device, 'Not recorded') AS app,
  COUNT(*) AS times
FROM tried
WHERE what = 'screen' AND how = 'ok' AND counts
GROUP BY page, app
