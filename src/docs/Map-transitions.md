# Authored map transitions

A World selects its starting map and entrance in **World → Starting location**.
Every map has a default entrance (the entrance in older World files). A map
may also have named entrances, with map-local labels and optional facing.
Use **Map → Entrance** to add a label, select its floor cell, set its facing,
or remove it. Labels use letters, digits, and underscores and start with a
letter or underscore. Removing a starting entrance resets the World to that
map's default entrance.

In an entity's BAStard Enter event, an exit can use:

```text
if actor is @player then
    teleport to region "Castle" map "Interior" at entrance "leftEntrance"
end
```

The region clause comes first and may be omitted to use the current region.
The map name is required and must resolve to one map in that region. An
optional `at x, y` supplies two integer coordinates; `at x y` also works.
For example, `teleport to map "Interior" at 4, 7 facing east`.
`at entrance` uses the
destination map's default entrance; `at entrance "label"` uses its named
entrance. Without `at`, the player's current coordinates are preserved.
An optional `facing north`, `east`, `south`, or `west` overrides the arrival
facing. An entrance's facing applies if it has one; otherwise the player's
facing is preserved. On new-game startup, an entrance without facing uses its
map's default facing.

Out-of-bounds and wall destinations fail without moving the player. A
successful teleport ends the current script and switches maps after its
current interaction. Map unload/load events and automatic save policy run on
the transition. Enter events at the arrival cell do not run merely because
the player arrived there.
