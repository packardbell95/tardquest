# BAStard player text input

The `input` statement now uses the game's existing `#playerTextInput` control:

```text
menu "Profile"
    option "Enter a name"
        input "Your exact name" into playerName
        print "Hello, {{ playerName }}."
    option "Leave"
        close menu
end
```

The prompt text becomes the field placeholder. The script suspends until the
player submits or cancels. Submitted text is preserved exactly, including
leading and trailing whitespace; an empty submission remains an empty string.
Escape and the close button store `false`, preserving the established BAStard
cancellation behavior and overwriting the destination's previous value.

While the text box is open, it owns keyboard and pointer input. A parent menu
remains visible but blurred. After the input box closes and game controls finish
their existing transition, the menu regains focus and its previous selection.
Enter and Escape are consumed by the field so they cannot also activate the
newly restored menu.

`GameControl.closePlayerTextInputBox()` is now a cancellation operation. The
internal `dismissPlayerTextInputBox()` method hides and clears the UI without
invoking a callback, allowing submission and runtime retirement to settle only
once. Submission and cancellation callbacks are cleared before invocation, so
repeated close actions cannot repeat an interaction.

Existing item-input routes can continue to trim text explicitly when their own
contract requires it. BAStard and ordinary player text submission no longer
receive automatic trimming from `GameControl`.

The dialogue adapter retains its standalone text-entry fallback for hosts that
do not provide the game control. The editor preview supplies the existing
player text box as its input presenter.
