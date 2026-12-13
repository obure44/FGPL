# FGPL System Architecture

## 1. Architecture goals

FGPL must support individual fantasy football and group-based competition while keeping business rules consistent across the web interface, database and background processing.

The browser is an untrusted client. It may display available actions and provide immediate feedback, but all important state transitions must be validated by trusted server-side logic.

## 2. Proposed system components

### Web application
- React + TypeScript + Vite.
- Responsive layouts for mobile and desktop.
- Supabase client used for authenticated user-facing operations.
- No secret provider credentials in browser code.

### Supabase platform
- PostgreSQL is the source of truth for users' teams, squads, groups, transfers, Gameweeks, points and leagues.
- Supabase Auth manages identity and sessions.
- Row Level Security (RLS) restricts access to user-owned and explicitly public data.
- Database migrations define every schema change.
- Trusted server-side functions perform privileged operations.

### Football data integration
- A provider adapter isolates the application from the external provider's response format.
- The primary provider is the official FPL data source where available.
- A secondary provider is retained as a fallback.
- Ingestion stores source, retrieval time and freshness metadata.
- Provider failures must not silently overwrite good data with incomplete or stale data.
- A scheduled process targets a five-minute refresh interval, subject to provider availability and rate limits.

### Rules and scoring engine
- Rules are implemented in testable server-side modules.
- Scoring consumes normalized player and fixture data.
- Group grading and captaincy are separate calculation stages.
- Each scoring run records the ruleset version and input data version used.
- Re-running a Gameweek must be deterministic for the same inputs and ruleset.

## 3. High-level data flow

1. A scheduled ingestion job requests current football data.
2. The provider adapter validates and normalizes the response.
3. The ingestion process stores the snapshot and freshness metadata.
4. Trusted application logic uses normalized data to validate squads, transfers and lineups.
5. At the appropriate scoring stage, the scoring engine calculates individual points and group results.
6. Results are persisted with audit information.
7. The web application reads permitted data through authenticated APIs and database policies.

## 4. Core domain areas

- Identity and profiles
- Seasons and Gameweeks
- Clubs, players and fixtures
- Provider snapshots and ingestion status
- Fantasy teams and 15-player squads
- Player groups and group membership
- Lineups, captaincy and vice-captaincy
- Transfers and transfer history
- Individual and group scoring
- Leagues, membership and standings
- Awards, records and Hall of Fame

The detailed relational schema will be designed in database migrations before feature implementation.

## 5. Security principles

- Enable RLS on user-facing tables.
- Users may modify only their own permitted team data.
- Never trust client-submitted prices, points, transfer costs or captaincy eligibility.
- Keep service-role keys and provider secrets server-side.
- Validate all state-changing operations on the server.
- Record important operations for auditability.
- Avoid exposing private team changes before the relevant Gameweek deadline where the product rules require a previous-deadline view.

## 6. Reliability and operations

- Track provider health, last successful fetch and data age.
- Use bounded retries and rate-limit-aware scheduling.
- Make ingestion and scoring jobs idempotent.
- Preserve historical snapshots needed to explain past scores.
- Add automated tests for rule boundaries and failure scenarios.
- Separate development, staging and production environments.

## 7. Decisions still to finalize

The following must be specified before the related implementation begins:
- Any additional group eligibility constraints beyond size. Groups may contain players from the same or different clubs; no club-composition restriction applies.
- Group grade thresholds and multipliers.
- Exact captain and vice-captain fallback conditions.
- Transfer windows, free-transfer accumulation and replacement penalties.
- Deadline privacy behavior and historical squad visibility.
- Hosting and background-job scheduling approach.
- Which secondary football-data provider will be used and its licensing/availability constraints.
