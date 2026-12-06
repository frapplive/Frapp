-- "Investigate" on an incident (#7059, src/investigations.ts).
--
-- A person's press on an open incident starts an agent with no plan and no
-- card: the press is the yes. That start is the kind 'investigate'. Its
-- `issue` holds the incident's number. Its agent finds the root cause and
-- posts it as a plan with a card of fixes; it changes nothing itself.
alter table console.agent_starts drop constraint agent_starts_kind_check;
alter table console.agent_starts add constraint agent_starts_kind_check check (kind in ('test', 'plan', 'build', 'answer', 'chore', 'investigate'));
