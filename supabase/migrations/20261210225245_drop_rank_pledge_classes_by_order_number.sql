-- Drop `rank_pledge_classes_by_order_number` (#6529; Paul, 2026-12-10).
--
-- It placed a member at the place their typed order number named, for the
-- legacy editors' number changes through `PUT /v1/pledge-classes/assignments`.
-- Those editors are deleted, and that route now ignores a sent number, so the
-- fraternal order is set only by drag (`set_fraternal_order`). Nothing calls
-- the function any more. `members.order_number` and its values stay.

drop function if exists public.rank_pledge_classes_by_order_number(uuid, uuid[], uuid[]);
