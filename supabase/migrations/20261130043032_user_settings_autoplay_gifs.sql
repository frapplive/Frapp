-- Play GIFs automatically (Winston, 2026-11-30).
--
-- spec/behavior/chat/README.md § GIFs → Reduced motion owns the rule. GIFs in
-- chat and in the GIF picker loop as soon as they're drawn, whatever the
-- device's reduced-motion setting says; a member who wants them still turns
-- this off, and each GIF then holds its first frame with a "GIF" badge and
-- plays on hover or focus (web) or a tap (phone). A per-account switch, as
-- Discord's "Automatically play GIFs" is, so it follows the member to every
-- device.
--
-- Additive: an API older than this migration never reads the column, and the
-- column default gives every existing member the new behaviour.

alter table public.user_settings
  add column if not exists autoplay_gifs boolean not null default true;
