# Scripted menus

Menus now work in entity Touch and Enter events, including definition defaults
and instance overrides. Common functions can contain menus when called by these
interactions. Other event contexts, including battle decisions and battle
responses, are not enabled for menus yet.

## An interaction to try

Paste this into Touch, then use Test and approach the entity:

```text
menu text "Welcome. You have visited {{ visits }} times."
    option "Talk"
        description "Speak to this character."
        increment visits
        print "Hello! Visit {{ visits }}."
    option "About"
        description "Open a second page."
        menu "About" text "A nested interaction page."
            option "Back"
                close menu
        end
    option "Leave"
        description "End the interaction."
        close menu
end
print "The interaction has ended."
```

The menu remains open after Talk and refreshes its body and options. About
adds a breadcrumb, and closing it resumes the About action before returning to
the root menu. Back restores the parent's selection. Escape closes the current
page with the same behavior as `close menu`. Closing the root resumes the script
after its `end`. It does not require a script loop.

## Syntax

```text
menu [titleExpression] [portrait portraitExpression] [text bodyExpression]
    option labelExpression [description descriptionExpression]
        statements
    option labelExpression [description descriptionExpression]
        statements
end
```

Square brackets indicate optional parts and are not literal syntax. Header
clauses use the order shown; descriptions belong immediately after their option
label. Whitespace and newlines remain insignificant. All expressions use the
normal BAStard rules, including interpolation. The words `menu`, `text`,
`portrait`, `description`, and `close` are now reserved syntax words.

Titles and portrait choices are resolved when a page opens. Body text, labels,
and descriptions are reevaluated whenever its option action returns. Menu text
and descriptions are plain text, not HTML.

A root title defaults to the entity leader's name, then the entity's name.
Untitled children inherit the interaction title without adding a duplicate
breadcrumb segment. A root portrait defaults to the leader's portrait; an
omitted child portrait inherits its parent's. Use an animation name to override
it, or `portrait false` to hide it:

```text
menu "Details" portrait false text "A page without a portrait."
    option "Back" close menu
end
```

Portrait names must already be loaded by the current Portrait renderer. This
update does not change portrait asset loading. Temporary playback is available
through `play portrait`; see `BAStard-portrait-playback.md`.

`close menu` closes the innermost lexical menu. `return` exits the handler or
function and releases its menu frames. Explicit loops retain their configured
iteration ceilings. Each menu selection starts a fresh operation budget for its
bounded action; the invocation's reported operation total remains cumulative.

## Input and lifetime

Existing Menu controls supply mouse selection, arrow navigation, pagination,
Enter/primary selection, and Escape/Back. Gameplay movement is consumed while a
script menu owns the interaction. Other suspending commands can be used in an
option body. Retriggering the same event replaces its old interaction; leaving
Test, resetting, or retiring the owner cancels its menus. Closing a menu during
an unfinished option action cancels that script rather than allowing its late
continuation to reopen the interaction.

`dialog` and `prompt` now share the Menu presentation while retaining their
one-time behavior. `input` retains its text-entry presentation. Existing Settings and named interaction menus
retain compatibility. Merchant stock and pricing helpers are not included yet.

## Implementation

The compiler emits `menu` and `menuExit` instructions with source locations and
option branch targets. Runtime execution suspends on a menu session, runs the
selected branch, and awaits another selection on the same page. Nested pages
have independent sessions and parameter bindings remain owned by their function
call. Runtime cleanup closes sessions on return, failure, or cancellation.

`BAStardMenuAdapter` turns sessions into direct Menu definitions. A host supplies
`helperContext.menus.open(definition, onDismiss)`, returning a session with
`next(updatedDefinition)` and `close()`. `next` returns a cancellable Promise
resolving to an option index or `false` for Back. The editor preview bridge
supplies this service automatically.
