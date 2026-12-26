# BAStard cell environment commands

BAStard scripts can immediately change the static environment authored on an
individual map cell:

```text
set cell lighting 10 8 0.15 0.15 0.25
set cell fog 10 8 0.6 0.3 0.35 0.4
set cell particle density at 10 8 to 0.4
set cell particles color 10 8 0.3 0.65 0.9
set cell particles vertical speed 10 8 1.2
```

`set cell lighting` uses `x y red green blue`. In the first example the target
is cell `10,8`, with red `0.15`, green `0.15`, and blue `0.25`. All three color
channels must be in `0..1`. This directly changes the target cell's persistent
runtime lighting.

`set cell fog` uses `x y density red green blue`. In the example, density is
`0.6` and the fog color is `0.3, 0.35, 0.4`. Density and every color channel
must be in `0..1`. This directly changes the cell's static/runtime fog.

Atmospheric particles use focused property commands. Density and opacity are
in `0..1`, color uses normalized RGB channels, near-camera raster size is
`1..16`, vertical
speed and velocity components are `-8..8`, sway amplitude is `0..0.5`, and
sway frequency is `0..8`. Positive vertical speed moves downward; negative
speed moves upward. Use `clear cell particles x y` to set density to zero.

Density controls particle count. Opacity is the authored base opacity; normal
world visibility and then fog attenuate it at render time. Size is the
approximate native-pixel footprint near the camera and decreases with depth.

```text
set cell particle density at x y to density
set cell particles color x y red green blue
set cell particles opacity x y opacity
set cell particles size x y size
set cell particles vertical speed x y speed
set cell particles velocity x y velocityX velocityY
set cell particles sway x y amplitude frequency
clear cell particles x y
```

## Example: moving particles, wait, then clear

This sequence creates a dense blue-gray downward-moving field, leaves it
visible for five seconds, and then clears it:

```text
set cell particle density at 10 8 to 1
set cell particles color 10 8 0.6 0.8 1
set cell particles vertical speed 10 8 3
wait 5000 milliseconds
clear cell particles 10 8
```

Before `wait`, the field is active. While `wait` suspends the script, that
intermediate environmental state can be rendered. When execution resumes, the
last command clears its density.

Environment setters do not require a batch. Consecutive synchronous commands
all execute before the browser's next normal render opportunity unless the
script deliberately suspends between them:

```text
set cell lighting 10 8 0.15 0.15 0.25
set cell fog 10 8 0.6 0.3 0.35 0.4
set cell particle density at 10 8 to 0.4
set cell particles size 10 8 3
```

All three setters above complete synchronously in the same uninterrupted
script invocation, normally before the browser renders again. No environment
batch is required.

## Cell mutations versus entity dynamics

These are direct, persistent runtime cell mutations. They use the same runtime
override storage as terrain and surface edits, so save/restore and map-return
behavior include them. `apply entity light` and `apply entity fog` are
dynamic effects attached to an entity. By contrast, `set cell lighting`,
`set cell fog`, and `set cell particles ...` persistently mutate the runtime
environment of one specific map cell. The two systems are not interchangeable.

Invalid map coordinates or numeric ranges fail the command without changing
the cell. The registered command descriptors also
provide the editor's autocomplete, syntax highlighting, and diagnostics; no
separate editor keyword list is needed.
