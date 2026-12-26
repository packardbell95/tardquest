# Editor map generator

The map generator is an editor-only authoring tool. It does not participate in
gameplay and does not populate maps with entities, items, merchants, or other
world-specific content.

Open **Map → Generate Map** to configure and preview a layout. The initial
algorithm is a hardened form of the legacy agent-based dungeon digger.

- **Seed** makes a layout repeatable. Identical settings and seed produce the
  same structure.
- **Floor %** is the requested minimum proportion of floor cells. Perimeter
  cells remain walls, so very small maps cannot accept every percentage.
- **Generate Preview** does not change the World.
- **Create New Map** creates and selects a new map in the current region. It
  never overwrites the current map.
- The yellow preview cell is the generated map entrance.

Use `?world=path/to/world.tqworld` to play an authored package. No default
package is bundled while the schema remains in development, and embedded
JavaScript World data is not supported. The editor preview continues to receive
its current World directly from the editor. Map generation runs only in the
editor; the game does not generate maps or populate them at runtime.
