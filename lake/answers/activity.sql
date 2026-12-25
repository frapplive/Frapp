-- What did members do this week, and how often the week before? One row for each kind of thing.
SELECT
  CASE kind
    WHEN 'message' THEN 'Wrote in chat'
    WHEN 'reaction' THEN 'Reacted to a message'
    WHEN 'vote' THEN 'Voted in a poll'
    WHEN 'rsvp' THEN 'Answered a sign-up'
    WHEN 'check_in' THEN 'Checked themselves in'
    WHEN 'task' THEN 'Finished a task'
    WHEN 'minutes' THEN 'Posted minutes'
    WHEN 'event_made' THEN 'Made an event'
    WHEN 'joined' THEN 'Joined'
    ELSE kind
  END AS what,
  SUM(IF(ago = 0, people, 0)) AS members,
  SUM(IF(ago = 0, times, 0)) AS this_week,
  SUM(IF(ago = 1, times, 0)) AS last_week,
  COUNTIF(ago = 0 AND people > 0) AS chapters
FROM chapter_weeks
WHERE ago IN (0, 1) AND kind != 'any'
GROUP BY what
