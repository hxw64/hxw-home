-- Requires the administrator allowlist in board_interactions.sql.
begin;

create table if not exists public.agent_notes (
  id uuid primary key default gen_random_uuid(),
  topic text not null check (topic in ('seal', 'project')),
  title text not null check (char_length(btrim(title)) between 1 and 80),
  body_zh text not null check (char_length(btrim(body_zh)) between 1 and 1600),
  body_en text not null default '' check (char_length(body_en) <= 1600),
  enabled boolean not null default false,
  updated_at timestamptz not null default now()
);

alter table public.agent_notes enable row level security;
revoke all on public.agent_notes from public, anon, authenticated;
grant select, insert, update on public.agent_notes to authenticated;
grant select on public.agent_notes to service_role;

drop policy if exists agent_notes_admin_read on public.agent_notes;
create policy agent_notes_admin_read on public.agent_notes for select
to authenticated using (public.is_admin());

drop policy if exists agent_notes_admin_insert on public.agent_notes;
create policy agent_notes_admin_insert on public.agent_notes for insert
to authenticated with check (public.is_admin());

drop policy if exists agent_notes_admin_update on public.agent_notes;
create policy agent_notes_admin_update on public.agent_notes for update
to authenticated using (public.is_admin()) with check (public.is_admin());

create or replace function public.touch_agent_note_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists agent_notes_touch_updated_at on public.agent_notes;
create trigger agent_notes_touch_updated_at before update on public.agent_notes
for each row execute function public.touch_agent_note_updated_at();

insert into public.agent_notes (id, topic, title, body_zh, body_en)
values
  ('1ee45192-8234-4616-81b2-1522363abf44', 'seal', '为什么喜欢篆刻',
   '我刻过很多枚印章。用刻刀一刀一刀雕琢，直到亲手完成一件作品，这个过程让我很有成就感。',
   'I have carved many seals. Working through the design cut by cut and finishing a piece with my own hands is what makes seal carving rewarding for me.'),
  ('db5c233a-1f7e-4de9-a462-aca4ee718668', 'project', '何欣蔚个人主页',
   '我用 Codex 和 ChatGPT 辅助开发。先构思主页需要的功能，再用自然语言描述需求，审查和整合生成的 HTML、CSS 和 JavaScript。',
   'I used Codex and ChatGPT to support development. I decided what the site needed, described those requirements in natural language, then reviewed and integrated the generated HTML, CSS, and JavaScript.')
on conflict (id) do nothing;

commit;
