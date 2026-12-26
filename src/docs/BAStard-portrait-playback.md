# Temporary portrait playback

Touch and Enter interactions can play a temporary portrait animation:

```text
menu portrait "erokIdle" text "Erok looks pleased to see you."
    option "Pet Erok"
        description "Give the dog some attention."
        play portrait "erokPet" ending in petOutcome
        if petOutcome is "completed" then
            print "Erok enjoyed that."
        end
    option "Leave"
        close menu
end
```

`play portrait "animationName"` suspends that script until one forward cycle
finishes. It uses the animation's existing frame timings, rather than a fixed
interaction timeout. Even a repeating or bidirectional portrait plays one
forward cycle here. The active menu's default portrait then resumes, preserving
its header, tint, and flipped presentation. Its automatic `nextAnimation` is
ignored for temporary playback; the active menu owns the restoration target.
A menu whose default hides the portrait returns to that hidden presentation.

`ending in variable` is optional and stores one of:

| Outcome | Meaning |
| --- | --- |
| `completed` | The temporary cycle finished. |
| `cancelled` | Playback was cancelled or its page closed. |
| `replaced` | Another temporary portrait replaced it on the same page. |
| `failed` | The portrait is unavailable, the presenter failed, or no active script menu exists. |

While the animation plays, the menu shows a busy message and dimmed options.
Options expose `aria-disabled`, leave the Tab order, and cannot activate or change
selection. Back/Escape remains available. Normal styling and navigation return
on completion, failure, cancellation, or replacement. Closing an interaction during its option action retires that script,
so no outcome assignment or later statements run for the cancelled invocation.
The old playback cannot restore a portrait onto a new interaction.

There is no `and wait` suffix: the script already waits, and its menu already
owns gameplay input. Explicit calls also work:

```text
call play portrait "erokPet" into petOutcome
```

Animation names must refer to portraits already loaded by the current Portrait
renderer. The included Erok example uses the existing `erokIdle` and `erokPet`
assets. This update adds no portrait asset-loading system and does not migrate
the named legacy Erok interaction.

## Host interface

The helper is registered as `playPortrait`, phrase `play portrait`, with
capability `menus` and Touch/Enter contexts. It returns a cancellable Promise
from `helperContext.menus.playPortrait(name)`. Native results are checked against
the four outcomes above.

`BAStardMenuAdapter.playPortrait(name)` permits playback only when it owns the
current page. `Menu.playPortrait(name, options)` supplies actual presentation;
`Menu.cancelPortraitPlayback()` cancels and restores its current default.
Replacing a temporary animation reports `replaced` to the old request.
Cancelling an older adapter request cannot stop its replacement.

Settings and the named-menu compatibility layer remain unchanged. Migrating
Settings to direct definitions is the next Menu integration.
