-- What a plan found of its brief's claims (#7617), so its card shows them first and a refuted one is marked.
--
-- claims: up to twelve {n, claim, verdict, evidence}, in the order the plan sent them: the row's number in the brief's
-- "Already known: verify, don't redo" table, one line of claim, CONFIRMED, REFUTED or UNCHECKED, and one line of evidence.
-- The server checks every limit and refuses anything shaped like a token before a row is written (cards.ts `planClaims`).
-- claims_missing: true when the issue's brief has a claims table and the plan sent none, so its card says so.
--
-- Both are null on every card written before this, and on a plan posted without claims, which keeps the layout it had.
-- Row level security and grants stay as 0009 left them.
alter table console.agent_cards add column claims jsonb check (claims is null or (jsonb_typeof(claims) = 'array' and jsonb_array_length(claims) between 1 and 12));
alter table console.agent_cards add column claims_missing boolean;
