-- Any school's .edu address, checked from the list in the repo (#8915).
--
-- Until now a school's email could be checked only after someone added its
-- domain to each database by hand. The list is
-- supabase/seed/school_email_domains.json: a `.edu` domain, and the
-- directory's names for the school or schools that use it.
--
-- 1. `school_email_domains.shared`: a domain the list gives to more than one
--    school (one system's campuses, or one school the directory names twice).
--    Any other verified domain still belongs to one school, by index.
-- 2. `schools_for_email_domain`: the one rule for which schools an address
--    proves. The longest verified domain that covers it wins, so
--    `d.umn.edu` is Duluth's though `umn.edu` is the Twin Cities'. A
--    graduate's address (`alumni.example.edu`) proves nothing.
--    `school_accepts_email_domain` and `school_ids_for_email` read it.
-- 3. A school the list doesn't have takes any `.edu` address that is no other
--    school's (`school_takes_email_domain`). The code is sent and typed the
--    same way, and approving the council adds the domain
--    (`decide_council_review`). Until then the school has no verified
--    domain, so its chapters' forms take any email, as before.
-- 4. `apply_school_email_domains`: makes the table say what the list says.
--    Domains staff added are never touched.
-- 5. The list itself.
--
-- Changing the list: edit the file, then make a migration whose body is
-- `node scripts/school-email-domains.mjs`. The PGlite gate fails while the
-- two disagree.
--
-- What members see: a chapter with a confirmed school on the list now has its
-- interest form ask for a school address
-- (spec/behavior/ifc-recruitment.md § Identity and duplicates).
--
-- Locks: SHARE ROW EXCLUSIVE on `school_email_domains` and a row update on
-- about 1,100 `schools`. Both are read a few times a minute at most.
--
-- Promotion: nothing by hand. It replaces the one-school fix in
-- supabase/data-fixes for Rensselaer Polytechnic Institute (#6305), deleted with this, and is
-- safe where that already ran.
-- Check: select count(*) from school_email_domains where status = 'verified';
-- expect at least the count of (domain, school) pairs in the list, and
-- select * from schools_for_email_domain('rpi.edu'); one row.
--
-- Rollback: delete from school_email_domains where verified_via = 'edu_match';
-- set `schools.status` back to 'unverified' where no verified domain is left;
-- drop the new functions; recreate `school_accepts_email_domain`,
-- `start_school_email_verification`, `confirm_school_email_verification`
-- (20261124182353), `school_ids_for_email` (20261216054843),
-- `council_review_facts` and `decide_council_review` (20261222210842); put
-- `school_email_domains_verified_key` back on (domain) where verified; drop
-- the column.

set local lock_timeout = '5s';

-- 1. A domain several schools share ---------------------------------------------

alter table public.school_email_domains
  add column if not exists shared boolean not null default false;

comment on column public.school_email_domains.shared is
  'The list gives this domain to more than one school (#8915). Only apply_school_email_domains sets it.';

drop index if exists public.school_email_domains_verified_key;
create unique index school_email_domains_verified_key
  on public.school_email_domains (domain) where status = 'verified' and not shared;
create unique index if not exists school_email_domains_verified_school_key
  on public.school_email_domains (domain, school_id) where status = 'verified';

-- 2. Which schools an address proves ----------------------------------------------

-- `cs.example.edu` as itself and every domain it sits under, down to two
-- labels, so a lookup reads the index and never every row.
create or replace function public.email_domain_parents(p_domain text)
returns text[]
language sql
immutable
set search_path = public, pg_temp
as $$
  select coalesce(array_agg(array_to_string(l.labels[i:], '.')), '{}')
    from (select string_to_array(lower(p_domain), '.') as labels) l
    cross join lateral generate_series(1, cardinality(l.labels) - 1) as i;
$$;

revoke all on function public.email_domain_parents(text) from public, anon, authenticated;

-- A host a school gives its graduates: `alumni.example.edu`,
-- `mail.alum.example.edu`, `my-alumni.example.edu`, and the three that don't
-- say so. `calumet` is a place. The one home of this rule: the list's test
-- and the API read it here.
create or replace function public.is_alumni_email_domain(p_domain text)
returns boolean
language sql
immutable
set search_path = public, pg_temp
as $$
  select lower(p_domain) ~ 'alum(?!et)'
      or public.email_domain_parents(p_domain)
         && array['aya.yale.edu', 'caa.columbia.edu', 'post.harvard.edu'];
$$;

revoke all on function public.is_alumni_email_domain(text) from public, anon, authenticated;

create or replace function public.schools_for_email_domain(p_domain text)
returns setof uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with covering as (
    select d.school_id,
           rank() over (order by char_length(d.domain) desc) as place
      from public.school_email_domains d
     where d.status = 'verified'
       and d.domain = any (public.email_domain_parents(p_domain))
       and (d.domain = lower(p_domain) or d.include_subdomains)
  )
  select school_id
    from covering
   where place = 1
     and not public.is_alumni_email_domain(p_domain);
$$;

revoke all on function public.schools_for_email_domain(text) from public, anon, authenticated;
grant execute on function public.schools_for_email_domain(text) to service_role;

create or replace function public.school_accepts_email_domain(
  p_school_id uuid,
  p_domain    text
)
returns boolean
language sql
stable
set search_path = public, pg_temp
as $$
  select p_school_id in (select public.schools_for_email_domain(p_domain));
$$;

revoke all on function public.school_accepts_email_domain(uuid, text)
  from public, anon, authenticated;

create or replace function public.school_ids_for_email(p_email text)
returns setof uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.schools_for_email_domain(public.school_email_domain(p_email));
$$;

revoke all on function public.school_ids_for_email(text)
  from public, anon, authenticated;
grant execute on function public.school_ids_for_email(text)
  to service_role;

-- 3. A school the list doesn't have --------------------------------------------------

-- Whether a code may go to this domain for this school: one of its own, or,
-- while it has none, a `.edu` address that proves no other school and that
-- staff haven't said isn't this one's. Who may see a council is still the
-- team's to say.
create or replace function public.school_takes_email_domain(
  p_school_id uuid,
  p_domain    text
)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case
    when exists (
      select 1 from public.school_email_domains d
       where d.school_id = p_school_id and d.status = 'verified'
    ) then public.school_accepts_email_domain(p_school_id, p_domain)
    else lower(p_domain) ~ '^[a-z0-9.-]+\.edu$'
         and not public.is_alumni_email_domain(p_domain)
         and not exists (select 1 from public.schools_for_email_domain(p_domain))
         and not exists (
           select 1 from public.school_email_domains d
            where d.school_id = p_school_id and d.status = 'rejected'
              and d.domain = any (public.email_domain_parents(p_domain))
         )
  end;
$$;

revoke all on function public.school_takes_email_domain(uuid, text)
  from public, anon, authenticated;

-- The domain approving a council would add for its school, from the address
-- its founder proved; null when the school already has one. The whole
-- `example.edu` when no other school is on it and staff haven't refused it,
-- else only the host itself (`framingham.ma.edu` beside `westfield.ma.edu`).
create or replace function public.school_domain_to_add(
  p_school_id uuid,
  p_email     text
)
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with a as (
    select host, substring(host from '[^.]+\.edu$') as whole
      from (select public.school_email_domain(p_email) as host) h
  )
  select case
           when exists (
             select 1 from public.school_email_domains d
              where (d.status = 'verified'
                     and (d.domain = a.whole or right(d.domain, char_length(a.whole) + 1) = '.' || a.whole))
                 or (d.status = 'rejected' and d.school_id = p_school_id and d.domain = a.whole)
           ) then a.host
           else a.whole
         end
    from a
   where a.whole is not null
     and not exists (
       select 1 from public.school_email_domains d
        where d.school_id = p_school_id and d.status = 'verified'
     )
     and public.school_takes_email_domain(p_school_id, a.host);
$$;

revoke all on function public.school_domain_to_add(uuid, text)
  from public, anon, authenticated;

-- As 20261124182353 wrote it, but for the first two checks: any school that
-- isn't suspended, and `school_takes_email_domain`.
create or replace function public.start_school_email_verification(
  p_user_id          uuid,
  p_school_id        uuid,
  p_email            text,
  p_code_salt        text,
  p_code_hash        text,
  p_ip_hash          text,
  p_ttl_seconds      integer,
  p_window_seconds   integer,
  p_max_per_address  integer,
  p_max_per_ip       integer,
  p_max_per_account  integer,
  p_cooldown_seconds integer
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_email text := lower(btrim(p_email));
  v_domain text := public.school_email_domain(p_email);
  v_key text := public.school_email_key(p_email);
  v_since timestamptz := now() - make_interval(secs => p_window_seconds);
  v_last timestamptz;
  v_oldest timestamptz;
  v_count integer;
  v_id uuid;
  v_expires timestamptz;
begin
  if not exists (
    select 1 from public.schools s
     where s.id = p_school_id and s.status <> 'suspended'
  ) then
    return jsonb_build_object('ok', false, 'reason', 'school_not_verifiable');
  end if;

  if v_domain = '' or not public.school_takes_email_domain(p_school_id, v_domain) then
    return jsonb_build_object('ok', false, 'reason', 'wrong_domain');
  end if;

  -- Fixed order: address, IP, account.
  perform pg_advisory_xact_lock(hashtextextended('school_email_code:addr:' || v_key, 0));
  if p_ip_hash is not null then
    perform pg_advisory_xact_lock(hashtextextended('school_email_code:ip:' || p_ip_hash, 0));
  end if;
  perform pg_advisory_xact_lock(hashtextextended('school_email_code:user:' || p_user_id::text, 0));

  delete from public.school_email_verifications
   where created_at < now() - interval '1 day';

  select max(created_at) into v_last
    from public.school_email_verifications
   where user_id = p_user_id and school_id = p_school_id;
  if v_last is not null
     and v_last > now() - make_interval(secs => p_cooldown_seconds) then
    return jsonb_build_object(
      'ok', false, 'reason', 'cooldown',
      'retry_after_seconds',
      ceil(extract(epoch from (v_last + make_interval(secs => p_cooldown_seconds) - now())))::integer
    );
  end if;

  select count(*), min(created_at) into v_count, v_oldest
    from public.school_email_verifications
   where public.school_email_key(email) = v_key and created_at > v_since;
  if v_count >= p_max_per_address then
    return jsonb_build_object(
      'ok', false, 'reason', 'address_limit',
      'retry_after_seconds',
      greatest(1, ceil(extract(epoch from (v_oldest + make_interval(secs => p_window_seconds) - now())))::integer)
    );
  end if;

  if p_ip_hash is not null then
    select count(*), min(created_at) into v_count, v_oldest
      from public.school_email_verifications
     where ip_hash = p_ip_hash and created_at > v_since;
    if v_count >= p_max_per_ip then
      return jsonb_build_object(
        'ok', false, 'reason', 'ip_limit',
        'retry_after_seconds',
        greatest(1, ceil(extract(epoch from (v_oldest + make_interval(secs => p_window_seconds) - now())))::integer)
      );
    end if;
  end if;

  select count(*), min(created_at) into v_count, v_oldest
    from public.school_email_verifications
   where user_id = p_user_id and created_at > v_since;
  if v_count >= p_max_per_account then
    return jsonb_build_object(
      'ok', false, 'reason', 'account_limit',
      'retry_after_seconds',
      greatest(1, ceil(extract(epoch from (v_oldest + make_interval(secs => p_window_seconds) - now())))::integer)
    );
  end if;

  -- Earlier open codes stay open: the API checks only the newest, and
  -- deletes this row if its email doesn't go out, so a failed send leaves
  -- the code already in the member's inbox working. A match closes them all.
  v_expires := now() + make_interval(secs => p_ttl_seconds);
  insert into public.school_email_verifications (
    user_id, school_id, email, code_salt, code_hash, ip_hash, expires_at
  ) values (
    p_user_id, p_school_id, v_email, p_code_salt, p_code_hash, p_ip_hash, v_expires
  )
  returning id into v_id;

  return jsonb_build_object('ok', true, 'id', v_id, 'expires_at', v_expires);
end;
$$;

revoke all on function public.start_school_email_verification(
  uuid, uuid, text, text, text, text, integer, integer, integer, integer, integer, integer
) from public, anon, authenticated;
grant execute on function public.start_school_email_verification(
  uuid, uuid, text, text, text, text, integer, integer, integer, integer, integer, integer
) to service_role;

-- As 20261124182353 wrote it, but for the same check when the code is typed.
create or replace function public.confirm_school_email_verification(
  p_user_id         uuid,
  p_school_id       uuid,
  p_verification_id uuid,
  p_code_hash       text,
  p_max_attempts    integer
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row public.school_email_verifications;
  v_member_id uuid;
begin
  select * into v_row
    from public.school_email_verifications
   where id = p_verification_id
     and user_id = p_user_id
     and school_id = p_school_id
   for update;

  if not found or v_row.closed_at is not null then
    if found and v_row.outcome = 'exhausted' then
      return jsonb_build_object('ok', false, 'reason', 'too_many_attempts');
    end if;
    return jsonb_build_object('ok', false, 'reason', 'no_code');
  end if;

  if v_row.expires_at <= now() then
    return jsonb_build_object('ok', false, 'reason', 'expired');
  end if;

  if v_row.attempts >= p_max_attempts then
    update public.school_email_verifications
       set closed_at = now(), outcome = 'exhausted'
     where id = v_row.id;
    return jsonb_build_object('ok', false, 'reason', 'too_many_attempts');
  end if;

  if v_row.code_hash is distinct from p_code_hash then
    update public.school_email_verifications
       set attempts = attempts + 1,
           closed_at = case when attempts + 1 >= p_max_attempts then now() end,
           outcome = case when attempts + 1 >= p_max_attempts then 'exhausted' end
     where id = v_row.id;
    if v_row.attempts + 1 >= p_max_attempts then
      return jsonb_build_object('ok', false, 'reason', 'too_many_attempts');
    end if;
    return jsonb_build_object(
      'ok', false, 'reason', 'wrong_code',
      'attempts_left', p_max_attempts - v_row.attempts - 1
    );
  end if;

  -- The school or its domain may have changed since the code went out.
  if not exists (
    select 1 from public.schools s
     where s.id = p_school_id and s.status <> 'suspended'
  ) or not public.school_takes_email_domain(
    p_school_id, public.school_email_domain(v_row.email)
  ) then
    return jsonb_build_object('ok', false, 'reason', 'school_not_verifiable');
  end if;

  -- One school address proves one account. Checked only after the code
  -- matched, so only the address's holder learns it is taken, and under a
  -- lock on the school and mailbox, so two accounts confirming the same
  -- address at once can't both pass and meet the unique index.
  perform pg_advisory_xact_lock(hashtextextended(
    'school_email_member:' || p_school_id::text || ':' || public.school_email_key(v_row.email), 0));
  if exists (
    select 1 from public.school_members m
     where m.school_id = p_school_id
       and public.school_email_key(m.verified_email) = public.school_email_key(v_row.email)
       and m.user_id <> p_user_id
  ) then
    update public.school_email_verifications
       set closed_at = now(), outcome = 'superseded'
     where id = v_row.id;
    return jsonb_build_object('ok', false, 'reason', 'address_taken');
  end if;

  insert into public.school_members as m (
    school_id, user_id, status, verified_via, verified_email, verified_at
  ) values (
    p_school_id, p_user_id, 'member', 'email_code', v_row.email, now()
  )
  on conflict (school_id, user_id) do update
     set verified_via = 'email_code',
         verified_email = excluded.verified_email,
         verified_at = excluded.verified_at,
         left_at = null,
         -- A PNM or alum who proves the address again keeps that status.
         status = m.status
  returning m.id into v_member_id;

  update public.school_email_verifications
     set closed_at = now(), outcome = 'verified'
   where id = v_row.id;
  update public.school_email_verifications
     set closed_at = now(), outcome = 'superseded'
   where user_id = p_user_id and school_id = p_school_id and closed_at is null;

  return jsonb_build_object('ok', true, 'member_id', v_member_id);
end;
$$;

revoke all on function public.confirm_school_email_verification(uuid, uuid, uuid, text, integer)
  from public, anon, authenticated;
grant execute on function public.confirm_school_email_verification(uuid, uuid, uuid, text, integer)
  to service_role;

-- As 20261222210842 wrote it, plus `adds_domain`: the domain approving adds.
create or replace function public.council_review_facts(p_council_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'council_id', c.id,
    'council_name', c.name,
    'council_type', c.council_type,
    'school_name', s.name,
    'status', r.status,
    'started_at', r.created_at,
    'started_by_name', u.display_name,
    'started_by_email', sm.verified_email,
    'adds_domain', public.school_domain_to_add(s.id, sm.verified_email),
    'started_title', r.started_title,
    'reference', r.reference,
    'proof', r.proof,
    'decided_at', r.decided_at,
    'decided_by_name', d.display_name,
    'chapters_on_frapp', (
      select count(distinct sc.chapter_id)
        from public.school_chapters sc
        join public.chapters ch on ch.id = sc.chapter_id and ch.kind = 'chapter'
       where sc.school_id = c.council_school_id and sc.status = 'active'
    ),
    'invites_waiting', (
      select count(*)
        from public.council_chapters cc
       where cc.council_id = c.id
         and cc.status = 'proposed' and cc.proposed_by_side = 'council'
    ),
    'other_councils', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'name', o.name, 'approved', o.council_verified_at is not null
             ) order by o.name), '[]'::jsonb)
        from public.chapters o
       where o.council_school_id = c.council_school_id
         and o.kind = 'council' and o.id <> c.id
    )
  )
  from public.council_reviews r
  join public.chapters c on c.id = r.council_id
  join public.schools s on s.id = c.council_school_id
  left join public.users u on u.id = r.started_by and u.deleted_at is null
  left join public.users d on d.id = r.decided_by and d.deleted_at is null
  left join public.school_members sm
    on sm.user_id = u.id and sm.school_id = c.council_school_id and sm.left_at is null
  where r.council_id = p_council_id;
