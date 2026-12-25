-- How many members were active, each week of the last half year? Of the chapters big enough to count, and the newest week so far.
SELECT week, SUM(people) AS active
FROM chapter_weeks
WHERE kind = 'any'
GROUP BY week
