-- FGPL core schema: identity, football reference data, squads and groups.
-- Apply through Supabase migrations in a development project first.

create extension if not exists pgcrypto;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique check (length(trim(username)) between 3 and 24),
  display_name text,
  created_at timestamptz not null default now()
);

create table public.fantasy_teams (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references public.profiles(id) on delete cascade,
  name text not null unique check (length(trim(name)) between 3 and 32),
  created_at timestamptz not null default now()
);

create table public.seasons (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  starts_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz not null default now(),
  check (ends_at is null or starts_at is null or ends_at > starts_at)
);

create table public.gameweeks (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons(id) on delete cascade,
  number integer not null check (number > 0),
  deadline_at timestamptz,
  status text not null default 'upcoming'
    check (status in ('upcoming', 'active', 'finished')),
  unique (season_id, number),
  unique (id, season_id)
);

create table public.clubs (
  id uuid primary key default gen_random_uuid(),
  provider_code text unique,
  name text not null unique,
  created_at timestamptz not null default now()
);

create table public.players (
  id uuid primary key default gen_random_uuid(),
  provider_code text unique,
  club_id uuid not null references public.clubs(id),
  full_name text not null,
  position_code text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.squads (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.fantasy_teams(id) on delete cascade,
  season_id uuid not null references public.seasons(id) on delete restrict,
  status text not null default 'draft' check (status in ('draft', 'submitted')),
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  unique (team_id, season_id),
  unique (id, season_id),
  check ((status = 'draft' and submitted_at is null) or
         (status = 'submitted' and submitted_at is not null))
);

create table public.squad_players (
  id uuid primary key default gen_random_uuid(),
  squad_id uuid not null references public.squads(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (squad_id, player_id),
  unique (id, squad_id)
);

create table public.player_groups (
  id uuid primary key default gen_random_uuid(),
  squad_id uuid not null references public.squads(id) on delete cascade,
  group_number integer not null check (group_number > 0),
  created_at timestamptz not null default now(),
  unique (squad_id, group_number),
  unique (id, squad_id)
);

create table public.group_members (
  id uuid primary key default gen_random_uuid(),
  squad_id uuid not null,
  player_group_id uuid not null,
  squad_player_id uuid not null,
  created_at timestamptz not null default now(),
  foreign key (player_group_id, squad_id)
    references public.player_groups(id, squad_id) on delete cascade,
  foreign key (squad_player_id, squad_id)
    references public.squad_players(id, squad_id) on delete cascade,
  unique (squad_player_id)
);

create index gameweeks_season_status_idx on public.gameweeks(season_id, status);
create index players_club_id_idx on public.players(club_id);
create index squads_team_season_idx on public.squads(team_id, season_id);
create index squad_players_squad_idx on public.squad_players(squad_id);
create index player_groups_squad_idx on public.player_groups(squad_id);
create index group_members_group_idx on public.group_members(player_group_id);

-- Validate a squad only when it is submitted. This permits users to edit a
-- draft in multiple steps while ensuring submitted squads satisfy all rules.
create or replace function public.validate_submitted_squad(p_squad_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_status text;
  v_player_count integer;
  v_membership_count integer;
  v_invalid_group_count integer;
  v_over_limit_club_count integer;
begin
  select s.status into v_status
  from public.squads s
  where s.id = p_squad_id;

  if not found or v_status <> 'submitted' then
    return;
  end if;

  select count(*) into v_player_count
  from public.squad_players sp
  where sp.squad_id = p_squad_id;

  if v_player_count <> 15 then
    raise exception 'A submitted squad must contain exactly 15 players (found %).', v_player_count
      using errcode = 'check_violation';
  end if;

  select count(*) into v_membership_count
  from public.group_members gm
  where gm.squad_id = p_squad_id;

  if v_membership_count <> 15 then
    raise exception 'Every squad player must belong to exactly one group.';
  end if;

  select count(*) into v_invalid_group_count
  from (
    select pg.id
    from public.player_groups pg
    left join public.group_members gm on gm.player_group_id = pg.id
    where pg.squad_id = p_squad_id
    group by pg.id
    having count(gm.id) not in (2, 3)
  ) invalid_groups;

  if v_invalid_group_count <> 0 then
    raise exception 'Every group in a submitted squad must contain either 2 or 3 players.';
  end if;

  if not exists (
    select 1 from public.player_groups pg where pg.squad_id = p_squad_id
  ) then
    raise exception 'A submitted squad must contain player groups.';
  end if;

  select count(*) into v_over_limit_club_count
  from (
    select p.club_id
    from public.squad_players sp
    join public.players p on p.id = sp.player_id
    where sp.squad_id = p_squad_id
    group by p.club_id
    having count(*) > 3
  ) over_limit;

  if v_over_limit_club_count > 0 then
    raise exception 'A squad cannot contain more than three players from the same club.'
      using errcode = 'check_violation';
  end if;
end;
$$;

-- Deferred validation runs at transaction end, allowing a valid squad to be
-- assembled through several related INSERT/UPDATE statements atomically.
create or replace function public.check_squad_integrity_trigger()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_old_squad_id uuid;
  v_new_squad_id uuid;
begin
  if tg_table_name = 'squads' then
    if tg_op <> 'INSERT' then v_old_squad_id := old.id; end if;
    if tg_op <> 'DELETE' then v_new_squad_id := new.id; end if;
  else
    if tg_op <> 'INSERT' then v_old_squad_id := old.squad_id; end if;
    if tg_op <> 'DELETE' then v_new_squad_id := new.squad_id; end if;
  end if;

  if v_old_squad_id is not null then
    perform public.validate_submitted_squad(v_old_squad_id);
  end if;
  if v_new_squad_id is not null and v_new_squad_id is distinct from v_old_squad_id then
    perform public.validate_submitted_squad(v_new_squad_id);
  end if;

  return null;
end;
$$;

create constraint trigger squads_integrity_check
after insert or update or delete on public.squads
deferrable initially deferred
for each row execute function public.check_squad_integrity_trigger();

create constraint trigger squad_players_integrity_check
after insert or update or delete on public.squad_players
deferrable initially deferred
for each row execute function public.check_squad_integrity_trigger();

create constraint trigger player_groups_integrity_check
after insert or update or delete on public.player_groups
deferrable initially deferred
for each row execute function public.check_squad_integrity_trigger();

create constraint trigger group_members_integrity_check
after insert or update or delete on public.group_members
deferrable initially deferred
for each row execute function public.check_squad_integrity_trigger();

-- RLS: user-owned fantasy data is private by default.
alter table public.profiles enable row level security;
alter table public.fantasy_teams enable row level security;
alter table public.squads enable row level security;
alter table public.squad_players enable row level security;
alter table public.player_groups enable row level security;
alter table public.group_members enable row level security;

alter table public.seasons enable row level security;
alter table public.gameweeks enable row level security;
alter table public.clubs enable row level security;
alter table public.players enable row level security;

create policy "Authenticated users can read profiles"
on public.profiles for select to authenticated
using (true);

create policy "Users can insert their own profile"
on public.profiles for insert to authenticated
with check (auth.uid() = id);

create policy "Users can update their own profile"
on public.profiles for update to authenticated
using (auth.uid() = id)
with check (auth.uid() = id);

create policy "Owners can manage their fantasy team"
on public.fantasy_teams for all to authenticated
using (auth.uid() = owner_id)
with check (auth.uid() = owner_id);

create policy "Owners can manage their squads"
on public.squads for all to authenticated
using (exists (
  select 1 from public.fantasy_teams ft
  where ft.id = squads.team_id and ft.owner_id = auth.uid()
))
with check (exists (
  select 1 from public.fantasy_teams ft
  where ft.id = squads.team_id and ft.owner_id = auth.uid()
));

create policy "Owners can manage squad players"
on public.squad_players for all to authenticated
using (exists (
  select 1 from public.squads s
  join public.fantasy_teams ft on ft.id = s.team_id
  where s.id = squad_players.squad_id and ft.owner_id = auth.uid()
))
with check (exists (
  select 1 from public.squads s
  join public.fantasy_teams ft on ft.id = s.team_id
  where s.id = squad_players.squad_id and ft.owner_id = auth.uid()
));

create policy "Owners can manage player groups"
on public.player_groups for all to authenticated
using (exists (
  select 1 from public.squads s
  join public.fantasy_teams ft on ft.id = s.team_id
  where s.id = player_groups.squad_id and ft.owner_id = auth.uid()
))
with check (exists (
  select 1 from public.squads s
  join public.fantasy_teams ft on ft.id = s.team_id
  where s.id = player_groups.squad_id and ft.owner_id = auth.uid()
));

create policy "Owners can manage group members"
on public.group_members for all to authenticated
using (exists (
  select 1 from public.squads s
  join public.fantasy_teams ft on ft.id = s.team_id
  where s.id = group_members.squad_id and ft.owner_id = auth.uid()
))
with check (exists (
  select 1 from public.squads s
  join public.fantasy_teams ft on ft.id = s.team_id
  where s.id = group_members.squad_id and ft.owner_id = auth.uid()
));

create policy "Authenticated users can read seasons"
on public.seasons for select to authenticated using (true);
create policy "Authenticated users can read gameweeks"
on public.gameweeks for select to authenticated using (true);
create policy "Authenticated users can read clubs"
on public.clubs for select to authenticated using (true);
create policy "Authenticated users can read players"
on public.players for select to authenticated using (true);

-- No client-side write policies are provided for football reference data.


-- Explicit Data API privileges: new Supabase projects do not automatically
-- expose newly created public tables to API roles. RLS remains the row-level
-- authorization layer for all granted table access.
grant usage on schema public to authenticated;

grant select, insert, update, delete on
  public.profiles,
  public.fantasy_teams,
  public.squads,
  public.squad_players,
  public.player_groups,
  public.group_members
to authenticated;

grant select on
  public.seasons,
  public.gameweeks,
  public.clubs,
  public.players
to authenticated;

-- These functions are only implementation details used by deferred triggers.
revoke execute on function public.validate_submitted_squad(uuid) from public, anon, authenticated;
revoke execute on function public.check_squad_integrity_trigger() from public, anon, authenticated;
