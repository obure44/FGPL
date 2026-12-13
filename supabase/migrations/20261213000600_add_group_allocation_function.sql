-- Save a complete FGPL group allocation atomically for the signed-in user's draft squad.
create or replace function public.save_group_allocation(p_groups jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_team_id uuid;
  v_squad_id uuid;
  v_group_count integer;
  v_total_members integer;
  v_unique_members integer;
  v_group jsonb;
  v_group_number integer := 0;
  v_member_id uuid;
  v_group_size integer;
begin
  if v_user_id is null then
    raise exception 'You must be signed in to allocate groups.';
  end if;

  if jsonb_typeof(p_groups) <> 'array' then
    raise exception 'Group allocation must be an array of groups.';
  end if;

  v_group_count := jsonb_array_length(p_groups);
  if v_group_count not between 5 and 7 then
    raise exception 'A 15-player squad must be arranged into 5, 6 or 7 groups.';
  end if;

  select ft.id into v_team_id
  from public.fantasy_teams ft
  where ft.owner_id = v_user_id;

  select s.id into v_squad_id
  from public.squads s
  join public.seasons se on se.id = s.season_id
  where s.team_id = v_team_id and se.name = '2026/27' and s.status = 'draft'
  for update;

  if v_squad_id is null then
    raise exception 'Save your 15-player squad before allocating groups.';
  end if;

  select count(*) into v_total_members
  from jsonb_array_elements(p_groups) g(value)
  cross join lateral jsonb_array_elements_text(g.value) m(value);

  select count(distinct m.value::uuid) into v_unique_members
  from jsonb_array_elements(p_groups) g(value)
  cross join lateral jsonb_array_elements_text(g.value) m(value);

  if v_total_members <> 15 or v_unique_members <> 15 then
    raise exception 'Every one of the 15 squad players must appear exactly once.';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_groups) g(value)
    where jsonb_typeof(g.value) <> 'array'
       or jsonb_array_length(g.value) not in (2, 3)
  ) then
    raise exception 'Every group must contain either 2 or 3 players.';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_groups) g(value)
    cross join lateral jsonb_array_elements_text(g.value) m(value)
    left join public.squad_players sp
      on sp.id = m.value::uuid and sp.squad_id = v_squad_id
    where sp.id is null
  ) then
    raise exception 'A group contains a player who is not in your saved squad.';
  end if;

  delete from public.player_groups where squad_id = v_squad_id;

  for v_group in select value from jsonb_array_elements(p_groups)
  loop
    v_group_number := v_group_number + 1;
    v_group_size := jsonb_array_length(v_group);

    insert into public.player_groups (squad_id, group_number)
    values (v_squad_id, v_group_number)
    returning id into v_member_id;

    insert into public.group_members (squad_id, player_group_id, squad_player_id)
    select v_squad_id, v_member_id, m.value::uuid
    from jsonb_array_elements_text(v_group) m(value);
  end loop;
end;
$$;

revoke execute on function public.save_group_allocation(jsonb) from public, anon;
grant execute on function public.save_group_allocation(jsonb) to authenticated;
