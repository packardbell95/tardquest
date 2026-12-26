# Map waypoints and routes — Phase B

Maps own `waypoints` (`id`, `name`, `x`, `y`) and `routes` (`id`, `name`,
`waypointIds`) arrays. IDs start with a letter or underscore and may include
letters, digits, underscores and hyphens, with a maximum length of 128 characters.
Placement bindings use the same ID rules. Maps support at most 10,000 waypoints,
10,000 routes and 10,000 stops per route; setters and imports enforce the same
bounds. Coordinates are in-bounds integers.
Repeated stops and empty draft routes are supported. These resources create
no gameplay entities, collision, Touch callbacks or visible gameplay markers.

Choose the **Waypoints** map layer. Click an empty cell to create a marker,
select a marker, and drag it or edit its coordinates in the Waypoints and routes
panel. The same form can create a marker using its ID, label and coordinates.
Relocating a marker preserves its ID and references.

Enter a route ID and label, then Save route. Choose Add stops by clicking
waypoints, click markers in order, and finish adding. Up, Down and Remove edit
stops. Numbered markers and dashed links show destination order, not computed
walkable paths. Routes never run automatic movement.

Entity placements expose **Home waypoint** (`properties.homeWaypointId`) and
**Patrol route** (`properties.patrolRouteId`). Resources and bindings serialize
with the map and World package. Actor progress stays in instance script variables
and follows the existing gameplay-save contract.

Deleting or changing an ID warns about dependent routes, bindings and literal
script references throughout the World. Missing route stops and bindings remain
visible for repair. Computed script references cannot be inferred statically.

## BAStard

Missing waypoint/route IDs return `false` and report source-located
`WAYPOINT_REFERENCE` / `ROUTE_REFERENCE` warnings. Identical warnings are
deduplicated within an invocation (at most 32 messages). A valid route with an
out-of-range index still returns `false` silently. Broken route-stop references
report the missing waypoint. These diagnostics do not reveal unseen terrain.

```text
# Movement Destination: resolve a map-local destination.
return waypoint location "guard-post"
```

```text
# Route stops use zero-based indices.
return route waypoint "guard-patrol" 0
```

```text
# Resolve a placement binding first; nested helper calls require locals.
set home to home waypoint of entity
return waypoint location home
```

```text
set patrol to patrol route of entity
set stop to currentWaypointIndex
if stop is false then
    set stop to 0
end
return route waypoint patrol stop
```

Update persistent `currentWaypointIndex` in `destinationReached` or another
reaction handler. Planning assignments remain invocation-local. Two guards
sharing a route keep independent variables.

Other queries: `route length "guard-patrol"`,
`entity at waypoint @guard "guard-post"`, and
`patrol route of @guard`. Location helpers return coordinate destinations
compatible with `cell at`; missing resources, stops or bindings return `false`.
Invalid indices receive standard helper diagnostics. Waypoint and route IDs
have completion metadata for map-local script contexts.

Returning an entity reference, such as `return @consultant`, approaches a free,
reachable adjacent cell. Occupied candidates and blocking entities along candidate
paths are excluded. Unwalkable coordinate goals report `pathUnavailable`.

## Verification — October 31, 2026

Seven focused `BAStard/waypointTests.cjs` tests pass, covering schema/World round-trip,
relocation, binding queries, path failures, independent restored counters for two
guards, and free adjacent destinations. All 79 non-browser CJS files pass with
zero failures/skips. All 284 JavaScript/CJS files pass syntax checks.

Firefox 157.0 passes `Editor/waypointsBrowser.cjs`, exercising actual creation,
coordinate editing, dragging, ordered routes and reordering, bindings, package
export/import and deletion warnings/repair diagnostics, with no page errors.
Browser execution uses Playwright and localhost outside the restricted sandbox.

From `src`:

```sh
node tests/suites/BAStard/waypointTests.cjs
node tests/suites/Editor/waypointsBrowser.cjs
```
