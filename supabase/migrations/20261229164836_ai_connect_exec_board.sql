-- The exec board can connect their own AI apps (#9371).
--
-- spec/behavior/ai.md § Connected AI apps owns the rule. `ai:connect` is new:
-- on for a chapter's top tier and off for everyone else, until the chapter
-- changes it. A new chapter gets it from the API's seed
-- (`STARTING_ROLE_TIERS`). This gives each existing chapter's top tier
-- (the lowest position it has, whatever it is called) the same, and the tier trigger rewrites
-- `roles.permissions` for every role in it. A role with the key switched off by
-- hand keeps it off. Councils don't connect apps, so theirs are left alone.
--
-- Undo: update public.role_tiers
--          set permissions = array_remove(permissions, 'ai:connect');
--
-- Locks: row locks on one tier a chapter and the roles in it. Safe to apply
-- twice: a tier that holds the key is not touched.

update public.role_tiers t
   set permissions = t.permissions || array['ai:connect']
  from public.chapters c
 where c.id = t.chapter_id
   and c.kind = 'chapter'
   and t.position = (
         select min(top.position)
           from public.role_tiers top
          where top.chapter_id = t.chapter_id
       )
   and not ('ai:connect' = any (t.permissions));
