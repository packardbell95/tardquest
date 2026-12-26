# BAStard duration units (version 34)

Duration-bearing BAStard commands require a quantity **followed by an explicit
unit**. The supported units are `millisecond(s)`, `second(s)`, `minute(s)` and
`hour(s)`; singular and plural spellings have identical meaning.

```text
wait 2.5 seconds
start moving visitor toward @player every 80 milliseconds within 20 seconds into approach
track player facing toward visitor every 0.08 seconds within 1 minute into tracking
wait for event "finish" within 2 minutes into outcome
flash viewport sprite "impact" 0.4 seconds
shake viewport 300 milliseconds 8
transition scene effect "drunkenness" 1 1 second
pulse scene effect "drunkenness" 1 4 seconds 20 seconds 4 seconds
```

The same requirement applies to the individual rise, hold and fall durations
of `pulse scene effect`. Presentation commands that previously accepted bare
numbers as implicit milliseconds now require an explicit unit. For example,
`shake viewport 300 8` is invalid; use `shake viewport 300 milliseconds 8`.

A variable or a fractional numeric quantity is allowed:

```text
set interval to 0.5
wait interval seconds
```

BAStard normalizes the quantity to milliseconds **when the command executes**;
variables are evaluated at that time, not during compilation. The runtime
continues to use milliseconds internally. For movement cadence and deadlines,
converted values are rounded to the nearest whole millisecond.

| Argument | Allowed range after conversion |
| --- | --- |
| `start moving` / `track player facing` cadence | 16–60,000 ms |
| Movement/tracking deadline, `wait for event` | 16–120,000 ms |
| `wait` | 0–2,147,483,647 ms |
| `flash viewport sprite`, `shake viewport` | 0–60,000 ms |
| `transition scene effect` | 0–2,147,483,647 ms |
| `pulse scene effect` rise/hold/fall | 0–600,000 ms each |

An out-of-range duration is **clamped** to its bound, and the script logs a
warning with code `DURATION_CLAMPED` and the original source location. For
example, `every 2 hours` becomes the maximum 60-second cadence and reports a
warning. A negative `wait -1 seconds` becomes a zero-millisecond wait with a
warning. These warnings do not abort the sequence.

Missing or unsupported time units are **compile errors** (`DURATION_UNIT`), not
warnings, because BAStard cannot assume what unit the author intended. Invalid
non-numeric duration values retain the normal `HELPER_ARGUMENT` runtime error.

The old command syntax with `milliseconds` remains valid: this update changes
how durations are **written**, not the scheduler or existing duration limits.
Compiled programs from older versions must be recompiled. Source `.tqworld`
packages are not rewritten on import; the distributed laboratory packages have
been regenerated from their editable fixture scripts.