$$;

revoke all on function public.council_review_facts(uuid) from public, anon, authenticated;
grant execute on function public.council_review_facts(uuid) to service_role;

-- As 20261222210842 wrote it, plus adding that domain on `approve`. A school
-- must end up with a domain, or its council would be approved and every
-- address at it refused: `no_school_email` when none can be added (another
-- school took it meanwhile, or the founder's school email is gone).
create or replace function public.decide_council_review(
  p_link_hash text,
  p_actor     uuid,
  p_decision  text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_review public.council_reviews;
  v_school uuid;
  v_domain text;
begin
  if p_decision not in ('approve', 'ask') then
    raise exception 'unknown council review decision %', p_decision;
  end if;

  select * into v_review
    from public.council_reviews
   where link_hash = p_link_hash and link_expires_at > now()
   for update;
  if v_review.council_id is null then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  if public.council_review_insider(v_review.council_id, p_actor) then
    return jsonb_build_object('ok', false, 'reason', 'own_council');
  end if;
  if v_review.status = 'approved' then
    return jsonb_build_object('ok', false, 'reason', 'already_approved');
  end if;

  if p_decision = 'ask' then
    if v_review.status = 'asked' then
      return jsonb_build_object('ok', false, 'reason', 'already_asked');
    end if;
    update public.council_reviews
       set status = 'asked', decided_by = p_actor, decided_at = now(),
           mail_due_at = now(), mail_attempts = 0
     where council_id = v_review.council_id;
  else
    select council_school_id into v_school
      from public.chapters
     where id = v_review.council_id and kind = 'council';
    if not exists (
      select 1 from public.school_email_domains d
       where d.school_id = v_school and d.status = 'verified'
    ) then
      -- Two councils approved at once must not both find it missing.
      lock table public.school_email_domains in share row exclusive mode;
      if not exists (
        select 1 from public.school_email_domains d
         where d.school_id = v_school and d.status = 'verified'
      ) then
        -- The list didn't have this school, so approving its council is what
        -- says the founder's address is the school's.
        select public.school_domain_to_add(v_school, sm.verified_email) into v_domain
          from public.school_members sm
         where sm.school_id = v_school and sm.user_id = v_review.started_by
           and sm.left_at is null;
        if v_domain is null then
          return jsonb_build_object('ok', false, 'reason', 'no_school_email');
        end if;
        perform public.verify_school_domain(
          v_school, v_domain,
          not exists (
            select 1 from public.school_email_domains d
             where d.status = 'verified' and d.domain like '%.' || v_domain
          ),
          'staff', p_actor
        );
        update public.schools
           set status = 'verified', updated_at = now()
         where id = v_school and status = 'unverified';
      end if;
    end if;

    update public.council_reviews
       set status = 'approved', decided_by = p_actor, decided_at = now(),
           mail_due_at = now(), mail_attempts = 0
     where council_id = v_review.council_id;
    update public.chapters
       set council_verified_at = now(), council_verified_by = p_actor
     where id = v_review.council_id and kind = 'council';
  end if;

  return jsonb_build_object('ok', true, 'council_id', v_review.council_id);
end;
$$;

revoke all on function public.decide_council_review(text, uuid, text) from public, anon, authenticated;
grant execute on function public.decide_council_review(text, uuid, text) to service_role;

-- 4. Applying the list -----------------------------------------------------------------

-- `p_list` is the whole list: each domain with the directory names of its
-- schools. Adds what is new, drops what it once added and no longer has, and
-- marks a school with a domain `verified`. What staff said stands: a row they
-- added or refused is never changed, and a domain they gave to a school the
-- list doesn't name for it goes to no other. Returns how many
-- (domain, school) pairs of the list were taken.
create or replace function public.apply_school_email_domains(p_list jsonb)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_count integer;
begin
  lock table public.school_email_domains in share row exclusive mode;

  create temporary table _school_domain_list on commit drop as
  select e.key as domain, s.id as school_id,
         jsonb_array_length(e.value) > 1 as shared
    from jsonb_each(p_list) e
    cross join lateral jsonb_array_elements_text(e.value) as n(name)
    join public.schools s on s.directory_university = n.name
   where not exists (
           select 1
             from public.school_email_domains o
             join public.schools os on os.id = o.school_id
            where o.domain = e.key and o.status = 'verified'
              and o.verified_via = 'staff'
              and (os.directory_university is null or not e.value ? os.directory_university)
         )
     and not exists (
           select 1 from public.school_email_domains o
            where o.domain = e.key and o.school_id = s.id and o.status = 'rejected'
         );

  delete from public.school_email_domains d
   where d.verified_via = 'edu_match'
     and not exists (
       select 1 from _school_domain_list l
        where l.domain = d.domain and l.school_id = d.school_id
     );

  update public.school_email_domains d
     set include_subdomains = true, shared = l.shared
    from _school_domain_list l
   where l.domain = d.domain and l.school_id = d.school_id
     and d.status = 'verified' and d.verified_via = 'edu_match'
     and (not d.include_subdomains or d.shared <> l.shared);

  insert into public.school_email_domains (
    school_id, domain, include_subdomains, shared, status, verified_via, verified_at
  )
  select l.school_id, l.domain, true, l.shared, 'verified', 'edu_match', now()
    from _school_domain_list l
   where not exists (
     select 1 from public.school_email_domains d
      where d.domain = l.domain and d.school_id = l.school_id and d.status = 'verified'
   );

  update public.schools s
     set status = 'verified', updated_at = now()
   where s.status = 'unverified'
     and exists (select 1 from _school_domain_list l where l.school_id = s.id);

  select count(*) into v_count from _school_domain_list;
  drop table _school_domain_list;
  return v_count;
end;
$$;

revoke all on function public.apply_school_email_domains(jsonb)
  from public, anon, authenticated;

-- 5. The list ------------------------------------------------------------------------------

select public.apply_school_email_domains($list${
  "aamu.edu": ["Alabama A&M University"],
  "abac.edu": ["Abraham Baldwin Agricultural College"],
  "abcnash.edu": ["American Baptist College"],
  "acg.edu": ["American College of Greece"],
  "adelphi.edu": ["Adelphi University"],
  "adrian.edu": ["Adrian College"],
  "afacademy.af.edu": ["United States Air Force Academy"],
  "afit.edu": ["Air Force Institute of Technology"],
  "agnesscott.edu": ["Agnes Scott College"],
  "aic.edu": ["American International College"],
  "alaska.edu": ["University of Alaska Anchorage","University of Alaska Fairbanks"],
  "alasu.edu": ["Alabama State University"],
  "albany.edu": ["SUNY-Albany","State University of New York at Albany","University at Albany, SUNY","University at Albany, State University of New York"],
  "albion.edu": ["Albion College"],
  "albright.edu": ["Albright College"],
  "alcorn.edu": ["Alcorn State University"],
  "alfred.edu": ["Alfred University"],
  "allegheny.edu": ["Allegheny College"],
  "allenuniversity.edu": ["Allen University"],
  "alma.edu": ["Alma College"],
  "alverno.edu": ["Alverno College"],
  "american.edu": ["American University"],
  "amherst.edu": ["Amherst College"],
  "angelo.edu": ["Angelo State University"],
  "appstate.edu": ["Appalachian State University"],
  "apsu.edu": ["Austin Peay State University"],
  "arizona.edu": ["University of Arizona"],
  "arkansasbaptist.edu": ["Arkansas Baptist College"],
  "armstrong.edu": ["Armstrong State University","Georgia Southern University–Armstrong Campus"],
  "ashland.edu": ["Ashland College","Ashland University"],
  "astate.edu": ["Arkansas State University"],
  "asu.edu": ["Arizona State University"],
  "asurams.edu": ["Albany State University"],
  "athenaeum.edu": ["Athenaeum of Ohio"],
  "atu.edu": ["Arkansas Tech University"],
  "auburn.edu": ["Auburn University"],
  "augsburg.edu": ["Augsburg University"],
  "augusta.edu": ["Augusta State University","Augusta University"],
  "augustana.edu": ["Augustana College"],
  "aum.edu": ["Auburn University at Montgomery"],
  "aurora.edu": ["Aurora University"],
  "aus.edu": ["American University of Sharjah"],
  "austincollege.edu": ["Austin College"],
  "averett.edu": ["Averett University"],
  "b-sc.edu": ["Barber–Scotia College"],
  "babson.edu": ["Babson College"],
  "bakeru.edu": ["Baker University"],
  "barry.edu": ["Barry University"],
  "barton.edu": ["Barton College"],
  "baruch.cuny.edu": ["Baruch College"],
  "baruchmail.cuny.edu": ["Baruch College"],
  "bates.edu": ["Bates College"],
  "baylor.edu": ["Baylor University"],
  "bc.edu": ["Boston College"],
  "bcmail.cuny.edu": ["Brooklyn College"],
  "bellarmine.edu": ["Bellarmine University"],
  "belmont.edu": ["Belmont University"],
  "beloit.edu": ["Beloit College"],
  "benedict.edu": ["Benedict College"],
  "bennett.edu": ["Bennett College"],
  "bentley.edu": ["Bentley University"],
  "berkeley.edu": ["University of California, Berkeley"],
  "berklee.edu": ["Berklee College of Music"],
  "bethanywv.edu": ["Bethany College"],
  "bgsu.edu": ["Bowling Green State University"],
  "binghamton.edu": ["Binghamton University","State University of New York at Binghamton"],
  "bloomfield.edu": ["Bloomfield College"],
  "bloomu.edu": ["Bloomsburg University of Pennsylvania","Commonwealth University–Bloomsburg"],
  "bluefieldstate.edu": ["Bluefield State College","Bluefield State University"],
  "boisestate.edu": ["Boise State University"],
  "bowdoin.edu": ["Bowdoin College"],
  "bowiestate.edu": ["Bowie State University"],
  "bradley.edu": ["Bradley University"],
  "brandeis.edu": ["Brandeis University"],
  "brenau.edu": ["Brenau University"],
  "bridgeport.edu": ["University of Bridgeport"],
  "bridgew.edu": ["Bridgewater State University"],
  "brockport.edu": ["SUNY Brockport","State University of New York at Brockport"],
  "brooklyn.cuny.edu": ["Brooklyn College"],
  "brown.edu": ["Brown University"],
  "bryant.edu": ["Bryant University"],
  "bsc.edu": ["Birmingham–Southern College"],
  "bsu.edu": ["Ball State University"],
  "bu.edu": ["Boston University"],
  "bucknell.edu": ["Bucknell University"],
  "buffalo.edu": ["State University of New York at Buffalo","University at Buffalo","University at Buffalo, The State University of New York"],
  "buffalostate.edu": ["Buffalo State College","Buffalo State University"],
  "butler.edu": ["Butler University"],
  "bw.edu": ["Baldwin Wallace College","Baldwin Wallace University"],
  "byu.edu": ["Brigham Young University"],
  "byui.edu": ["Brigham Young University–Idaho"],
  "caldwell.edu": ["Caldwell University"],
  "callutheran.edu": ["California Lutheran University"],
  "calpoly.edu": ["California Polytechnic State University","California Polytechnic State University, San Luis Obispo"],
  "calstatela.edu": ["California State University, Los Angeles"],
  "caltech.edu": ["California Institute of Technology"],
  "calu.edu": ["California University of Pennsylvania","PennWest California","Pennsylvania Western University, California"],
  "cameron.edu": ["Cameron University"],
  "campbell.edu": ["Campbell University"],
  "canisius.edu": ["Canisius College","Canisius University"],
  "capital.edu": ["Capital University"],
  "carleton.edu": ["Carleton College"],
  "carlow.edu": ["Carlow University"],
  "carrollu.edu": ["Carroll University"],
  "carthage.edu": ["Carthage College"],
  "case.edu": ["Case Western Reserve University","Western Reserve University"],
  "cau.edu": ["Clark Atlanta University"],
  "cbu.edu": ["Christian Brothers University"],
  "ccny.cuny.edu": ["City College of New York","City College of the City University of New York"],
  "ccsu.edu": ["Central Connecticut State University"],
  "cedarville.edu": ["Cedarville University"],
  "centenary.edu": ["Centenary College of Louisiana"],
  "centenaryuniversity.edu": ["Centenary University"],
  "centralmethodist.edu": ["Central Methodist University"],
  "centralstate.edu": ["Central State University"],
  "centre.edu": ["Centre College"],
  "chapman.edu": ["Chapman University"],
  "charlotte.edu": ["University of North Carolina Charlotte","University of North Carolina at Charlotte"],
  "chatham.edu": ["Chatham University"],
  "chc.edu": ["Chestnut Hill College"],
  "cheyney.edu": ["Cheyney University","Cheyney University of Pennsylvania"],
  "chowan.edu": ["Chowan University"],
  "citadel.edu": ["The Citadel"],
  "citymail.cuny.edu": ["City College of New York","City College of the City University of New York"],
  "citytech.cuny.edu": ["New York City College of Technology"],
  "claflin.edu": ["Clafin College","Claflin University"],
  "claremont.edu": ["Claremont Colleges"],
  "claremontmckenna.edu": ["Claremont McKenna College"],
  "clarion.edu": ["Clarion University of Pennsylvania","Penn West Clarion","PennWest Clarion"],
  "clarkson.edu": ["Clarkson University"],
  "clarku.edu": ["Clark University"],
  "clayton.edu": ["Clayton State University"],
  "cleary.edu": ["Cleary University"],
  "clemson.edu": ["Clemson University"],
  "cmich.edu": ["Central Michigan University"],
  "cmu.edu": ["Carnegie Mellon University"],
  "cn.edu": ["Carson–Newman University"],
  "cnu.edu": ["Christopher Newport University"],
  "coastal.edu": ["Coastal Carolina University"],
  "cobleskill.edu": ["State University of New York at Cobleskill"],
  "coe.edu": ["Coe College"],
  "cofc.edu": ["College of Charleston"],
  "colby.edu": ["Colby College"],
  "colgate.edu": ["Colgate University"],
  "collegeofidaho.edu": ["College of Idaho"],
  "colorado.edu": ["University of Colorado","University of Colorado Boulder","University of Colorado at Boulder"],
  "coloradocollege.edu": ["Colorado College"],
  "coloradomesa.edu": ["Colorado Mesa University"],
  "colostate.edu": ["Colorado State University"],
  "colum.edu": ["Columbia College Chicago"],
  "columbia.edu": ["Columbia University"],
  "columbusstate.edu": ["Columbus State University"],
  "commonwealthu.edu": ["Bloomsburg University of Pennsylvania","Commonwealth University–Bloomsburg","Commonwealth University–Lock Haven","Commonwealth University–Mansfield","Lock Haven University of Pennsylvania","Mansfield University of Pennsylvania"],
  "concord.edu": ["Concord University"],
  "conncoll.edu": ["Connecticut College"],
  "cookman.edu": ["Bethune–Cookman University"],
  "cooper.edu": ["Cooper Union"],
  "coppin.edu": ["Coppin State University"],
  "cornell.edu": ["Cornell University"],
  "cornellcollege.edu": ["Cornell College"],
  "cortland.edu": ["SUNY Cortland","State University of New York at Cortland"],
  "cpp.edu": ["California State Polytechnic University, Pomona"],
  "creighton.edu": ["Creighton University"],
  "csbsju.edu": ["College of Saint Benedict and Saint John's University"],
  "csi.cuny.edu": ["College of Staten Island"],
  "csu.edu": ["Chicago State University"],
  "csub.edu": ["California State University, Bakersfield"],
  "csuchico.edu": ["California State University, Chico"],
  "csudh.edu": ["California State University, Dominguez Hills"],
  "csueastbay.edu": ["California State University, East Bay"],
  "csufresno.edu": ["California State University, Fresno"],
  "csulb.edu": ["California State University, Long Beach"],
  "csum.edu": ["California State University Maritime Academy"],
  "csumb.edu": ["California State University, Monterey Bay"],
  "csun.edu": ["Cal State Northridge","California State University at Northridge","California State University, Northridge"],
  "csuniv.edu": ["Charleston Southern University"],
  "csuohio.edu": ["Cleveland State University"],
  "csupueblo.edu": ["Colorado State University Pueblo"],
  "csus.edu": ["California State University, Sacramento"],
  "csusb.edu": ["California State University, San Bernardino"],
  "csusm.edu": ["California State University, San Marcos"],
  "csustan.edu": ["California State University, Stanislaus"],
  "cua.edu": ["Catholic University of America"],
  "cui.edu": ["Concordia University Irvine"],
  "culver.edu": ["Culver–Stockton College"],
  "cumberland.edu": ["Cumberland University"],
  "cuny.edu": ["City University of New York"],
  "cup.edu": ["California University of Pennsylvania"],
  "cwu.edu": ["Central Washington University"],
  "d.umn.edu": ["University of Minnesota Duluth"],
  "daltonstate.edu": ["Dalton State College"],
  "dartmouth.edu": ["Dartmouth College"],
  "davenport.edu": ["Davenport University"],
  "davidson.edu": ["Davidson College"],
  "dbq.edu": ["University of Dubuque"],
  "delhi.edu": ["State University of New York at Delhi"],
  "deltastate.edu": ["Delta State University"],
  "delval.edu": ["Delaware Valley University"],
  "denison.edu": ["Denison University"],
  "depaul.edu": ["DePaul University"],
  "depauw.edu": ["DePauw University"],
  "desu.edu": ["Delaware State University"],
  "devry.edu": ["DeVry University"],
  "dewv.edu": ["Davis & Elkins College"],
  "dickinson.edu": ["Dickinson College"],
  "dillard.edu": ["Dillard University"],
  "drake.edu": ["Drake University"],
  "drew.edu": ["Drew University"],
  "drexel.edu": ["Drexel University"],
  "drury.edu": ["Drury University"],
  "du.edu": ["University of Denver"],
  "duke.edu": ["Duke University"],
  "duq.edu": ["Duquesne University"],
  "earlham.edu": ["Earlham College"],
  "easternct.edu": ["Eastern Connecticut State University"],
  "eckerd.edu": ["Eckerd College"],
  "ecok.edu": ["East Central University"],
  "ecsu.edu": ["Elizabeth City State University"],
  "ecu.edu": ["East Carolina University"],
  "edgewood.edu": ["Edgewood College"],
  "edinboro.edu": ["Edinboro University of Pennsylvania","PennWest Edinboro","Pennsylvania Western University, Edinboro"],
  "ehc.edu": ["Emory and Henry University"],
  "eiu.edu": ["Eastern Illinois University"],
  "eku.edu": ["Eastern Kentucky University"],
  "elmhurst.edu": ["Elmhurst College","Elmhurst University"],
  "elmira.edu": ["Elmira College"],
  "elon.edu": ["Elon University"],
  "embryriddle.edu": ["Embry–Riddle Aeronautical University"],
  "emerson.edu": ["Emerson College"],
  "emich.edu": ["Eastern Michigan","Eastern Michigan University"],
  "emory.edu": ["Emory University"],
  "emporia.edu": ["Emporia State University"],
  "enmu.edu": ["Eastern New Mexico University"],
  "erau.edu": ["Embry–Riddle Aeronautical University","Embry–Riddle Aeronautical University, Daytona Beach","Embry–Riddle Aeronautical University, Prescott"],
  "esu.edu": ["East Stroudsburg University","East Stroudsburg University of Pennsylvania"],
  "etamu.edu": ["East Texas A&M University","Texas A&M University–Commerce"],
  "etsu.edu": ["East Tennessee State University"],
  "eureka.edu": ["Eureka College"],
  "evansville.edu": ["University of Evansville"],
  "ewc.edu": ["Edward Waters College","Edward Waters University"],
  "ewu.edu": ["Eastern Washington University"],
  "fairfield.edu": ["Fairfield University"],
  "fairmontstate.edu": ["Fairmont State University"],
  "famu.edu": ["Florida A&M University","Florida A&M University–Florida State University College of Engineering","Florida Agricultural and Mechanical University"],
  "fandm.edu": ["Franklin & Marshall College"],
  "farmingdale.edu": ["Farmingdale State College"],
  "fau.edu": ["Florida Atlantic University"],
  "fdu.edu": ["Fairleigh Dickinson University","Fairleigh Dickinson University, Florham"],
  "ferris.edu": ["Ferris State University"],
  "ferrum.edu": ["Ferrum College"],
  "fgcu.edu": ["Florida Gulf Coast University"],
  "fhsu.edu": ["Fort Hays State University"],
  "findlay.edu": ["University of Findlay"],
  "fisk.edu": ["Fisk University"],
  "fit.edu": ["Florida Institute of Technology"],
  "fitchburgstate.edu": ["Fitchburg State University"],
  "fiu.edu": ["Florida International University"],
  "flagler.edu": ["Flagler College"],
  "flsouthern.edu": ["Florida Southern College"],
  "fmarion.edu": ["Francis Marion University"],
  "fmuniv.edu": ["Florida Memorial University"],
  "fordham.edu": ["Fordham University"],
  "francis.edu": ["Saint Francis University","St. Francis University"],
  "franciscan.edu": ["Franciscan University of Steubenville"],
  "franklin.edu": ["Franklin University"],
  "franklincollege.edu": ["Franklin College"],
  "fredonia.edu": ["State University of New York at Fredonia"],
  "fresnostate.edu": ["California State University, Fresno"],
  "frostburg.edu": ["Frostburg State University"],
  "fsu.edu": ["Florida A&M University–Florida State University College of Engineering","Florida State University"],
  "fullerton.edu": ["California State University, Fullerton"],
  "furman.edu": ["Furman University"],
  "fvsu.edu": ["Fort Valley State University"],
  "gac.edu": ["Gustavus Adolphus College"],
  "gallaudet.edu": ["Gallaudet University"],
  "gannon.edu": ["Gannon University"],
  "gatech.edu": ["Georgia Institute of Technology","Georgia Tech"],
  "gcsu.edu": ["Georgia College & State University"],
  "gcu.edu": ["Grand Canyon University"],
  "geneseo.edu": ["SUNY Geneseo","State University of New York College at Geneseo","State University of New York Geneseo","State University of New York at Geneseo"],
  "georgetown.edu": ["Georgetown University"],
  "georgetowncollege.edu": ["Georgetown College"],
  "georgiasouthern.edu": ["Georgia Southern University","Georgia Southern University–Armstrong Campus"],
  "gettysburg.edu": ["Gettysburg College"],
  "ggc.edu": ["Georgia Gwinnett College"],
  "gmu.edu": ["George Mason University"],
  "gonzaga.edu": ["Gonzaga University"],
  "goucher.edu": ["Goucher College"],
  "govst.edu": ["Governors State University"],
  "gram.edu": ["Grambling State University"],
  "greensboro.edu": ["Greensboro College"],
  "grinnell.edu": ["Grinnell College"],
  "gsu.edu": ["Georgia State University"],
  "gsw.edu": ["Georgia Southwestern State University"],
  "gustavus.edu": ["Gustavus Adolphus College"],
  "gvsu.edu": ["Grand Valley State University"],
  "gwu.edu": ["George Washington University","The George Washington University"],
  "hamilton.edu": ["Hamilton College"],
  "hamline.edu": ["Hamline University"],
  "hamptonu.edu": ["Hampton University"],
  "hanover.edu": ["Hanover College"],
  "hartford.edu": ["University of Hartford"],
  "hartwick.edu": ["Hartwick College"],
  "harvard.edu": ["Harvard College","Harvard University"],
  "haverford.edu": ["Haverford College"],
  "hawaii.edu": ["University of Hawaii","University of Hawaii at Hilo","University of Hawaiʻi at Mānoa"],
  "hbu.edu": ["Houston Christian University"],
  "hc.edu": ["Houston Christian University"],
  "hendrix.edu": ["Hendrix College"],
  "heritage.edu": ["Heritage University"],
  "highpoint.edu": ["High Point University"],
  "hillsdale.edu": ["Hillsdale College"],
  "hiram.edu": ["Hiram College"],
  "hmc.edu": ["Harvey Mudd College"],
  "hofstra.edu": ["Hofstra University"],
  "hollins.edu": ["Hollins University"],
  "holycross.edu": ["College of the Holy Cross"],
  "hope.edu": ["Hope College"],
  "howard.edu": ["Howard University"],
  "hsc.edu": ["Hampden–Sydney College"],
  "hssu.edu": ["Harris–Stowe State University"],
  "hsu.edu": ["Henderson State University"],
  "htu.edu": ["Huston–Tillotson University"],
  "humboldt.edu": ["California State Polytechnic University, Humboldt"],
  "hunter.cuny.edu": ["Hunter College"],
  "huntingdon.edu": ["Huntingdon College"],
  "husson.edu": ["Husson College"],
  "hws.edu": ["Hobart and William Smith Colleges"],
  "iastate.edu": ["Iowa State University"],
  "ic.edu": ["Illinois College"],
  "ie.edu": ["IE University"],
  "iit.edu": ["Illinois Institute of Technology"],
  "illinois.edu": ["University of Illinois","University of Illinois Urbana-Champaign","University of Illinois at Urbana–Champaign"],
  "illinoisstate.edu": ["Illinois State University"],
  "illinoistech.edu": ["Illinois Institute of Technology"],
  "ilstu.edu": ["Illinois State University"],
  "indiana.edu": ["Indiana University","Indiana University Bloomington"],
  "indianatech.edu": ["Indiana Institute of Technology"],
  "indstate.edu": ["Indiana State University"],
  "iona.edu": ["Iona College","Iona University"],
  "isu.edu": ["Idaho State University"],
  "ithaca.edu": ["Ithaca College"],
  "iu.edu": ["IUPUI","Indiana University","Indiana University Bloomington","Indiana University Indianapolis","Indiana University Northwest","Indiana University South Bend","Indiana University Southeast","Indiana University–Purdue University Indianapolis"],
  "iub.edu": ["Indiana University Bloomington"],
  "iun.edu": ["Indiana University Northwest"],
  "iup.edu": ["Indiana University of Pennsylvania"],
  "iupui.edu": ["IUPUI","Indiana University Indianapolis","Indiana University–Purdue University Indianapolis"],
  "ius.edu": ["Indiana University Southeast"],
  "iusb.edu": ["Indiana University South Bend"],
  "iwu.edu": ["Illinois Wesleyan University"],
  "jaguar.tamu.edu": ["Texas A&M University–San Antonio"],
  "jarvis.edu": ["Jarvis Christian College","Jarvis Christian University"],
  "jcsu.edu": ["Johnson C. Smith University"],
  "jcu.edu": ["John Carroll University"],
  "jefferson.edu": ["Philadelphia University","Thomas Jefferson University"],
  "jewell.edu": ["William Jewell College"],
  "jh.edu": ["Johns Hopkins University"],
  "jhu.edu": ["Johns Hopkins University"],
  "jjay.cuny.edu": ["John Jay College of Criminal Justice"],
  "jmu.edu": ["James Madison University"],
  "johnshopkins.edu": ["Johns Hopkins University"],
  "jsu.edu": ["Jacksonville State","Jacksonville State University"],
  "jsums.edu": ["Jackson State University"],
  "ju.edu": ["Jacksonville University"],
  "jwu.edu": ["Johnson & Wales University"],
  "k-state.edu": ["Kansas State University","Kansas State University Salina Aerospace and Technology Campus"],
  "kean.edu": ["Kean University"],
  "keene.edu": ["Keene State College"],
  "kennesaw.edu": ["Kennesaw State University"],
  "kent.edu": ["Kent State University"],
  "kenyon.edu": ["Kenyon College"],
  "kettering.edu": ["Kettering University"],
  "knox.edu": ["Knox College"],
  "knoxvillecollege.edu": ["Knoxville College"],
  "ksu.edu": ["Kansas State University","Kansas State University Salina Aerospace and Technology Campus"],
  "ku.edu": ["University of Kansas"],
  "kutztown.edu": ["Kutztown University","Kutztown University of Pennsylvania"],
  "kwc.edu": ["Kentucky Wesleyan College"],
  "kysu.edu": ["Kentucky State University"],
  "kzoo.edu": ["Kalamazoo College"],
  "lafayette.edu": ["Lafayette College"],
  "lagrange.edu": ["LaGrange College"],
  "lakeerie.edu": ["Lake Erie College"],
  "lakeforest.edu": ["Lake Forest College"],
  "lamar.edu": ["Lamar University"],
  "lander.edu": ["Lander University"],
  "lanecollege.edu": ["Lane College"],
  "langston.edu": ["Langston University"],
  "lasalle.edu": ["La Salle University"],
  "latech.edu": ["Louisiana Tech University"],
  "laverne.edu": ["University of La Verne"],
  "lawrence.edu": ["Lawrence University"],
  "lc.cuny.edu": ["Lehman College"],
  "lclark.edu": ["Lewis & Clark College"],
  "lcsc.edu": ["Lewis–Clark State College"],
  "lehigh.edu": ["Lehigh University"],
  "lehman.cuny.edu": ["Lehman College"],
  "lemoyne.edu": ["Le Moyne College"],
  "lewisu.edu": ["Lewis University"],
  "lfc.edu": ["Lake Forest College"],
  "lhup.edu": ["Commonwealth University–Lock Haven","Lock Haven University of Pennsylvania"],
  "liberty.edu": ["Liberty University"],
  "lincoln.edu": ["Lincoln University"],
  "lincolnu.edu": ["Lincoln University of Missouri"],
  "lindenwood.edu": ["Lindenwood University"],
  "linfield.edu": ["Linfield University"],
  "lipscomb.edu": ["Lipscomb University"],
  "liu.edu": ["LIU Brooklyn","LIU Post","Long Island University","Long Island University C.W. Post Campus","Southampton College of LIU"],
  "liunet.edu": ["LIU Brooklyn","LIU Post","Long Island University","Long Island University C.W. Post Campus"],
  "livingstone.edu": ["Livingstone College"],
  "lmu.edu": ["Loyola Marymount University"],
  "loc.edu": ["Le Moyne-Owen College","LeMoyne–Owen College"],
  "lockhaven.edu": ["Commonwealth University–Lock Haven","Lock Haven University of Pennsylvania"],
  "longwood.edu": ["Longwood College","Longwood University"],
  "loras.edu": ["Loras College"],
  "louisiana.edu": ["University of Louisiana at Lafayette"],
  "louisville.edu": ["University of Louisville"],
  "loyno.edu": ["Loyola University New Orleans"],
  "loyola.edu": ["Loyola University Maryland"],
  "lr.edu": ["Lenoir–Rhyne University"],
  "lssu.edu": ["Lake Superior State University"],
  "lsu.edu": ["Louisiana State University"],
  "lsua.edu": ["Louisiana State University of Alexandria"],
  "lsus.edu": ["Louisiana State University Shreveport"],
  "ltu.edu": ["Lawrence Institute of Technology","Lawrence Technological University"],
  "luc.edu": ["Loyola University Chicago"],
  "luther.edu": ["Luther College"],
  "lvc.edu": ["Lebanon Valley College"],
  "lycoming.edu": ["Lycoming College"],
  "lynchburg.edu": ["Lynchburg College","University of Lynchburg"],
  "lynn.edu": ["Lynn University"],
  "lyon.edu": ["Lyon College"],
  "macalester.edu": ["Macalester College"],
  "maine.edu": ["University of Maine","University of Maine at Machias","University of Southern Maine"],
  "manhattan.edu": ["Manhattan College","Manhattan University"],
  "mansfield.edu": ["Commonwealth University–Mansfield","Mansfield University of Pennsylvania"],
  "marietta.edu": ["Marietta College"],
  "marist.edu": ["Marist College","Marist University"],
  "marquette.edu": ["Marquette University"],
  "marshall.edu": ["Marshall University"],
  "marybaldwin.edu": ["Mary Baldwin University"],
  "marygrove.edu": ["Marygrove College"],
  "marymount.edu": ["Marymount University"],
  "maryvillecollege.edu": ["Maryville College"],
  "mc.edu": ["Mississippi College"],
  "mccn.edu": ["Mount Carmel College of Nursing"],
  "mcdaniel.edu": ["McDaniel College"],
  "mckendree.edu": ["McKendree University"],
  "mcneese.edu": ["McNeese State University"],
  "mec.cuny.edu": ["Medgar Evers College"],
  "memphis.edu": ["University of Memphis"],
  "mercer.edu": ["Mercer University"],
  "mercy.edu": ["Mercy University"],
  "mercyhurst.edu": ["Mercyhurst University"],
  "merrimack.edu": ["Merrimack College"],
  "methodist.edu": ["Methodist University"],
  "mga.edu": ["Middle Georgia College","Middle Georgia State University"],
  "mhu.edu": ["Mars Hill University"],
  "miami.edu": ["University of Miami"],
  "miamioh.edu": ["Miami University"],
  "middlebury.edu": ["Middlebury College"],
  "midlandu.edu": ["Midland University"],
  "miles.edu": ["Miles College"],
  "millersville.edu": ["Millersville University","Millersville University of Pennsylvania"],
  "millikin.edu": ["Millikin University"],
  "millsaps.edu": ["Millsaps College"],
  "mines.edu": ["Colorado School of Mines"],
  "misericordia.edu": ["Misericordia University"],
  "missouri.edu": ["University of Missouri"],
  "missouristate.edu": ["Missouri State University"],
  "missouriwestern.edu": ["Missouri Western State College","Missouri Western State University"],
  "mit.edu": ["Massachusetts Institute of Technology"],
  "mmc.edu": ["Meharry Medical College"],
  "mmm.edu": ["Marymount Manhattan College"],
  "mnstate.edu": ["Minnesota State University Moorhead"],
  "mnsu.edu": ["Minnesota State University, Mankato"],
  "monmouth.edu": ["Monmouth University"],
  "monmouthcollege.edu": ["Monmouth College"],
  "monroeu.edu": ["Monroe University"],
  "montana.edu": ["Montana State University","Montana State University–Bozeman"],
  "montclair.edu": ["Montclair State University"],
  "montevallo.edu": ["University of Montevallo"],
  "moravian.edu": ["Moravian College","Moravian University"],
  "morehead-st.edu": ["Morehead State University"],
  "moreheadstate.edu": ["Morehead State University"],
  "morehouse.edu": ["Morehouse College"],
  "morgan.edu": ["Morgan State University"],
  "morningside.edu": ["Morningside University"],
  "morris.edu": ["Morris College"],
  "morrisbrown.edu": ["Morris Brown College"],
  "mountainstate.edu": ["Mountain State University"],
  "mountunion.edu": ["University of Mount Union"],
  "moval.edu": ["Missouri Valley College"],
  "msj.edu": ["Mount St. Joseph University"],
  "msoe.edu": ["Milwaukee School of Engineering"],
  "msstate.edu": ["Mississippi State University"],
  "mssu.edu": ["Missouri Southern State University"],
  "mst.edu": ["Missouri University of Science and Technology"],
  "msu.edu": ["Michigan State University"],
  "msubillings.edu": ["Montana State University Billings"],
  "msudenver.edu": ["Metropolitan State University of Denver"],
  "msutexas.edu": ["Midwestern State University"],
  "mtech.edu": ["Montana Technological University"],
  "mtholyoke.edu": ["Mount Holyoke College"],
  "mtsu.edu": ["Middle Tennessee State University"],
  "mtu.edu": ["Michigan Tech","Michigan Technological University"],
  "muhlenberg.edu": ["Muhlenberg College"],
  "muohio.edu": ["Miami University"],
  "murraystate.edu": ["Murray State University"],
  "muskingum.edu": ["Muskingum University"],
  "muw.edu": ["Mississippi University for Women"],
  "mvsu.edu": ["Mississippi Valley State University"],
  "mwsu.edu": ["Midwestern State University"],
  "myhunter.cuny.edu": ["Hunter College"],
  "nau.edu": ["Northern Arizona University"],
  "naz.edu": ["Nazareth University"],
  "ncat.edu": ["North Carolina A&T State University","North Carolina Agricultural and Technical State University"],
  "nccu.edu": ["North Carolina Central University"],
  "ncsu.edu": ["North Carolina State University"],
  "ncwc.edu": ["North Carolina Wesleyan University"],
  "ncwu.edu": ["North Carolina Wesleyan University"],
  "nd.edu": ["University of Notre Dame"],
  "ndsu.edu": ["North Dakota State University"],
  "nebrwesleyan.edu": ["Nebraska Wesleyan University"],
  "neiu.edu": ["Northeastern Illinois University"],
  "neu.edu": ["Northeastern University"],
  "nevadastate.edu": ["Nevada State College"],
  "newberry.edu": ["Newberry College"],
  "newhaven.edu": ["University of New Haven"],
  "newpaltz.edu": ["State University of New York at New Paltz"],
  "niagara.edu": ["Niagara University"],
  "nicholls.edu": ["Nicholls State University"],
  "niu.edu": ["Northern Illinois University"],
  "njcu.edu": ["New Jersey City University"],
  "njit.edu": ["New Jersey Institute of Technology"],
  "nku.edu": ["Northern Kentucky University"],
  "nl.edu": ["National Louis University"],
  "nmsu.edu": ["New Mexico State University"],
  "nmt.edu": ["New Mexico Institute of Mining and Technology"],
  "nmu.edu": ["Northern Michigan University"],
  "northeastern.edu": ["Mills College at Northeastern University","Northeastern University"],
  "northwestern.edu": ["Northwestern University"],
  "northwood.edu": ["Northwood University"],
  "norwich.edu": ["Norwich University"],
  "nova.edu": ["Nova Southeastern University"],
  "nsc.edu": ["Nevada State College"],
  "nsu.edu": ["Norfolk State University"],
  "nsula.edu": ["Northwestern State University","Northwestern State University of Louisiana"],
  "nsuok.edu": ["Northeastern State University"],
  "nwmissouri.edu": ["Northwest Missouri State University"],
  "nwosu.edu": ["Northwestern Oklahoma State University"],
  "nyit.edu": ["New York Institute of Technology"],
  "nyu.edu": ["New York University","New York University Tandon School of Engineering","Polytechnic University of New York"],
  "oakland.edu": ["Oakland University"],
  "oberlin.edu": ["Oberlin College"],
  "odu.edu": ["Old Dominion University"],
  "oglethorpe.edu": ["Oglethorpe University"],
  "ohio-state.edu": ["Ohio State University"],
  "ohio.edu": ["Ohio University"],
  "ohiou.edu": ["Ohio University"],
  "oit.edu": ["Oregon Institute of Technology","Oregon Institute of Technology, Klamath Falls"],
  "okcu.edu": ["Oklahoma City University"],
  "okstate.edu": ["Oklahoma State University","Oklahoma State University–Oklahoma City","Oklahoma State University–Stillwater"],
  "oldwestbury.edu": ["State University of New York at Old Westbury"],
  "olemiss.edu": ["University of Mississippi"],
  "ollusa.edu": ["Our Lady of the Lake University"],
  "oneonta.edu": ["SUNY Oneonta","State University of New York at Oneonta"],
  "onu.edu": ["Ohio Northern University"],
  "oregonstate.edu": ["Oregon State University"],
  "orst.edu": ["Oregon State University"],
  "osu.edu": ["Ohio State University"],
  "osuokc.edu": ["Oklahoma State University–Oklahoma City"],
  "oswego.edu": ["State University of New York at Oswego"],
  "ottawa.edu": ["Ottawa University"],
  "otterbein.edu": ["Otterbein University"],
  "ou.edu": ["University of Oklahoma"],
  "owu.edu": ["Ohio Wesleyan","Ohio Wesleyan University"],
  "oxy.edu": ["Occidental College"],
  "pace.edu": ["Pace University","Pace University Pleasantville"],
  "pacific.edu": ["University of the Pacific"],
  "paine.edu": ["Paine College"],
  "pct.edu": ["Pennsylvania College of Technology"],
  "pdx.edu": ["Portland State University"],
  "pennwest.edu": ["California University of Pennsylvania","Clarion University of Pennsylvania","Edinboro University of Pennsylvania","Penn West Clarion","PennWest California","PennWest Clarion","PennWest Edinboro","Pennsylvania Western University","Pennsylvania Western University, California","Pennsylvania Western University, Edinboro"],
  "pepperdine.edu": ["Pepperdine University"],
  "pfw.edu": ["Purdue University Fort Wayne"],
  "philander.edu": ["Philander Smith College","Philander Smith University"],
  "philau.edu": ["Philadelphia University"],
  "phoenix.edu": ["University of Phoenix"],
  "piedmont.edu": ["Piedmont University"],
  "pitt.edu": ["University of Pittsburgh","University of Pittsburgh at Johnstown"],
  "pittstate.edu": ["Pittsburg State University"],
  "plattsburgh.edu": ["Plattsburgh State University of New York","State University of New York at Plattsburgh"],
  "plymouth.edu": ["Plymouth State University"],
  "pnw.edu": ["Purdue University Northwest"],
  "pointpark.edu": ["Point Park University"],
  "pomona.edu": ["Pomona College"],
  "potsdam.edu": ["State University of New York at Potsdam"],
  "pqc.edu": ["Paul Quinn College"],
  "pratt.edu": ["Pratt Institute"],
  "presby.edu": ["Presbyterian College"],
  "princeton.edu": ["Princeton University"],
  "providence.edu": ["Providence College"],
  "psu.edu": ["Penn State","Penn State Altoona","Penn State Erie, The Behrend College","Penn State Harrisburg","Penn State University","Pennsylvania State University"],
  "pucpr.edu": ["Pontifical Catholic University of Puerto Rico"],
  "pugetsound.edu": ["College of Puget Sound","University of Puget Sound"],
  "purdue.edu": ["Purdue University"],
  "pvamu.edu": ["Prairie View A&M University"],
  "qatar.tamu.edu": ["Texas A&M University at Qatar"],
  "qc.cuny.edu": ["Queens College, City University of New York"],
  "qmail.cuny.edu": ["Queens College, City University of New York"],
  "qu.edu": ["Quinnipiac University"],
  "queens.edu": ["Queens University of Charlotte"],
  "quinnipiac.edu": ["Quinnipiac University"],
  "radford.edu": ["Radford University"],
  "ramapo.edu": ["Ramapo College","Ramapo College of New Jersey"],
  "randolphcollege.edu": ["Randolph College"],
  "redlands.edu": ["University of Redlands"],
  "reed.edu": ["Reed College"],
  "reinhardt.edu": ["Reinhardt University"],
  "rhodes.edu": ["Rhodes College"],
  "ric.edu": ["Rhode Island College"],
  "rice.edu": ["Rice University"],
  "richmond.edu": ["University of Richmond"],
  "rider.edu": ["Rider University"],
  "rio.edu": ["University of Rio Grande"],
  "ripon.edu": ["Ripon College"],
  "rit.edu": ["Rochester Institute of Technology"],
  "rmc.edu": ["Randolph–Macon College"],
  "rmu.edu": ["Robert Morris University"],
  "roanoke.edu": ["Roanoke College"],
  "rochester.edu": ["University of Rochester"],
  "rockford.edu": ["Rockford University"],
  "rockhurst.edu": ["Rockhurst University"],
  "rollins.edu": ["Rollins College"],
  "roosevelt.edu": ["Roosevelt University"],
  "rose-hulman.edu": ["Rose–Hulman Institute of Technology"],
  "rowan.edu": ["Rowan University"],
  "rpi.edu": ["Rensselaer Polytechnic Institute"],
  "rsu.edu": ["Rogers State University"],
  "rustcollege.edu": ["Rust College"],
  "rutgers.edu": ["Rutgers University","Rutgers University–Camden","Rutgers University–New Brunswick","Rutgers University–Newark","Rutgers, the State University of New Jersey","Rutgers–Camden"],
  "rwu.edu": ["Roger Williams University"],
  "sacredheart.edu": ["Sacred Heart University"],
  "saintleo.edu": ["Saint Leo University"],
  "saintpeters.edu": ["Saint Peter's College","Saint Peter's University"],
  "salemstate.edu": ["Salem State University"],
  "salisbury.edu": ["Salisbury University"],
  "samford.edu": ["Howard College","Samford University"],
  "sandiego.edu": ["University of San Diego"],
  "saumag.edu": ["Southern Arkansas University"],
  "savannahstate.edu": ["Savannah State University"],
  "sbc.edu": ["Sweet Briar College"],
  "sc.edu": ["University of South Carolina"],
  "schreiner.edu": ["Schreiner University"],
  "scrippscol.edu": ["Scripps College"],
  "scsu.edu": ["South Carolina State University"],
  "scu.edu": ["Santa Clara University"],
  "sdsmt.edu": ["South Dakota School of Mines and Technology"],
  "sdstate.edu": ["South Dakota State University"],
  "sdsu.edu": ["San Diego State University"],
  "se.edu": ["Southeastern Oklahoma State University"],
  "seattleu.edu": ["Seattle University"],
  "selu.edu": ["Southeastern Louisiana University"],
  "semo.edu": ["Southeast Missouri State University"],
  "setonhill.edu": ["Seton Hill University"],
  "seu.edu": ["Southeastern University"],
  "sewanee.edu": ["Sewanee: The University of the South"],
  "sfasu.edu": ["Stephen F. Austin State University","Stephen F. Austin University"],
  "sfc.edu": ["St. Francis College"],
  "sfsu.edu": ["San Francisco State University"],
  "shawnee.edu": ["Shawnee State University"],
  "shawu.edu": ["Shaw University"],
  "shc.edu": ["Spring Hill College"],
  "shepherd.edu": ["Shepherd College","Shepherd University"],
  "ship.edu": ["Shippensburg University","Shippensburg University of Pennsylvania"],
  "shorter.edu": ["Shorter University"],
  "shsu.edu": ["Sam Houston State University"],
  "shu.edu": ["Seton Hall University"],
  "siena.edu": ["Siena College"],
  "simpson.edu": ["Simpson College"],
  "siu.edu": ["Southern Illinois University","Southern Illinois University Carbondale","Southern Illinois University at Carbondale"],
  "siue.edu": ["Southern Illinois University Edwardsville","Southern Illinois University in Edwardsville"],
  "sjf.edu": ["St. John Fisher University"],
  "sjfc.edu": ["St. John Fisher University"],
  "sjsu.edu": ["San Jose State University"],
  "sju.edu": ["Saint Joseph's University","St. Joseph's University"],
  "skidmore.edu": ["Skidmore College"],
  "slu.edu": ["Saint Louis University","St. Louis University"],
  "smcm.edu": ["St. Mary's College of Maryland"],
  "smcvt.edu": ["Saint Michael's College"],
  "smith.edu": ["Smith College"],
  "smu.edu": ["Southern Methodist University"],
  "snc.edu": ["St. Norbert College"],
  "snhu.edu": ["Southern New Hampshire University"],
  "sonoma.edu": ["Sonoma State","Sonoma State University"],
  "southalabama.edu": ["University of South Alabama"],
  "southernct.edu": ["Southern Connecticut State University"],
  "southwestern.edu": ["Southwestern University"],
  "spelman.edu": ["Spelman College"],
  "spsu.edu": ["Southern Polytechnic State University"],
  "sru.edu": ["Slippery Rock University","Slippery Rock University of Pennsylvania"],
  "st-aug.edu": ["Saint Augustine's University","St. Augustine's College","St. Augustine's University"],
  "stanford.edu": ["Stanford University"],
  "stcloudstate.edu": ["St. Cloud State University"],
  "stedwards.edu": ["St. Edward's University"],
  "stephens.edu": ["Stephens College"],
  "stetson.edu": ["Stetson University"],
  "stevens.edu": ["Stevens Institute of Technology"],
  "stevenson.edu": ["Stevenson University"],
  "stfrancis.edu": ["University of St. Francis"],
  "stillman.edu": ["Stillman College"],
  "stjohns.edu": ["St. John's University"],
  "stkate.edu": ["St. Catherine University"],
  "stlawu.edu": ["St. Lawrence University"],
  "stlcop.edu": ["University of Health Sciences and Pharmacy in St. Louis"],
  "stmartin.edu": ["Saint Martin's University"],
  "stmarytx.edu": ["St. Mary's University, Texas"],
  "stockton.edu": ["Stockton University"],
  "stolaf.edu": ["St. Olaf College"],
  "stonybrook.edu": ["State University of New York at Stony Brook","Stony Brook University"],
  "strayer.edu": ["Strayer University"],
  "su.edu": ["Shenandoah University"],
  "subr.edu": ["Southern University","Southern University and A&M College"],
  "suffolk.edu": ["Suffolk University"],
  "suno.edu": ["Southern University at New Orleans","Southern University–New Orleans"],
  "sunysb.edu": ["State University of New York at Stony Brook","Stony Brook University"],
  "sus.edu": ["Southern University","Southern University and A&M College"],
  "susqu.edu": ["Susquehanna University"],
  "suu.edu": ["Southern Utah University"],
  "svsu.edu": ["Saginaw Valley State University"],
  "swarthmore.edu": ["Swarthmore College"],
  "swosu.edu": ["Southwestern Oklahoma State University"],
  "syr.edu": ["Syracuse University"],
  "talladega.edu": ["Talladega College"],
  "tamiu.edu": ["Texas A&M International University"],
  "tamu-commerce.edu": ["East Texas A&M University","Texas A&M University–Commerce"],
  "tamu.edu": ["Texas A&M University","Texas A&M University–College Station"],
  "tamuc.edu": ["East Texas A&M University","Texas A&M University–Commerce"],
  "tamucc.edu": ["Texas A&M University–Corpus Christi"],
  "tamuk.edu": ["Texas A&M University–Kingsville"],
  "tamusa.edu": ["Texas A&M University–San Antonio"],
  "tamut.edu": ["Texas A&M University–Texarkana"],
  "tarleton.edu": ["Tarleton State University"],
  "tcnj.edu": ["The College of New Jersey"],
  "tcu.edu": ["Texas Christian University"],
  "temple.edu": ["Temple University"],
  "texascollege.edu": ["Texas College"],
  "thiel.edu": ["Thiel College"],
  "thomasmore.edu": ["Thomas More University"],
  "tju.edu": ["Thomas Jefferson University"],
  "tlu.edu": ["Texas Lutheran University"],
  "tnstate.edu": ["Tennessee State University"],
  "tntech.edu": ["Tennessee Tech","Tennessee Tech University","Tennessee Technological University"],
  "tougaloo.edu": ["Tougaloo College"],
  "towson.edu": ["Towson University"],
  "transy.edu": ["Transylvania University"],
  "trincoll.edu": ["Trinity College","Trinity College, Hartford"],
  "trine.edu": ["Trine University"],
  "trinity.edu": ["Trinity University"],
  "trinitydc.edu": ["Trinity Washington University"],
  "troy.edu": ["Troy University"],
  "truman.edu": ["Truman State University"],
  "tsu.edu": ["Texas Southern University"],
  "ttu.edu": ["Texas Tech University"],
  "tufts.edu": ["Tufts University"],
  "tulane.edu": ["Tulane University"],
  "tuskegee.edu": ["Tuskegee University"],
  "twu.edu": ["Texas Woman's University","Texas Women's University"],
  "txstate.edu": ["Texas State University","Texas State University–San Marcos"],
  "txwes.edu": ["Texas Wesleyan University"],
  "txwesleyan.edu": ["Texas Wesleyan University"],
  "ua.edu": ["The University of Alabama","University of Alabama"],
  "uaa.alaska.edu": ["University of Alaska Anchorage"],
  "uab.edu": ["University of Alabama at Birmingham","University of Alabama-Birmingham"],
  "uaf.edu": ["University of Alaska Fairbanks"],
  "uafs.edu": ["University of Arkansas–Fort Smith"],
  "uah.edu": ["University of Alabama in Huntsville"],
  "uakron.edu": ["University of Akron"],
  "ualr.edu": ["University of Arkansas at Little Rock","University of Arkansas–Little Rock"],
  "uamont.edu": ["University of Arkansas at Monticello"],
  "uapb.edu": ["University of Arkansas at Pine Bluff","University of Arkansas-Pine Bluff"],
  "uark.edu": ["University of Arkansas","University of Arkansas at Fayetteville","University of Arkansas-Fayetteville"],
  "uarts.edu": ["University of the Arts"],
  "uc.edu": ["University of Cincinnati"],
  "uca.edu": ["University of Central Arkansas"],
  "uccs.edu": ["University of Colorado Colorado Springs","University of Colorado at Colorado Springs"],
  "ucdavis.edu": ["University of California, Davis"],
  "ucdenver.edu": ["University of Colorado Denver","University of Colorado at Denver"],
  "ucf.edu": ["University of Central Florida"],
  "uchaswv.edu": ["University of Charleston"],
  "uchicago.edu": ["The University of Chicago","University of Chicago"],
  "uci.edu": ["University of California, Irvine"],
  "ucla.edu": ["UCLA","University of California, Los Angeles"],
  "ucmerced.edu": ["University of California, Merced"],
  "ucmo.edu": ["Central Missouri State University","University of Central Missouri"],
  "uco.edu": ["University of Central Oklahoma"],
  "uconn.edu": ["University of Connecticut"],
  "ucr.edu": ["University of California, Riverside"],
  "ucsb.edu": ["University of California, Santa Barbara"],
  "ucsc.edu": ["University of California, Santa Cruz"],
  "ucsd.edu": ["University of California, San Diego"],
  "ucwv.edu": ["University of Charleston"],
  "udallas.edu": ["University of Dallas"],
  "udayton.edu": ["University of Dayton"],
  "udc.edu": ["University of the District of Columbia"],
  "udel.edu": ["University of Delaware"],
  "udmercy.edu": ["University of Detroit Mercy"],
  "ufl.edu": ["University of Florida"],
  "uga.edu": ["University of Georgia"],
  "uh.edu": ["University of Houston"],
  "uhd.edu": ["University of Houston–Downtown"],
  "uhsp.edu": ["University of Health Sciences and Pharmacy in St. Louis"],
  "uic.edu": ["University of Illinois Chicago","University of Illinois at Chicago"],
  "uidaho.edu": ["University of Idaho"],
  "uindy.edu": ["University of Indianapolis"],
  "uiowa.edu": ["University of Iowa"],
  "uis.edu": ["University of Illinois Springfield","University of Illinois at Springfield"],
  "uiuc.edu": ["University of Illinois","University of Illinois Urbana-Champaign","University of Illinois at Urbana–Champaign"],
  "uiw.edu": ["University of the Incarnate Word"],
  "uiwtx.edu": ["University of the Incarnate Word"],
  "uky.edu": ["University of Kentucky"],
  "ulm.edu": ["University of Louisiana at Monroe"],
  "umaine.edu": ["University of Maine"],
  "umass.edu": ["University of Massachusetts Amherst"],
  "umassd.edu": ["University of Massachusetts Dartmouth"],
  "umb.edu": ["University of Massachusetts Boston"],
  "umbc.edu": ["University of Maryland, Baltimore County"],
  "umd.edu": ["University of Maryland","University of Maryland at College Park","University of Maryland, College Park"],
  "umdearborn.edu": ["University of Michigan–Dearborn"],
  "umes.edu": ["University of Maryland Eastern Shore"],
  "umflint.edu": ["University of Michigan–Flint"],
  "umich.edu": ["University of Michigan","University of Michigan–Dearborn","University of Michigan–Flint"],
  "umkc.edu": ["University of Missouri–Kansas City"],
  "uml.edu": ["University of Massachusetts Lowell"],
  "umm.maine.edu": ["University of Maine at Machias"],
  "umn.edu": ["University of Minnesota","University of Minnesota Twin Cities"],
  "umontana.edu": ["University of Montana"],
  "umsl.edu": ["University of Missouri–St. Louis"],
  "umsystem.edu": ["Missouri University of Science and Technology","University of Missouri","University of Missouri–Kansas City","University of Missouri–St. Louis"],
  "umt.edu": ["University of Montana"],
  "umw.edu": ["University of Mary Washington"],
  "una.edu": ["University of North Alabama"],
  "unc.edu": ["University of North Carolina","University of North Carolina at Chapel Hill"],
  "unca.edu": ["University of North Carolina at Asheville"],
  "uncc.edu": ["University of North Carolina Charlotte","University of North Carolina at Charlotte"],
  "uncfsu.edu": ["Fayetteville State University"],
  "uncg.edu": ["UNC-Greensboro","University of North Carolina Greensboro","University of North Carolina at Greensboro"],
  "unco.edu": ["University of Northern Colorado"],
  "uncp.edu": ["UNC Pembroke","University of North Carolina at Pembroke"],
  "uncw.edu": ["University of North Carolina Wilmington","University of North Carolina at Wilmington"],
  "und.edu": ["University of North Dakota"],
  "unf.edu": ["University of North Florida"],
  "ung.edu": ["North Georgia College","North Georgia College and State University","University of North Georgia"],
  "unh.edu": ["University of New Hampshire"],
  "uni.edu": ["University of Northern Iowa"],
  "union.edu": ["Union College"],
  "unk.edu": ["University of Nebraska at Kearney"],
  "unl.edu": ["University of Nebraska–Lincoln"],
  "unlv.edu": ["University of Nevada, Las Vegas"],
  "unlv.nevada.edu": ["University of Nevada, Las Vegas"],
  "unm.edu": ["University of New Mexico"],
  "uno.edu": ["University of New Orleans"],
  "unomaha.edu": ["University of Nebraska Omaha"],
  "unr.edu": ["University of Nevada, Reno"],
  "unt.edu": ["University of North Texas"],
  "untdallas.edu": ["University of North Texas at Dallas"],
  "uop.edu": ["University of the Pacific"],
  "uoregon.edu": ["University of Oregon"],
  "up.edu": ["University of Portland"],
  "upenn.edu": ["University of Pennsylvania"],
  "upr.edu": ["University of Puerto Rico at Mayagüez","University of Puerto Rico, Mayagüez Campus"],
  "uprm.edu": ["University of Puerto Rico at Mayagüez","University of Puerto Rico, Mayagüez Campus"],
  "ups.edu": ["College of Puget Sound","University of Puget Sound"],
  "uri.edu": ["University of Rhode Island"],
  "urich.edu": ["University of Richmond"],
  "ursinus.edu": ["Ursinus College"],
  "ursuline.edu": ["Ursuline College"],
  "usafa.edu": ["United States Air Force Academy"],
  "usao.edu": ["University of Science and Arts of Oklahoma"],
  "usc.edu": ["University of Southern California"],
  "usca.edu": ["University of South Carolina Aiken"],
  "uscb.edu": ["University of South Carolina Beaufort"],
  "uscupstate.edu": ["University of South Carolina Upstate"],
  "usd.edu": ["University of South Dakota"],
  "usf.edu": ["University of South Florida","University of South Florida St. Petersburg"],
  "usfca.edu": ["University of San Francisco"],
  "usfsp.edu": ["University of South Florida St. Petersburg"],
  "usi.edu": ["University of Southern Indiana"],
  "usm.edu": ["University of Southern Mississippi"],
  "usm.maine.edu": ["University of Southern Maine"],
  "usma.edu": ["United States Military Academy"],
  "usna.edu": ["United States Naval Academy"],
  "usouthal.edu": ["University of South Alabama"],
  "usu.edu": ["Utah State University"],
  "ut.edu": ["University of Tampa"],
  "uta.edu": ["University of Texas at Arlington"],
  "utah.edu": ["University of Utah"],
  "utahtech.edu": ["Utah Tech University"],
  "utampa.edu": ["University of Tampa"],
  "utc.edu": ["University of Tennessee at Chattanooga","University of Tennessee, Chattanooga"],
  "utd.edu": ["University of Texas at Dallas"],
  "utdallas.edu": ["University of Texas at Dallas"],
  "utep.edu": ["University of Texas at El Paso"],
  "utexas.edu": ["University of Texas at Austin"],
  "utica.edu": ["Utica College","Utica College of Syracuse University","Utica University"],
  "utk.edu": ["University of Tennessee","University of Tennessee at Knoxville","University of Tennessee, Knoxville"],
  "utm.edu": ["University of Tennessee at Martin"],
  "utoledo.edu": ["University of Toledo"],
  "utpb.edu": ["University of Texas Permian Basin"],
  "utrgv.edu": ["University of Texas Rio Grande Valley","University of Texas–Pan American"],
  "utsa.edu": ["University of Texas San Antonio","University of Texas at San Antonio"],
  "uttyl.edu": ["University of Texas at Tyler"],
  "uttyler.edu": ["University of Texas at Tyler"],
  "utulsa.edu": ["University of Tulsa"],
  "uu.edu": ["Union University"],
  "uvawise.edu": ["University of Virginia's College at Wise"],
  "uvi.edu": ["University of the Virgin Islands"],
  "uvm.edu": ["University of Vermont"],
  "uvu.edu": ["Utah Valley University"],
  "uw.edu": ["University of Washington","University of Washington Bothell"],
  "uwa.edu": ["University of West Alabama"],
  "uwec.edu": ["University of Wisconsin–Eau Claire"],
  "uwf.edu": ["University of West Florida"],
  "uwgb.edu": ["University of Wisconsin–Green Bay"],
  "uwlax.edu": ["University of Wisconsin–La Crosse"],
  "uwm.edu": ["University of Wisconsin–Milwaukee"],
  "uwosh.edu": ["University of Wisconsin at Oshkosh","University of Wisconsin–Oshkosh"],
  "uwp.edu": ["University of Wisconsin–Parkside"],
  "uwplatt.edu": ["University of Wisconsin–Platteville"],
  "uwrf.edu": ["University of Wisconsin–River Falls"],
  "uwsp.edu": ["University of Wisconsin–Stevens Point"],
  "uwstout.edu": ["University of Wisconsin–Stout"],
  "uww.edu": ["University of Wisconsin at Whitewater","University of Wisconsin–Whitewater"],
  "uwyo.edu": ["University of Wyoming"],
  "valdosta.edu": ["Valdosta State University"],
  "valpo.edu": ["Valparaiso University"],
  "vanderbilt.edu": ["Vanderbilt University"],
  "vassar.edu": ["Vassar College"],
  "vaughn.edu": ["Vaughn College of Aeronautics and Technology"],
  "vcu.edu": ["Virginia Commonwealth University"],
  "villanova.edu": ["Villanova University"],
  "vinu.edu": ["Vincennes University"],
  "virginia.edu": ["University of Virginia"],
  "vmi.edu": ["Virginia Military Institute"],
  "voorhees.edu": ["Voorhees College","Voorhees University"],
  "vsu.edu": ["Virginia State University"],
  "vt.edu": ["Virginia Polytechnic Institute and State University","Virginia Tech"],
  "vul.edu": ["Virginia University of Lynchburg"],
  "vuu.edu": ["Virginia Union University"],
  "vwc.edu": ["Virginia Wesleyan College"],
  "vwu.edu": ["Virginia Wesleyan College","Virginia Wesleyan University"],
  "wabash.edu": ["Wabash College"],
  "wagner.edu": ["Wagner College"],
  "warnerpacific.edu": ["Warner Pacific University"],
  "washburn.edu": ["Washburn University"],
  "washcoll.edu": ["Washington College"],
  "washington.edu": ["University of Washington","University of Washington Bothell"],
  "washjeff.edu": ["Washington & Jefferson College"],
  "wayne.edu": ["Wayne State University"],
  "wcsu.edu": ["Western Connecticut State University"],
  "wcu.edu": ["Western Carolina University"],
  "wcupa.edu": ["West Chester University","West Chester University of Pennsylvania"],
  "weber.edu": ["Weber State University"],
  "webster.edu": ["Webster University"],
  "wellesley.edu": ["Wellesley College"],
  "wesley.edu": ["Wesley College"],
  "wesleyan.edu": ["Wesleyan University"],
  "western.edu": ["Western Colorado University"],
  "westfield.ma.edu": ["Westfield State University"],
  "westga.edu": ["University of West Georgia"],
  "westliberty.edu": ["West Liberty University"],
  "westminster.edu": ["Westminster College, Pennsylvania"],
  "westpoint.edu": ["United States Military Academy"],
  "wfu.edu": ["Wake Forest University"],
  "whitman.edu": ["Whitman College"],
  "wichita.edu": ["Wichita State University"],
  "widener.edu": ["Widener University"],
  "wilberforce.edu": ["Wilberforce University"],
  "wileyc.edu": ["Wiley College","Wiley University"],
  "willamette.edu": ["Willamette University"],
  "williams.edu": ["Williams College"],
  "wilmington.edu": ["Wilmington College"],
  "wilson.edu": ["Wilson College"],
  "wingate.edu": ["Wingate University"],
  "winona.edu": ["Winona State University"],
  "winthrop.edu": ["Winthrop University"],
  "wisc.edu": ["University of Wisconsin","University of Wisconsin–Madison"],
  "wittenberg.edu": ["Wittenberg University"],
  "wiu.edu": ["Western Illinois University"],
  "wku.edu": ["Western Kentucky University"],
  "wlu.edu": ["Washington and Lee University"],
  "wm.edu": ["College of William & Mary"],
  "wmich.edu": ["Western Michigan University"],
  "wmwoods.edu": ["William Woods University"],
  "wne.edu": ["Western New England College","Western New England University"],
  "wofford.edu": ["Wofford College"],
  "wooster.edu": ["College of Wooster"],
  "wou.edu": ["Western Oregon University"],
  "wpi.edu": ["Worcester Polytechnic Institute"],
  "wpunj.edu": ["William Paterson University","William Paterson University of New Jersey"],
  "wright.edu": ["Wright State University"],
  "wsc.edu": ["Wayne State College"],
  "wssu.edu": ["Winston-Salem State University"],
  "wsu.edu": ["Washington State University"],
  "wtamu.edu": ["West Texas A&M University","West Texas State University"],
  "wustl.edu": ["Washington University in St. Louis"],
  "wvstate.edu": ["West Virginia State University"],
  "wvstateu.edu": ["West Virginia State University"],
  "wvu.edu": ["West Virginia University","West Virginia University Institute of Technology"],
  "wvwc.edu": ["West Virginia Wesleyan College"],
  "wwu.edu": ["Western Washington University"],
  "xavier.edu": ["Xavier University"],
  "xu.edu": ["Xavier University"],
  "xula.edu": ["Xavier University of Louisiana"],
  "yale.edu": ["Yale University"],
  "ycp.edu": ["York College of Pennsylvania"],
  "yhc.edu": ["Young Harris College"],
  "york.cuny.edu": ["York College, City University of New York"],
  "yorkmail.cuny.edu": ["York College, City University of New York"],
  "ysu.edu": ["Youngstown State University"]
}$list$::jsonb);
