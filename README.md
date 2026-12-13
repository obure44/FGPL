# FGPL — Fantasy Group Premier League

FGPL is a fantasy football platform built around the familiar individual fantasy-football experience, with an additional group-based competition and scoring system.

The project is being rebuilt from a clean repository. This document describes the current direction; implementation details will be added as each subsystem is completed.

## Product principles

- Preserve core fantasy-football workflows: squads, formations, captains, transfers, Gameweeks, points and leagues.
- Make group-based play a first-class feature rather than an afterthought.
- Keep football data ingestion separate from scoring and user-facing application logic.
- Validate squad, group, transfer and scoring rules on the server, not only in the browser.
- Keep rule changes explicit and testable.
- Do not deploy to production without approval.

## Confirmed group structure

- A squad contains 15 players.
- Every squad player belongs to exactly one group.
- A group contains either 2 or 3 players.
- A valid squad may use five groups of three; squads do not need to contain both group sizes.
- Groups may contain players from the same club, different clubs, or a mixture; there is no club-composition restriction.

Other detailed constraints and scoring formulas will be captured in versioned rule specifications before implementation.

## Planned technology direction

- **Frontend:** React, TypeScript and Vite.
- **Backend platform:** Supabase, using PostgreSQL and Supabase Auth.
- **Server-side logic:** trusted server functions for validation, scoring, transfers and provider integration.
- **Football data:** primary FPL data source with a separately managed fallback provider.
- **Hosting:** to be selected and configured after local development and testing.

## Development sequence

1. Project foundation and architecture.
2. Database schema, migrations and access-control policies.
3. Authentication and user accounts.
4. Football data ingestion and provider fallback.
5. Squad creation and group management.
6. Transfers and scoring.
7. Gameweeks, leagues and rankings.
8. Responsive application interface.
9. Automated tests, security review and deployment.

## Local development

Setup instructions will be added with the application scaffold. Do not add production credentials to the repository. Use environment variables and commit only an example environment file with placeholder values.

## Project status

The repository currently contains the project foundation documentation. Application code and database migrations have not yet been implemented.
