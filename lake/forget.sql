-- Who deleted their account? A `forget` row carries the code of one of them. A
-- code seen for the first time is deleted here, and load.sql never lets it in
-- again, so the same list can arrive every night. Only a new code deletes
-- anything, because a delete is billed for every day it touches. Both steps
-- happen or neither does.
IF EXISTS (
  SELECT 1 FROM arrived WHERE kind = 'forget' AND person NOT IN (SELECT person FROM lake.forgotten)
) THEN
  BEGIN TRANSACTION;
  -- Locks the table first, as load.sql does: a second run could otherwise add a
  -- row of theirs between the two steps, or write the same code down twice.
  DELETE FROM lake.events WHERE FALSE;
  -- How many rows, because finding none afterwards proves nothing if the code was wrong.
  INSERT INTO lake.forgotten (person, forgotten_at, rows_removed)
  SELECT person, CURRENT_TIMESTAMP(), COUNT(e.id)
  FROM (SELECT DISTINCT person FROM arrived WHERE kind = 'forget')
  LEFT JOIN lake.events AS e USING (person)
  WHERE person NOT IN (SELECT person FROM lake.forgotten)
  GROUP BY person;
  -- Every table in `lake` that holds a person is deleted from here. check/forget.sql fails when one is missing.
  DELETE FROM lake.events WHERE person IN (SELECT person FROM lake.forgotten);
  COMMIT TRANSACTION;
END IF;
