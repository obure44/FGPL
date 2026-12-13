# Product Decision: Group Club Composition

**Status:** Confirmed  
**Decision:** Groups may contain players from the same Premier League club, different clubs, or a mixture of both.

## Rules

- A group may contain any valid combination of players regardless of their club affiliations.
- There is no same-club requirement.
- There is no different-club requirement.
- The squad-wide group rules remain in force: 15 squad players, each assigned to exactly one group, with each group containing either 2 or 3 players.
- This decision does not change any separate squad-level club limits that may be confirmed later.

## Database and validation impact

Group membership must not include a club-equality or club-uniqueness constraint. Group validation will enforce membership and group-size integrity only. Club-based rules, if any, will be modelled separately at squad level once confirmed.
