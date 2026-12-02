-- Hide a message without exposing hidden rows to ordinary visitors.
create or replace function public.admin_hide_message(p_message_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_admin() then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('message-pins', 0));
  update public.messages set is_visible = false, pin_order = null where id = p_message_id and is_visible = true;
  if not found then
    raise exception 'message not found' using errcode = 'P0002';
  end if;
  perform public.renumber_message_pins(array(select id from public.messages where pin_order is not null order by pin_order));
end;
$$;
revoke all on function public.admin_hide_message(uuid) from public, anon;
grant execute on function public.admin_hide_message(uuid) to authenticated;

create or replace function public.admin_list_hidden_messages()
returns setof public.messages
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if not public.is_admin() then raise exception 'not authorized' using errcode = '42501'; end if;
  return query select * from public.messages where is_visible = false order by created_at desc;
end;
$$;
revoke all on function public.admin_list_hidden_messages() from public, anon;
grant execute on function public.admin_list_hidden_messages() to authenticated;

create or replace function public.admin_restore_message(p_message_id uuid)
returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if not public.is_admin() then raise exception 'not authorized' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('message-pins', 0));
  update public.messages set is_visible = true, pin_order = null where id = p_message_id and is_visible = false;
  if not found then raise exception 'message not found' using errcode = 'P0002'; end if;
  perform public.renumber_message_pins(array(select id from public.messages where pin_order is not null order by pin_order));
end;
$$;
revoke all on function public.admin_restore_message(uuid) from public, anon;
grant execute on function public.admin_restore_message(uuid) to authenticated;
