# Optional sound volume

Sound playback now supports:

```text
play sound "door_open"
play sound "door_open" at volume 0.25
```

Omitted volume is 1. Explicit volume ranges from 0 to 1, including 0 for silence.
A simple variable can supply it:

```text
set soundLevel to 0.5
play sound "door_open" at volume soundLevel
```

The at volume label is required when specifying volume; the previous unlabeled
second positional argument is replaced by this syntax. Newlines remain
insignificant, and the next statement is not consumed when the clause is omitted.
A partial clause such as at volume without a value produces a compiler diagnostic.
Type/range validation remains a runtime check before playback.

The registry describes this as a trailing optional parameter with clause words
["at", "volume"] and default 1. Metadata participates in cache identity. Bare
commands and explicit call ... into use the same argument/default handling.
Editor highlighting and completion recognize the label phrase without reserving
the individual word volume as a variable name.

Extract the ZIP over the project root and reload editor.html. Updated script URL
versions ensure the matching parser and editor are fetched. The 59 targeted
registry, audio, storage, highlighting, and browser checks pass, including live
scripted playback with the explicit clause.
