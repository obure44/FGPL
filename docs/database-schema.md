# FGPL Database Design — Core Domain

**Status:** Initial design; ready for migration implementation after review  
**Platform:** Supabase PostgreSQL

This document describes the first relational model. It deliberately separates confirmed rules from rules that still need decisions.

## Design principles

- PostgreSQL is the source of truth for fantasy-team state.
- Supabase Auth owns authentication identities; application profile rows reference `auth.users`.
- External football-provider IDs are stored as source identifiers, not used as internal primary keys.
- Historical Gameweek state must be preserved rather than overwritten by current squad edits.
- Important validation belongs in database constraints or trusted server-side transactions, not only in React.
- RLS is enabled on user-owned tables from the beginning.

## Initial entities

| Entity | Purpose | Important relationships |
|---|---|---|
| `profiles` | Public account profile and unique username | One-to-one with `auth.users` |
| `fantasy_teams` | User's fantasy team and unique team name | Owned by one profile |
| `seasons` | A fantasy competition season | Parent of Gameweeks and squads |
| `gameweeks` | Deadline and status for a round | Belongs to a season |
| `clubs` | Normalized Premier League clubs | Parent of players |
| `players` | Normalized football player records | Belongs to a club |
| `squads` | A team's squad for a season / saved squad version | Belongs to a fantasy team and season |
| `squad_players` | Players selected in a squad | Joins squads to players |
| `player_groups` | A user-created group within a squad | Belongs to one squad |
| `group_members` | Assignment of squad players to groups | Joins a group to its squad players |

## Confirmed integrity rules

1. A completed squad contains exactly 15 distinct players.
2. Every player in a completed squad belongs to exactly one group.
3. Every group contains either 2 or 3 players.
4. Groups may contain players from the same club or different clubs. Club composition within a group is unrestricted.
5. Across the entire 15-player squad, no more than three players may belong to the same Premier League club.
6. A squad may use five groups of three; it does not have to contain both group sizes.

The completed-squad checks require transaction-aware validation because they involve counts across multiple rows. The migration should enforce these checks with deferred constraint triggers or a single trusted submission function, so a valid multi-row edit is not rejected halfway through the transaction. The same validation must count selected players by club across the whole squad and reject any club with more than three players.

## Important implementation detail: exactly one group

The membership table should have a uniqueness constraint on `(squad_id, player_id)`. This prevents a squad player from being assigned to two groups. A completed-squad validation must additionally ensure that every row in `squad_players` has a matching `group_members` row; uniqueness alone does not prevent unassigned players.

## Access-control direction

- Profiles: authenticated users may read permitted profile fields; users may update only their own profile.
- Fantasy teams and editable squads: owners may create and modify their own data.
- Football reference data (clubs, players, seasons, Gameweeks): readable to authenticated users; writes restricted to trusted ingestion/admin processes.
- Group membership: changes must be authorized through the owning fantasy team and validated as one transaction.
- Public/locked squad visibility and deadline-based historical views need explicit policies and should not be implemented as a blanket public read rule.

## Deferred decisions — do not encode as assumptions

- The confirmed maximum of three players per club across the full 15-player squad must be enforced at squad submission/validation.
- Exact player-position quotas, budget, formation and lineup rules.
- Whether groups have any additional eligibility rules beyond size.
- Exact group grading thresholds and captain/vice-captain fallback conditions.
- Transfer windows, free-transfer accumulation, penalties and replacement rules.
- The visibility behavior for current and previous Gameweek squads.
- Secondary football-data provider selection and its licensing/availability.

## Proposed migration sequence

1. Core identity, season, football reference, squad and group tables.
2. RLS policies and trusted write boundaries.
3. Deferred squad/group integrity validation.
4. Transfer, scoring, league and historical snapshot tables in later migrations.

No production Supabase project is connected or modified by this repository design work.
