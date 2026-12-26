# Definition and BAStard entity ID characters

Definition IDs across the editor use one character set: ASCII letters,
ASCII digits, hyphen (`-`), and underscore (`_`). The ID must be nonempty.
Whitespace and other punctuation are not accepted. Property names inherited
from `Object.prototype` (for example `__proto__` and `constructor`) and
`prototype` are rejected to avoid collisions with object-backed definition
collections.

Entity **script IDs**, including authored placement IDs and runtime aliases,
use the same characters but **must start with an ASCII letter or underscore**.
`player` remains reserved and cannot be assigned to a placement or another
entity. BAStard ordinary variable names, function names, and event identifiers
still use their existing identifier rules; this change is specific to `@`
entity references and definition IDs.

## Lexing rule

A hyphen immediately following a BAStard entity reference belongs to that
reference. For example:

```text
@goblin-king     # An entity ID, not a subtraction
@goblin_02       # Underscores are also valid
@goblin-1        # One entity reference
@goblin - 1      # The entity reference followed by subtraction
```

The subtraction operator must therefore be **separated by whitespace** when
it follows an `@` reference. This does not change how subtraction works for
ordinary variables, numbers, or expressions without `@` references.

## Implementation

- World-level definition and inventory ID checks share validation.
- New and duplicated definitions use valid IDs, including the initial
  persuasion quality (`new-quality`).
- Entity placement IDs and runtime script aliases accept hyphens; map
  entities expose them via `@id` after loading or restoration.
- BAStard's lexer, runtime binding checks, saved-state validation, event
  bridge, and code-editor highlighting/completion now agree on this syntax.
- World IDs, route/waypoint identifiers, event names, and variable names
  retain their existing separate rules.

## Verification

The Node tests cover lexer tokenization, code highlighting and argument
counting, script reference lookup, dynamic renaming, saved-state restoration,
authored placement references, definition renaming, inventory references,
and World serialization. Browser UI rendering should also be checked in the
editor after applying the files.
