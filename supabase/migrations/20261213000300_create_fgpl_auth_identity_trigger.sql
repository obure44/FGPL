-- Create FGPL identity records atomically when a Supabase Auth user is created.
-- Names are unique without regard to letter case.

create unique index profiles_username_lower_uidx
  on public.profiles (lower(username));

create unique index fantasy_teams_name_lower_uidx
  on public.fantasy_teams (lower(name));

create or replace function public.handle_new_fgpl_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_username text;
  v_team_name text;
  v_display_name text;
begin
  v_username := lower(trim(new.raw_user_meta_data ->> 'username'));
  v_team_name := trim(new.raw_user_meta_data ->> 'team_name');
  v_display_name := nullif(trim(new.raw_user_meta_data ->> 'display_name'), '');

  if v_username is null or length(v_username) not between 3 and 24
     or v_username !~ '^[a-z0-9_]+$' then
    raise exception 'Username must be 3–24 characters and use only letters, numbers or underscores.';
  end if;

  if v_team_name is null or length(v_team_name) not between 3 and 32 then
    raise exception 'Fantasy team name must be between 3 and 32 characters.';
  end if;

  insert into public.profiles (id, username, display_name)
  values (new.id, v_username, v_display_name);

  insert into public.fantasy_teams (owner_id, name)
  values (new.id, v_team_name);

  return new;
end;
$$;

revoke all on function public.handle_new_fgpl_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created_fgpl on auth.users;
create trigger on_auth_user_created_fgpl
  after insert on auth.users
  for each row execute function public.handle_new_fgpl_user();

comment on function public.handle_new_fgpl_user() is
  'Creates a profile and fantasy team in the same transaction as Supabase Auth user creation.';
