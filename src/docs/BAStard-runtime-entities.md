# Runtime entities and hazard events

Authored scripts can create saved map instances without changing the World's
authored placement list:

```text
spawn entity "pit" at cell 4 7 facing north into pit
```

The definition ID must exist in the active World, the coordinate must be in
bounds and walkable. Facing is `north`, `east`, `south` or `west`; use
`facing direction <expression>` for a numeric heading from 0 through 3. A successful
command returns an opaque entity reference. Instances start anonymous unless
`with script id "name"` requests an unused map-local name. Invalid/duplicate names
fail atomically with `SPAWN_SCRIPT_ID`. Runtime instances have stable internal IDs, retain
their BAStard variables across map visits by default, and are included in gameplay bridge
save state. Set `spawnLifetime: "visit"` on a definition for visit-lived children.
See [spawn ownership and visit state](BAStard-spawned-entities-and-visits.md) for
`visit variable` syntax and Child Ended notifications. Removed or defeated instances remain inactive after map changes and
save restoration.

## Entity lifecycle events

Entity definitions and authored placements use the same attachment path for
these lifecycle events:

- `Act`: once whenever the entity gets an opportunity to act, after turn-based
  movement. The entity does not need movement behavior. Act is synchronous, so
  it may perform side effects but may not use commands such as `wait` that
  suspend execution.
- `Explosion`: when another script targets the entity with an explosion event.
- `Realtime collision` and `Realtime wall impact`: authored events explicitly
  triggered by movement/contact scripts. The scheduler does not emit them.
  `Movement Blocked` supplies the blocking entity as `actor`. A custom Collision
  trigger identifies its sender as `actor`; save the contact reference before
  triggering it when the receiving script needs that original victim.
- `Before removal`: immediately before scripted removal commits.
- `Before defeat`: immediately before scripted defeat commits.

Touch, Enter, Act, Before Move, After Move, Explosion, Hear, and Sight work for
runtime instances exactly as they do for placements.
Spawning an Enter-capable entity under an occupant queues an immediate Enter
event. Lifecycle events and final removal are queued until the current handler
finishes, avoiding nested interpreter execution and mutation during map
iteration.

The editor exposes these events on entity definitions. Placement overrides
include Act alongside the movement and interaction event fields.

A stationary environmental entity can emit sound on each action opportunity:

```text
Act:

emit sound "hauntingWail"
```

Use `play sound "hauntingWail"` instead for direct, non-spatial playback.
Changing the entity's facing does not fire Act.

## Realtime movement

An arbitrary Map Entity Definition can opt into independent scheduling:

```json
"realtimeMovement": {"intervalMs": 500}
```

Add a `movePlan` script to choose a destination. Timing alone leaves the entity
stationary. The interval is an integer from 50 to 60,000 ms. A placement may
supply `properties.realtimeMovement: {intervalMs: 250}`; clearing it restores the
definition's timing. Omitting both records retains ordinary turn-based movement.
The editor provides Movement timing beside Steps per movement turn, plus an
optional interval in the placement inspector.

Movement, contact, reversal and effects belong to BAStard. The old `type`, `group`
and `hasty` scheduling fields are rejected. See
[real-time scheduling](BAStard-realtime-movement.md) for timing, local attempts,
collision rules, migration differences and verification commands.

## Generic helpers

```text
entity at X Y
ENTITY is tagged with "tag"
entity has trait ENTITY "trait"
face ENTITY toward cell X Y
trigger "eventName" on ENTITY
trigger "eventName" on entities at X Y
remove ENTITY
defeat entity ENTITY
damage entity party ENTITY AMOUNT
damage entity party fraction ENTITY FRACTION
```

Queries return false for stale or unavailable entities. Mutation commands are
not available to read-only Can Use evaluation. Damage is a positive integer;
fractional damage is greater than zero and at most one and is calculated from
each member's maximum HP. Defeat applies lethal party damage and the entity's
normal death handling.

## Starter World ports

The starter World now defines Pit, Bloody Crater, and Destroyed Treasure Chest
as authored entities. Pit checks the entering actor's `isFlying` trait and
`hazardImmune` tag, handles an occupant immediately, collapses after a victim,
and otherwise closes after exactly three logical turns. Lode Gun spawns that
Pit in the actor's forward cell. C4 sends Explosion events through its blast
cells, uses the atomic terrain batch, damages the opposing party in battle, and
creates authored crater debris.

The starter Boulding Ball uses authored collision scripts for flying and projectile
immunity, one-third-max-HP party damage, victim defeat, crater/chest debris,
and explosion removal. Ballzooka is an exploration-only scripted item that
validates its forward cell and spawns the saved projectile facing away from its
user.

## Validation

The event integration suite covers spawning, tag queries, immediate Enter and
custom event dispatch, exact turn expiry, flying immunity, removal, map revisits,
and save restoration. The full Node test set should be run after changes to the
helper registry or bridge save format. Realtime-focused tests additionally
cover wall and ball-to-ball ricochets, single collision dispatch, authored
damage/immunity/debris behavior, and saved-pose restoration.
