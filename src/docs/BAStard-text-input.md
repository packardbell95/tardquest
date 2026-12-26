# Text input and strict equality

Entity response scripts in the editor Test preview can now request text:

```text
input "What is your name?" into playerName

if playerName is false then
    dialog "Cancelled."
else
    dialog "Hello, {{ playerName }}."
end
```

`input` suspends the current invocation and holds gameplay input while its field
is displayed. Enter or Submit submits the exact entered string, without trimming
or converting it. An empty submission stores `""`. Typing `false` stores the
string `"false"`. Escape, Cancel, or the controller cancel action stores boolean
`false`. Every submission or player cancellation overwrites the destination and
resumes the script.

The destination uses ordinary assignment rules: it can be an owner variable, a
scoped variable, or an isolated function parameter. The prompt accepts an
expression or interpolation. Text entry uses native editing, selection,
clipboard shortcuts, and composition. Player cancellation discards unfinished
text. Fields start empty; existing destination values are not prefilled.

Input shares the dialogue/choice queue. Retriggering the same Touch/Enter event,
unloading its owner, changing maps, Reset, or leaving Test retires the invocation
and removes its input request. Lifecycle cancellation does not assign a value
or resume execution. It therefore preserves an existing destination value.

Movement and battle decision handlers cannot request input, including through
Common functions. Input is an interaction statement, not an expression.

## Equality

Equality now compares type and value directly, without numeric coercion:

| Comparison | Result |
| --- | --- |
| `false is false` | `true` |
| `false is 0` | `false` |
| `true is 1` | `false` |
| `false is ""` | `false` |
| `false is "false"` | `false` |
| `0 is "0"` | `false` |
| `"" is ""` | `true` |

Inequality follows the same rule. Missing values still read as boolean `false`.
Arithmetic conversions and condition truthiness are unchanged: a missing value
adds as zero, and both empty text and boolean false are falsy in conditions.
Use `answer is false` to detect cancellation, rather than relying on truthiness.

This changes earlier numeric boolean comparisons. Scripts that used `flag is 0`
to recognize boolean false should use `flag is false` instead.

## Host interface

The dialogue host gains `input(message)`, returning a promise that resolves to
a string or boolean `false`. It may expose an idempotent `cancel()` method to
remove its pending UI. Runtime retirement calls that method and discards its
result. Other result types produce a source-located `HELPER_RESULT` diagnostic
before assignment. Missing input support produces `HELPER_CAPABILITY`.

`BAStardDialogueAdapter.input()` provides the browser implementation. Presentation
remains behind this service so a future Menu implementation can replace the UI
without changing script syntax.

## Verification

```sh
node --test tests/suites/BAStard/textInputTests.cjs
```

The editor browser suite also verifies keyboard submission, empty strings,
spaces, literal `false`, Escape, pointer cancellation, and gameplay input ownership.
