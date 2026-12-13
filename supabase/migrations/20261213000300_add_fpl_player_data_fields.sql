-- Add official FPL player and club fields used by the FGPL squad builder.
alter table public.clubs
  add column if not exists short_name text,
  add column if not exists code integer,
  add column if not exists updated_at timestamptz;

alter table public.players
  add column if not exists first_name text,
  add column if not exists second_name text,
  add column if not exists web_name text,
  add column if not exists price_tenths integer check (price_tenths is null or price_tenths >= 0),
  add column if not exists selected_by_percent numeric(6,2),
  add column if not exists total_points integer not null default 0,
  add column if not exists form numeric(6,2),
  add column if not exists points_per_game numeric(6,2),
  add column if not exists minutes integer not null default 0,
  add column if not exists goals_scored integer not null default 0,
  add column if not exists assists integer not null default 0,
  add column if not exists clean_sheets integer not null default 0,
  add column if not exists goals_conceded integer not null default 0,
  add column if not exists saves integer not null default 0,
  add column if not exists bonus integer not null default 0,
  add column if not exists bps integer not null default 0,
  add column if not exists yellow_cards integer not null default 0,
  add column if not exists red_cards integer not null default 0,
  add column if not exists status text,
  add column if not exists chance_of_playing_next_round integer,
  add column if not exists photo text,
  add column if not exists updated_at timestamptz;

create table if not exists public.fpl_sync_runs (
  id uuid primary key default gen_random_uuid(),
  provider text not null default 'official_fpl',
  status text not null check (status in ('running', 'success', 'failed', 'skipped')),
  clubs_synced integer not null default 0,
  players_synced integer not null default 0,
  error_message text,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);

alter table public.fpl_sync_runs enable row level security;
revoke all on public.fpl_sync_runs from anon, authenticated;
grant all on public.fpl_sync_runs to service_role;

create index if not exists players_position_active_price_idx
  on public.players(position_code, is_active, price_tenths);
