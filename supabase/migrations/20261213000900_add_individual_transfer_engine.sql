-- Individual transfer engine and squad finalisation.
alter table public.squad_players
  add column if not exists purchase_price_tenths integer not null default 0;

create or replace function public.set_squad_player_purchase_price()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.purchase_price_tenths = 0 then
    select p.price_tenths into new.purchase_price_tenths
    from public.players p
    where p.id = new.player_id;
  end if;
  return new;
end;
$$;

drop trigger if exists squad_player_purchase_price on public.squad_players;
create trigger squad_player_purchase_price
before insert on public.squad_players
for each row execute function public.set_squad_player_purchase_price();

update public.squad_players sp
set purchase_price_tenths = p.price_tenths
from public.players p
where p.id = sp.player_id and sp.purchase_price_tenths = 0;

create table if not exists public.individual_transfer_state (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.fantasy_teams(id) on delete cascade,
  season_id uuid not null references public.seasons(id) on delete cascade,
  free_transfers integer not null default 1 check (free_transfers between 0 and 5),
  bank_tenths integer not null default 0 check (bank_tenths >= 0),
  points_deducted integer not null default 0 check (points_deducted >= 0),
  last_gameweek_number integer not null default 1,
  updated_at timestamptz not null default now(),
  unique (team_id, season_id)
);

create table if not exists public.individual_transfer_history (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.fantasy_teams(id) on delete cascade,
  season_id uuid not null references public.seasons(id) on delete cascade,
  gameweek_number integer not null,
  outgoing_player_id uuid not null references public.players(id),
  incoming_player_id uuid not null references public.players(id),
  outgoing_squad_player_id uuid not null,
  incoming_squad_player_id uuid not null,
  sale_price_tenths integer not null,
  purchase_price_tenths integer not null,
  free_transfer_used boolean not null,
  points_cost integer not null default 0,
  created_at timestamptz not null default now()
);

alter table public.individual_transfer_state enable row level security;
alter table public.individual_transfer_history enable row level security;

drop policy if exists "Owners can read individual transfer state" on public.individual_transfer_state;
create policy "Owners can read individual transfer state"
on public.individual_transfer_state for select to authenticated
using (exists (
  select 1 from public.fantasy_teams ft
  where ft.id = individual_transfer_state.team_id and ft.owner_id = (select auth.uid())
));

drop policy if exists "Owners can read individual transfer history" on public.individual_transfer_history;
create policy "Owners can read individual transfer history"
on public.individual_transfer_history for select to authenticated
using (exists (
  select 1 from public.fantasy_teams ft
  where ft.id = individual_transfer_history.team_id and ft.owner_id = (select auth.uid())
));

grant select on public.individual_transfer_state, public.individual_transfer_history to authenticated;

create or replace function public.get_individual_transfer_status()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_team_id uuid;
  v_season_id uuid;
  v_squad_id uuid;
  v_squad_status text;
  v_gw_number integer;
  v_deadline timestamptz;
  v_free_transfers integer := 1;
  v_bank integer := 0;
  v_points integer := 0;
  v_last_gw integer;
  v_squad_cost integer := 0;
begin
  if v_user_id is null then raise exception 'You must be signed in.'; end if;

  select ft.id into v_team_id from public.fantasy_teams ft where ft.owner_id = v_user_id;
  select se.id into v_season_id from public.seasons se where se.name = '2026/27';
  if v_team_id is null or v_season_id is null then
    raise exception 'Your FGPL team or season could not be found.';
  end if;

  select s.id, s.status into v_squad_id, v_squad_status
  from public.squads s where s.team_id = v_team_id and s.season_id = v_season_id;

  select gw.number, gw.deadline_at into v_gw_number, v_deadline
  from public.gameweeks gw
  where gw.season_id = v_season_id
    and gw.status in ('upcoming', 'active')
    and gw.deadline_at > now()
  order by gw.number limit 1;

  if v_squad_id is not null then
    select coalesce(sum(sp.purchase_price_tenths), 0) into v_squad_cost
    from public.squad_players sp where sp.squad_id = v_squad_id;
  end if;

  if v_gw_number is null then
    return jsonb_build_object('available', false, 'squadStatus', v_squad_status);
  end if;

  insert into public.individual_transfer_state (team_id, season_id, free_transfers, bank_tenths, points_deducted, last_gameweek_number)
  values (v_team_id, v_season_id, 1, greatest(0, 1000 - v_squad_cost), 0, v_gw_number)
  on conflict (team_id, season_id) do nothing;

  select st.free_transfers, st.bank_tenths, st.points_deducted, st.last_gameweek_number
    into v_free_transfers, v_bank, v_points, v_last_gw
  from public.individual_transfer_state st
  where st.team_id = v_team_id and st.season_id = v_season_id;

  if not found then
    v_free_transfers := 1;
    v_bank := greatest(0, 1000 - v_squad_cost);
    v_points := 0;
    v_last_gw := v_gw_number;
  else
    v_free_transfers := least(5, v_free_transfers + greatest(0, v_gw_number - v_last_gw));
  end if;

  return jsonb_build_object(
    'available', true,
    'gameweekNumber', v_gw_number,
    'deadlineAt', v_deadline,
    'freeTransfers', v_free_transfers,
    'bankTenths', v_bank,
    'pointsDeducted', v_points,
    'squadStatus', v_squad_status,
    'canTransfer', v_squad_status = 'submitted'
  );
