# Product Decision: Squad Club Limit

**Status:** Confirmed  
**Decision:** A fantasy squad may contain no more than three players from any one Premier League club.

## Scope

- The limit applies to the full 15-player squad.
- The limit is independent of group boundaries.
- Players in one group may belong to the same club, different clubs, or a mixture.
- Group membership does not reset or weaken the squad-wide club limit.

## Validation

Squad validation must count all selected players by their current club and reject a squad if any club contributes more than three players. This check must run in trusted server-side/database validation when a squad is saved or submitted, not only in the browser.
