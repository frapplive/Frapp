-- Corners and spacing, a member's own setting (#6720; Paul, 2026-12-04: "let
-- users just change their own settings as they choose").
--
-- The new look's corners-and-spacing switch kept its pick on the device.
-- This column keeps it on the member's account, so it follows them to every
-- device: one of three sets, each a step tighter than the last. 'soft' is
-- the tokens as they are, the look every board is drawn in. The sets and
-- their values live in packages/theme/src/tokens.ts (`shapeSets`); the names
-- here, the API's list (`SHAPES`) and that file's move together.
--
-- Additive: an API older than this migration never reads the column, and the
-- column default gives every existing member the look they have today.

alter table public.user_settings
  add column if not exists shape text not null default 'soft'
    constraint user_settings_shape_check
    check (shape in ('soft', 'balanced', 'crisp'));
