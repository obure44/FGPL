# FGPL Implementation Roadmap

## Phase 1 — Foundation
- [x] Confirm repository and default branch.
- [x] Create isolated foundation branch.
- [x] Add product overview and architecture documentation.
- [x] Scaffold the frontend application.
- [x] Add TypeScript type-check and production build scripts.
- [ ] Add formatting and linting.
- [x] Add an example environment file and safe Supabase client configuration.

## Phase 2 — Database and access control
- [x] Connect the existing Supabase project for development.
- [x] Apply and verify the first versioned PostgreSQL migration.
- [x] Define initial core entities and foreign-key relationships.
- [x] Add deferred database validation for submitted squad and group integrity.
- [x] Enable Row Level Security on all ten core tables.
- [x] Optimize the initial RLS policies and confirm Supabase reports no current issues.
- [ ] Test Row Level Security with owner and non-owner accounts.
- [ ] Add seed data for local development only.

## Phase 3 — Authentication and profiles
- [x] Add registration, sign-in and sign-out screens with Supabase Auth session handling.
- [x] Enforce case-insensitive unique usernames and fantasy team names in PostgreSQL.
- [ ] Profile and limited badge/customisation settings.
- [x] Create each profile and fantasy team atomically from the Auth user-created database trigger.
- [ ] Account ownership and authorization tests (including owner/non-owner RLS checks).

## Phase 4 — Football data
- [ ] Implement provider interface and normalized data contracts.
- [ ] Integrate primary FPL data source.
- [ ] Evaluate and integrate a secondary provider.
- [ ] Add scheduled refresh targeting five-minute intervals.
- [ ] Add freshness, failure and fallback monitoring.
- [ ] Store historical snapshots needed for scoring.

## Phase 5 — Squads and groups
- [ ] Implement squad selection and budget validation.
- [ ] Enforce a 15-player squad.
- [ ] Enforce exactly one group membership per squad player.
- [ ] Enforce group sizes of 2 or 3.
- [ ] Implement group creation, editing and disbanding.
- [ ] Add lineup and bench management.
- [ ] Add captain and vice-captain selection.

## Phase 6 — Transfers and scoring
- [ ] Implement individual and group transfer workflows.
- [ ] Enforce transfer limits, costs and penalties.
- [ ] Implement individual scoring.
- [ ] Implement group grading and group captaincy as separate stages.
- [ ] Implement vice-captain fallback rules.
- [ ] Persist auditable, repeatable Gameweek scoring runs.

## Phase 7 — Gameweeks and leagues
- [ ] Gameweek status and deadline handling.
- [ ] Global, public and private leagues.
- [ ] Invite-code membership.
- [ ] Individual and group standings.
- [ ] Current/previous Gameweek and cumulative views.
- [ ] Historical records, trophies, medals and Hall of Fame.

## Phase 8 — Interface, quality and release
- [ ] Build responsive FPL-inspired application navigation and pages.
- [ ] Add accessible loading, empty, error and success states.
- [ ] Add unit, integration and end-to-end tests.
- [ ] Run security and authorization review.
- [ ] Configure staging and production.
- [ ] Obtain explicit approval before production deployment.

## Working rules

- Build on feature branches and use reviewable pull requests.
- Do not commit secrets or real user data.
- Do not change confirmed product rules without recording the decision.
- Do not merge to the default branch or deploy to production without approval.
