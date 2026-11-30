-- Run after board_interactions.sql, which defines public.is_admin().
begin;

create or replace function public.valid_about_profile(sections jsonb)
returns boolean
language plpgsql immutable
set search_path = pg_catalog
as $$
declare
  section jsonb;
  block jsonb;
  run jsonb;
  section_number integer := 0;
  body text;
begin
  if jsonb_typeof(sections) is distinct from 'array' then return false; end if;
  if jsonb_array_length(sections) <> 3 or octet_length(sections::text) > 100000 then return false; end if;
  for section in select value from jsonb_array_elements(sections) loop
    section_number := section_number + 1;
    body := '';
    if jsonb_typeof(section) is distinct from 'array' then return false; end if;
    for block in select value from jsonb_array_elements(section) loop
      if jsonb_typeof(block) is distinct from 'object' then return false; end if;
      if block - 'type' - 'runs' <> '{}'::jsonb
        or coalesce(block->>'type', '') not in ('p', 'li')
        or jsonb_typeof(block->'runs') is distinct from 'array'
      then return false; end if;
      for run in select value from jsonb_array_elements(block->'runs') loop
        if jsonb_typeof(run) is distinct from 'object' then return false; end if;
        if run - 'text' - 'bold' - 'italic' <> '{}'::jsonb
          or jsonb_typeof(run->'text') is distinct from 'string'
          or (run ? 'bold' and jsonb_typeof(run->'bold') is distinct from 'boolean')
          or (run ? 'italic' and jsonb_typeof(run->'italic') is distinct from 'boolean')
        then return false; end if;
        body := body || (run->>'text');
        if char_length(body) > 500 then return false; end if;
      end loop;
    end loop;
    if section_number = 1 and body !~ '[^[:space:]]' then return false; end if;
  end loop;
  return true;
end;
$$;

create table if not exists public.about_profile (
  id integer primary key check (id = 1),
  zh jsonb not null check (public.valid_about_profile(zh)),
  en jsonb not null check (public.valid_about_profile(en))
);

alter table public.about_profile enable row level security;
revoke all on public.about_profile from public, anon, authenticated;
grant select on public.about_profile to anon, authenticated, service_role;
grant insert, update on public.about_profile to authenticated;
drop policy if exists about_profile_read on public.about_profile;
create policy about_profile_read on public.about_profile for select to anon, authenticated using (true);
drop policy if exists about_profile_insert on public.about_profile;
create policy about_profile_insert on public.about_profile for insert to authenticated
  with check ((select public.is_admin()));
drop policy if exists about_profile_update on public.about_profile;
create policy about_profile_update on public.about_profile for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

commit;
