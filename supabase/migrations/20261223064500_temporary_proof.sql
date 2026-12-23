-- Temporary: proves the replay refuses SQL that fails. Reverted in the next commit.
ALTER TABLE public.temporary_proof_missing ADD COLUMN proof text;
