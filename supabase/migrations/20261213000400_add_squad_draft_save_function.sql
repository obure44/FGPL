create or replace function public.save_squad_draft(p_player_ids uuid[])
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_team_id uuid;
  v_season_id uuid;
  v_squad_id uuid;
  v_found_count integer;
  v_gk integer;
  v_def integer;
  v_mid integer;
  v_fwd integer;
  v_cost integer;
begin
  if v_user_id is null then
    raise exception 'You must be signed in to save a squad.';
  end if;

  if coalesce(cardinality(p_player_ids), 0) <> 15 then
    raise exception 'A squad must contain exactly 15 players.';
  end if;

  select count(distinct chosen.player_id)
    into v_found_count
  from unnest(p_player_ids) as chosen(player_id);

  if v_found_count <> 15 then
    raise exception 'A player cannot be selected more than once.';
  end if;

  select ft.id into v_team_id
  from public.fantasy_teams ft
  where ft.owner_id = v_user_id;

  if v_team_id is null then
    raise exception 'Your FGPL fantasy team could not be found.';
  end if;

  select s.id into v_season_id
  from public.seasons s
  where s.name = '2026/27';

  if v_season_id is null then
    raise exception 'The 2026/27 season has not been configured.';
  end if;

  select count(*),
         count(*) filter (where p.position_code = 'GK'),
         count(*) filter (where p.position_code = 'DEF'),
         count(*) filter (where p.position_code = 'MID'),
         count(*) filter (where p.position_code = 'FWD'),
         coalesce(sum(p.price_tenths), 0)
    into v_found_count, v_gk, v_def, v_mid, v_fwd, v_cost
  from unnest(p_player_ids) as chosen(player_id)
  join public.players p on p.id = chosen.player_id
  where p.is_active and coalesce(p.status, 'a') <> 'u';

  if v_found_count <> 15 then
    raise exception 'One or more selected players are unavailable. Refresh the player list.';
  end if;

  if (v_gk, v_def, v_mid, v_fwd) is distinct from (2, 5, 5, 3) then
    raise exception 'Your squad must contain 2 goalkeepers, 5 defenders, 5 midfielders and 3 forwards.';
  end if;

  if v_cost > 1000 then
    raise exception 'Your squad exceeds the £100.0m budget.';
  end if;

  if exists (
    select 1
    from unnest(p_player_ids) as chosen(player_id)
    join public.players p on p.id = chosen.player_id
    group by p.club_id
    having count(*) > 3
  ) then
    raise exception 'You cannot select more than three players from one club.';
  end if;

  select s.id into v_squad_id
  from public.squads s
  where s.team_id = v_team_id and s.season_id = v_season_id
  for update;

  if v_squad_id is not null then
    if exists (
      select 1 from public.squads s
      where s.id = v_squad_id and s.status = 'submitted'
    ) then
      raise exception 'Your squad has already been submitted and cannot be edited here.';
    end if;

    delete from public.player_groups where squad_id = v_squad_id;
    delete from public.squad_players where squad_id = v_squad_id;
  else
    insert into public.squads (team_id, season_id, status)
    values (v_team_id, v_season_id, 'draft')
    returning id into v_squad_id;
  end if;

  insert into public.squad_players (squad_id, player_id)
  select v_squad_id, chosen.player_id
  from unnest(p_player_ids) as chosen(player_id);

  return v_squad_id;
end;
$$;

revoke execute on function public.save_squad_draft(uuid[]) from public, anon;
grant execute on function public.save_squad_draft(uuid[]) to authenticated;