# Editor command recognition

Audio/sprite helpers are integrated into the editor and live Test preview.
For example, use this in an entity's Touch or Enter event:

```text
play sound "door_open"
```

The sound ID must exist in Sounds → Sound Effects. Volume defaults to 1;
use at volume VALUE to supply a value from 0 to 1. Top-level Common source accepts function definitions; place commands
inside a function there, or directly in an event field. Commands are prohibited
in movement/battle decision handlers.

The previous compiler and completion accepted these phrases, but highlighting
still used the old keyword list. Complete helper phrases now use keyword colors,
without globally treating words such as sound as reserved keywords. Assignment
headers such as set sprite to ... retain their ordinary highlighting behavior.

Extract the update over the project root and reload editor.html. Script URLs now
carry a version query so the browser fetches the current compiler, code editor,
and game adapters. The ZIP includes their current files as well as the fix.

Browser tests verify that play sound compiles, highlights and completes in the
actual entity editor. Storage, highlighting and live media/movement checks pass.
