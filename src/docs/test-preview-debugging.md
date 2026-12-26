# Test preview debugging

Entering Test starts a fresh game from the current authored world and map.
Edits and runtime gameplay stay independent; returning to Test starts another
fresh snapshot.

The complete game is centered in the left pane and scales uniformly to fit.
Each new preview receives keyboard focus as soon as it is ready. Click the
dark preview pane, or focus it with Tab, to return keyboard input to the game.
Clicking game controls works normally. Loading and failed previews do not
take focus.

NPC Belief Map and BAStard Output share the right sidebar. Collapse the Belief
Map to give output more room. NPC details and output scroll independently.

The Belief Map inspects active, alive non-player entities. Choose an NPC to see
its remembered terrain, hazards, route, goal and last blocked attempt, with
movement and spawner details in the diagnostic grid below. Revision, unknown
cell count, unknown-terrain policy, navigation and movement fields are separate
values. Active sequences and input locks appear under **Runtime (global)**
because they describe the game session. Short fields share four label/value
columns when space permits; longer values span the row. An NPC without belief
data shows its status message without a diagnostic table. Loading, no eligible
NPCs, missing belief data and preview errors have separate status messages.
The selected NPC stays selected while it remains eligible on the current map.

The footer reports the running player's coordinates, including after scripted
movement and map transitions. Collapsing the Belief Map pauses NPC inspection
while player tracking continues. Runtime map changes do not select a different
authored map in the editor.

BAStard Output keeps its last 100 entries, with messages limited to 2,000
characters. Each entry has an accessible severity dot, owner/event/code
metadata, a local timestamp, and a separate multiline message. The message
code comes first, followed by the owner and event, for example
`[SCRIPT_LOG] Crossroads: @labSign_1 / touch`. Severity tooltips name the level;
owner and event tooltips identify who logged the entry and what happened.
Hovering a timestamp shows the full date and time. Script
text displays literally. An empty log is blank; Clear empties its history.

In **Settings → BAStard Output → Display Order**, choose **Newest First** (the
default) or **Newest Last**. Changing order rearranges the retained entries
and moves to the newest edge. Incoming entries follow that edge only while
already near it; scrolling into older history preserves the visible entry.
The preference persists locally as `tardquest.editor.bastard.outputOrder` and
is separate from authored world data. Fresh Test sessions still clear output.

**Timestamp Format** lists 12-hour time first, followed by 24-hour time. Without
a saved preference, the editor uses the locale's clock convention, falling
back to 12-hour time if locale detection is unavailable. A 12-hour clock omits
the hour's leading zero, such as `9:00:00 PM`; 24-hour time uses `HH:mm:ss`.
The preference persists as
`tardquest.editor.bastard.timeFormat`. Switching clocks reformats retained
timestamps without changing when entries were received or moving the reader
away from an older entry.

NPC snapshots, player positions and game dimensions use the preview message
protocol, with source, origin, session and payload validation. Knowledge
snapshots include a validated `diagnostics` object with numeric/null belief
and movement fields, route and obstruction data, and structured global
sequence/task and input-lock arrays. The editor builds its grid from those
fields; optional legacy `details` text is retained for compatibility.
Unchanged snapshots are suppressed. Leaving Test unloads the game and disconnects the
preview's resize observer and runtime debug heartbeat.
