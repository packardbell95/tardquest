# Dialogue and prompts through Menu

`dialog` and `prompt` now use the game's Menu UI. Their script behavior remains
distinct from a persistent `menu`:

| Statement | Behavior |
| --- | --- |
| `dialog` | Display text, wait for Continue or Back, then resume. |
| `prompt` | Wait for one choice, close its page, then run that option's body. |
| `menu` | Run an option body and refresh the same page for another selection. |
| `input` | Use the existing `#playerTextInput` game control. |

Try this in an entity definition or instance Touch event:

```text
dialog "Welcome."
prompt "What would you like to know?"
    option "Directions"
        description "Ask how to reach the village."
        dialog "Follow the road north."
    option "Nothing"
        description "Finish the conversation."
        print "Goodbye."
    cancel
        print "No choice was made."
end
```

`description` is optional, immediately follows an option label, and accepts an
ordinary expression, including interpolation. Existing prompt syntax works
without edits. Choices preserve their existing numeric branch indices; Cancel
or Escape returns the existing boolean `false` cancellation value. Script
retirement still cancels the invocation without running its cancel branch.

Titles and portraits use the same defaults as direct menus: the interaction's
leader, then entity name for a root title; the leader's portrait if available.
Untitled child pages add no duplicate breadcrumb. A dialogue or prompt inside a
persistent menu inherits its presentation, then restores its parent when closed.
Names refer to portraits already loaded by the existing renderer.

Bodies and descriptions are plain text and preserve newlines. Direct menu
choices expose button semantics and can receive Tab focus. Arrow keys select
options, Enter/Space confirm, and Escape goes Back. Mouse, PlayerInput, and
existing gamepad action routing use the same controls. Gameplay movement is
consumed while an interaction owns input. The script key handler runs before the
game's general input-blocking listener so reaction dialogue remains operable
while engine controls are disabled.

Requests continue to queue. Cancelling a queued request leaves the active page
and subsequent requests intact. Closing a one-time page preserves its parent
menu. Leaving Test, reset, retriggering the same event, or scope retirement cancels the
relevant script continuation and releases owned pages. Preexisting named menus
are preserved underneath the interaction.

Text input preserves exact submitted whitespace and stores `false` when
cancelled. See `BAStard-player-text-input.md`. Battle decision
handlers still cannot display dialogue; existing permitted battle reaction
handlers use the new presentation without changing their event contracts.
Settings remains on the compatibility path.

## Host interface

`BAStardDialogueAdapter(document, menuAdapter)` accepts a BAStardMenuAdapter.
Without it, standalone hosts can retain the legacy dialogue presentation.
`present(message, labels, input, data, descriptions)` receives interaction data
and optional per-choice descriptions. The bridge supplies entity/leader data.
The runtime dialogue service's `present(message, labels, descriptions)` signature
is backward compatible with hosts that ignore the third argument.

`inputLocked` still reports any active dialogue interaction. `modalInputLocked`
distinguishes text-entry/legacy modals for pointer and keyboard routing. Menu
pages remain clickable while unrelated gameplay controls are blocked.

Temporary portraits are available through `play portrait`; see
`BAStard-portrait-playback.md`. Moving text input into Menu, removing the named
menu repository and generated merchant-stock menus remain later integrations.
Atomic inventory buying and selling are documented in
[BAStard commerce](BAStard-commerce.md).