end;
$$;

create or replace function public.make_individual_transfer(
  p_outgoing_player_id uuid,
  p_incoming_player_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_team_id uuid;
  v_season_id uuid;
  v_squad_id uuid;
  v_squad_status text;
  v_gw_number integer;
  v_deadline timestamptz;
  v_outgoing_sp_id uuid;
  v_group_id uuid;
  v_out_position text;
  v_in_position text;
  v_out_club uuid;
  v_in_club uuid;
  v_out_purchase integer;
  v_out_market integer;
  v_in_price integer;
  v_sale_price integer;
  v_free integer;
  v_bank integer;
  v_points integer;
  v_last_gw integer;
  v_free_used boolean;
  v_points_cost integer := 0;
  v_incoming_sp_id uuid;
  v_unlimited boolean := false;
begin
  if v_user_id is null then raise exception 'You must be signed in.'; end if;

  select ft.id into v_team_id from public.fantasy_teams ft where ft.owner_id = v_user_id;
  select se.id into v_season_id from public.seasons se where se.name = '2026/27';
  if v_team_id is null or v_season_id is null then raise exception 'Your FGPL team or season could not be found.'; end if;

  select gw.number, gw.deadline_at into v_gw_number, v_deadline
  from public.gameweeks gw
  where gw.season_id = v_season_id
    and gw.status in ('upcoming', 'active')
    and gw.deadline_at > now()
  order by gw.number limit 1;
  if v_gw_number is null then raise exception 'There is no open Gameweek transfer window.'; end if;

  select s.id, s.status into v_squad_id, v_squad_status
  from public.squads s
  where s.team_id = v_team_id and s.season_id = v_season_id
  for update;
  if v_squad_id is null or v_squad_status <> 'submitted' then
    raise exception 'Finalize your squad and accept its groups before making transfers.';
  end if;

  select sp.id, sp.purchase_price_tenths, p.price_tenths, p.position_code, p.club_id
    into v_outgoing_sp_id, v_out_purchase, v_out_market, v_out_position, v_out_club
  from public.squad_players sp
  join public.players p on p.id = sp.player_id
  where sp.squad_id = v_squad_id and sp.player_id = p_outgoing_player_id
  for update of sp;
  if v_outgoing_sp_id is null then raise exception 'The outgoing player is not in your squad.'; end if;

  select p.price_tenths, p.position_code, p.club_id
    into v_in_price, v_in_position, v_in_club
  from public.players p
  where p.id = p_incoming_player_id and p.is_active and coalesce(p.status, 'a') <> 'u';
  if v_in_price is null then raise exception 'The incoming player is unavailable.'; end if;
  if exists (select 1 from public.squad_players sp where sp.squad_id = v_squad_id and sp.player_id = p_incoming_player_id) then
    raise exception 'The incoming player is already in your squad.';
  end if;
  if v_out_position is distinct from v_in_position then raise exception 'Choose a replacement in the same position.'; end if;

  if (select count(*) from public.squad_players sp join public.players p on p.id = sp.player_id
      where sp.squad_id = v_squad_id and p.club_id = v_in_club
        and p.id <> p_outgoing_player_id) >= 3 then
    raise exception 'A squad cannot contain more than three players from one club.';
  end if;

  select gm.player_group_id into v_group_id
  from public.group_members gm where gm.squad_player_id = v_outgoing_sp_id;
  if v_group_id is null then raise exception 'The outgoing player is not assigned to a group.'; end if;

  v_sale_price := case when v_out_market > v_out_purchase
    then v_out_purchase + floor((v_out_market - v_out_purchase)::numeric / 2)::integer
    else v_out_market end;

  insert into public.individual_transfer_state (team_id, season_id, free_transfers, bank_tenths, points_deducted, last_gameweek_number)
  select v_team_id, v_season_id, 1,
    greatest(0, 1000 - coalesce(sum(sp.purchase_price_tenths), 0)), 0, v_gw_number
  from public.squad_players sp where sp.squad_id = v_squad_id
  on conflict (team_id, season_id) do nothing;

  select st.free_transfers, st.bank_tenths, st.points_deducted, st.last_gameweek_number
    into v_free, v_bank, v_points, v_last_gw
  from public.individual_transfer_state st
  where st.team_id = v_team_id and st.season_id = v_season_id
  for update;

  if v_last_gw < v_gw_number then
    v_free := least(5, v_free + (v_gw_number - v_last_gw));
    v_last_gw := v_gw_number;
  end if;

  if v_gw_number = 1 and now() < v_deadline then
    v_unlimited := true;
    v_free_used := false;
    v_free := 0;
  elsif v_free > 0 then
    v_free_used := true;
    v_free := v_free - 1;
  else
    v_free_used := false;
    v_points_cost := 4;
    v_points := v_points + 4;
  end if;

  if v_in_price > v_bank + v_sale_price then
    raise exception 'Insufficient budget. Available for this replacement: £%.1fm.',
      round((v_bank + v_sale_price)::numeric / 10, 1);
  end if;

  delete from public.group_members where squad_player_id = v_outgoing_sp_id;
  delete from public.squad_players where id = v_outgoing_sp_id;

  insert into public.squad_players (squad_id, player_id, purchase_price_tenths)
  values (v_squad_id, p_incoming_player_id, v_in_price)
  returning id into v_incoming_sp_id;

  insert into public.group_members (squad_id, player_group_id, squad_player_id)
  values (v_squad_id, v_group_id, v_incoming_sp_id);

  v_bank := v_bank + v_sale_price - v_in_price;

  update public.individual_transfer_state
  set free_transfers = v_free,
      bank_tenths = v_bank,
      points_deducted = v_points,
      last_gameweek_number = v_last_gw,
      updated_at = now()
  where team_id = v_team_id and season_id = v_season_id;

  insert into public.individual_transfer_history (
    team_id, season_id, gameweek_number, outgoing_player_id, incoming_player_id,
    outgoing_squad_player_id, incoming_squad_player_id, sale_price_tenths,
    purchase_price_tenths, free_transfer_used, points_cost
  ) values (
    v_team_id, v_season_id, v_gw_number, p_outgoing_player_id, p_incoming_player_id,
    v_outgoing_sp_id, v_incoming_sp_id, v_sale_price, v_in_price, v_free_used, v_points_cost
  );

  return jsonb_build_object(
    'success', true,
    'gameweekNumber', v_gw_number,
    'freeTransfers', case when v_unlimited then null else v_free end,
    'unlimited', v_unlimited,
    'pointsCost', v_points_cost,
    'bankTenths', v_bank,
    'pointsDeducted', v_points
  );
end;
$$;

revoke execute on function public.get_individual_transfer_status() from public, anon;
revoke execute on function public.make_individual_transfer(uuid, uuid) from public, anon;
grant execute on function public.get_individual_transfer_status() to authenticated;
grant execute on function public.make_individual_transfer(uuid, uuid) to authenticated;


-- Accepting a complete group allocation finalises the squad for the season.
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
  v_group_id uuid;
begin
  if v_user_id is null then raise exception 'You must be signed in to allocate groups.'; end if;
  if jsonb_typeof(p_groups) <> 'array' then raise exception 'Group allocation must be an array of groups.'; end if;

  v_group_count := jsonb_array_length(p_groups);
  if v_group_count not between 5 and 7 then raise exception 'A 15-player squad must be arranged into 5, 6 or 7 groups.'; end if;

  select ft.id into v_team_id from public.fantasy_teams ft where ft.owner_id = v_user_id;
  select s.id into v_squad_id
  from public.squads s
  join public.seasons se on se.id = s.season_id
  where s.team_id = v_team_id and se.name = '2026/27' and s.status = 'draft'
  for update;

  if v_squad_id is null then raise exception 'Your squad is already submitted or has not been saved.'; end if;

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
    select 1 from jsonb_array_elements(p_groups) g(value)
    where jsonb_typeof(g.value) <> 'array' or jsonb_array_length(g.value) not in (2, 3)
  ) then raise exception 'Every group must contain either 2 or 3 players.'; end if;

  if exists (
    select 1 from jsonb_array_elements(p_groups) g(value)
    cross join lateral jsonb_array_elements_text(g.value) m(value)
    left join public.squad_players sp on sp.id = m.value::uuid and sp.squad_id = v_squad_id
    where sp.id is null
  ) then raise exception 'A group contains a player who is not in your saved squad.'; end if;

  delete from public.player_groups where squad_id = v_squad_id;
  for v_group in select value from jsonb_array_elements(p_groups)
  loop
    v_group_number := v_group_number + 1;
    insert into public.player_groups (squad_id, group_number)
    values (v_squad_id, v_group_number)
    returning id into v_group_id;
    insert into public.group_members (squad_id, player_group_id, squad_player_id)
    select v_squad_id, v_group_id, m.value::uuid
    from jsonb_array_elements_text(v_group) m(value);
  end loop;

  update public.squads set status = 'submitted', submitted_at = now()
  where id = v_squad_id;
end;
$$;

revoke execute on function public.save_group_allocation(jsonb) from public, anon;
grant execute on function public.save_group_allocation(jsonb) to authenticated;
