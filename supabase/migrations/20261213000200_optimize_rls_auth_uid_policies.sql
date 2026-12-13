-- Optimize auth.uid() evaluation in row-level security policies.
-- This migration is applied after 20261213000100_initial_core_schema.

drop policy if exists "Users can insert their own profile" on public.profiles;
create policy "Users can insert their own profile"
on public.profiles for insert to authenticated
with check ((select auth.uid()) = id);

drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile"
on public.profiles for update to authenticated
using ((select auth.uid()) = id)
with check ((select auth.uid()) = id);

drop policy if exists "Owners can manage their fantasy team" on public.fantasy_teams;
create policy "Owners can manage their fantasy team"
on public.fantasy_teams for all to authenticated
using ((select auth.uid()) = owner_id)
with check ((select auth.uid()) = owner_id);

drop policy if exists "Owners can manage their squads" on public.squads;
create policy "Owners can manage their squads"
on public.squads for all to authenticated
using (exists (
  select 1 from public.fantasy_teams ft
  where ft.id = squads.team_id and ft.owner_id = (select auth.uid())
))
with check (exists (
  select 1 from public.fantasy_teams ft
  where ft.id = squads.team_id and ft.owner_id = (select auth.uid())
));

drop policy if exists "Owners can manage squad players" on public.squad_players;
create policy "Owners can manage squad players"
on public.squad_players for all to authenticated
using (exists (
  select 1 from public.squads s
  join public.fantasy_teams ft on ft.id = s.team_id
  where s.id = squad_players.squad_id and ft.owner_id = (select auth.uid())
))
with check (exists (
  select 1 from public.squads s
  join public.fantasy_teams ft on ft.id = s.team_id
  where s.id = squad_players.squad_id and ft.owner_id = (select auth.uid())
));

drop policy if exists "Owners can manage player groups" on public.player_groups;
create policy "Owners can manage player groups"
on public.player_groups for all to authenticated
using (exists (
  select 1 from public.squads s
  join public.fantasy_teams ft on ft.id = s.team_id
  where s.id = player_groups.squad_id and ft.owner_id = (select auth.uid())
))
with check (exists (
  select 1 from public.squads s
  join public.fantasy_teams ft on ft.id = s.team_id
  where s.id = player_groups.squad_id and ft.owner_id = (select auth.uid())
));

drop policy if exists "Owners can manage group members" on public.group_members;
create policy "Owners can manage group members"
on public.group_members for all to authenticated
using (exists (
  select 1 from public.squads s
  join public.fantasy_teams ft on ft.id = s.team_id
  where s.id = group_members.squad_id and ft.owner_id = (select auth.uid())
))
with check (exists (
  select 1 from public.squads s
  join public.fantasy_teams ft on ft.id = s.team_id
  where s.id = group_members.squad_id and ft.owner_id = (select auth.uid())
));
