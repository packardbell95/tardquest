# Dialogue and choices

BAStard now supports advanceable dialogue and inline choice branches in the live
editor Test preview. `print` still writes immediately to the log; `dialog` opens
an interaction and suspends that invocation until the player advances it.

## Dialogue

```text
dialog "Hello, {{ @player name }}."
print "The player has finished reading."
```

Continue by clicking Continue, pressing Enter or Space, or using the controller's
primary action. Escape dismisses the message and continues the script. Text is
plain text, including interpolation: HTML is displayed literally.

## Choices

Put this in an entity definition's Touch field or an instance's Touch override:

```text
prompt "Which way should we go?"
    option "North"
        set destination to "north"
        dialog "Then north it is."
    option "South"
        set destination to "south"
        dialog "Then south it is."
    cancel
        set destination to false
        dialog "We can decide later."
end

print "Destination: {{ destination }}"
```

A prompt requires at least one option. Each option's statements run directly
beneath its label; the next option, cancel, or end closes that branch. Only the
selected branch executes, and execution continues after the final end. Labels
and the question accept normal expressions and interpolation. Their displayed
values are calculated once when the prompt opens.

Use arrow keys or controller directions to select a button, then Enter, Space,
or the primary action to confirm. Buttons also work with a pointer and native
Tab navigation. The Cancel button, Escape, or the controller cancel action executes the optional
cancel branch. Without that branch, cancellation continues after the prompt.
There is no automatic selection and no timeout.

Questions may contain nested prompts, conditionals, loops, dialogue, and calls
to Common functions. A return exits the routine as usual. A break inside an
option exits its enclosing loop. There are no required statement delimiters;
these examples can also be written on one line.

## Input ownership and lifetime

Dialogue and choices suspend their own script and hold gameplay input while the
interaction is displayed. They do not stop rendering, other invocations, music,
or ongoing viewport overlays. No `and wait` suffix is needed. An overlay's own
input lock remains independent: finishing dialogue cannot release that lock.

Requests from separate invocations queue in arrival order. Finishing one shows
the next. Retriggering an entity's Touch or Enter cancels that event's previous
invocation, removing its current or queued interaction. Removing its owner,
changing maps, Reset, or leaving Test also cancels the invocation. These lifecycle
cancellations do **not** execute a choice's cancel branch or any later statements.
Player cancellation through Escape is different: the script remains alive and
runs its cancel branch.

Function parameters, loop position, owner variables, and the remaining execution
budget survive suspension. Owner variables retain their existing persistence
rules. Decision handlers such as Move plan and Battle plan cannot show dialogue
or choices, including through Common functions.

This first UI presents text and options. Text entry is now supported through `input`; see
[Text input](BAStard-text-input.md). Speaker portraits, styled text, and
typewriter effects are future extensions.

## Host interface

Programs containing dialogue require a `helperContext.dialogue` service:

```js
const result = runtime.run(program, "touch", {
    owner,
    helperContext: {
        dialogue: {
            present(message, options) {
                // options is null for dialog, or an array of choice labels.
                // Return a promise with an optional cancel() method.
                return interactionPromise;
            },
        },
    },
});

if (result.suspended) {
    await result.completion;
}
```

For dialog, resolve with `"completed"` or `"cancelled"`. For choices, resolve with
a zero-based selected option index or `false` for player cancellation. Invalid
results produce a source-located `HELPER_RESULT` diagnostic. A missing service
produces `HELPER_CAPABILITY`. Promise rejection is diagnosed rather than choosing
an option. The promise's cancel method must remove that request without affecting
other interactions.

`BAStardDialogueAdapter` provides the browser UI and queue. `setActive(false)`
removes all interactions; `inputLocked` reports whether one is displayed;
`handleInput(action)` routes controller actions. The game bridge installs this
service for every dispatched response event. These are language statements, not
query helpers, and cannot be used inside arithmetic expressions.

## Verification

Run the compiler/runtime interaction tests:

```sh
node --test tests/suites/BAStard/dialogueTests.cjs
```

The existing `tests/suites/Editor/scriptOverlaysBrowser.cjs` also exercises
pointer, keyboard, controller routing, retrigger cancellation, and queued
interactions in the actual editor preview, alongside overlay and timer behavior.
