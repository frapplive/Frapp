-- A go given in a chat is recorded on the plan's card (#7019; Paul, 2026-12-05). The session a person speaks to passes on
-- their pick with answer_card, and with it `said`: a link to the person's message, or their words. The card keeps which
-- connection relayed the answer, so the Work page can say "Picked in chat: <option>, relayed by <connection>" and a build
-- reads the person's own words with get_plan.
--
-- The relay columns are filled whenever an agent answers, with or without `said`; a press on the Work page leaves all three
-- null. Only columns that may be null are added, so the release before still boots on this schema.
alter table console.agent_cards
  add column answer_said text check (answer_said is null or char_length(answer_said) between 1 and 1000),
  add column relayed_by_connection_id bigint,
  add column relayed_by_label text;
