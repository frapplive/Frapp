-- What is each chapter called? The one answer that names a chapter, and the one no agent may read.
SELECT chapter, JSON_VALUE(facts, '$.name') AS name
FROM whole_night
-- With recording off it has no name, not the one it had the night before.
WHERE is_last AND name = 'chapter' AND JSON_VALUE(facts, '$.name') IS NOT NULL
