# BAStard battle planning: first integration

Party Member definitions now expose **Common functions** and **Battle plan**
under Definitions. The Battle plan source is stored as `scripts.events.battlePlan`.
Definitions provide defaults; an assignment's existing `scripts` data can
independently override Common and battlePlan. Blank or comment-only overrides
inherit; `return false` explicitly waits. Assignment editing is available in the
Map inspector; see [BAStard-party-overrides.md](BAStard-party-overrides.md).

Assign party members to a placed entity in the Map inspector. In Test, those
assignments now create real PartyMemberBuilder actors. Encounters are explicitly
started by `start battle` in that entity's Touch or Enter script. A party alone
registers no callback and starts no fight. See
[Explicit battle starts](BAStard-start-battle.md).

The battle system invokes each living enemy member's battlePlan once when
queuing its turn. A script inspects the current battle and returns an attack
action or `false`. It does not execute an attack. The engine validates the
result and queues it. Invalid source, invalid results, missing handlers, and
unavailable attacks produce no attack; applicable diagnostics appear in the
preview output. There is no authored fallback to a random attack.

The old factory-created game's actors retain their existing behavior. Player
party actions remain controlled by the existing UI.

## Helpers

These queries are available only within battlePlan and Common functions called
by battlePlan. Indexes are zero-based; both rosters include dead members.

| Syntax | Result |
| --- | --- |
| `battle actor` | Planning member reference |
| `battle member count "allies"` | Actor's own party roster length |
| `battle member count "opponents"` | Opposing party roster length |
| `battle member at "allies" index` | Member reference or false |
| `battle member at "opponents" index` | Member reference or false |
| `member id reference` | Assignment ID, or runtime ID as text |
| `member name reference` | Name or false |
| `member hp reference` | Current HP or false |
| `member max hp reference` | Effective maximum HP or false |
| `member alive reference` | Whether the member is alive |
| `attack reference` | Legal attack action reference or false; for example, `return attack target` |

Only `"allies"` and `"opponents"` are valid side strings. Negative indexes
are errors; indexes beyond a roster return false. Queries accept member
references, not map entity references such as `@guard_1`. A Map Entity can
contain several distinct combatants.

Member facts are read-only. Action references are valid for the current
planning invocation only. Store counters or authored IDs as persistent state;
request a fresh action each turn. Sound, music, and sprite commands remain
forbidden in decision handlers, including through Common functions.

## Example: attack the first living opponent

Paste this into a Party Member definition's **Battle plan** field:

```text
set count to battle member count "opponents"
set index to 0
loop count times
    set chosenTarget to battle member at "opponents" index
    if member alive chosenTarget then
        return attack chosenTarget
    end
    increment index by 1
end
return false
```

The loop obeys the engine's iteration ceiling. If the actor cannot attack or
its first living target is unavailable, this plan waits.

## Example: attack the opponent with the lowest HP

```text
set selected to false
set lowestHp to 0
set index to 0
set count to battle member count "opponents"
loop count times
    set candidate to battle member at "opponents" index
    if member alive candidate then
        set candidateHp to member hp candidate
        if not selected then
            set selected to candidate
            set lowestHp to candidateHp
        else if candidateHp is less than lowestHp then
            set selected to candidate
            set lowestHp to candidateHp
        end
    end
    increment index by 1
end
return attack selected
```

## State and lifecycle

Each authored party assignment has its own variable scope. Ordinary variables
and combat HP survive preview Apply and map revisits within the same preview
session. Temporary variables clear when their map scope unloads; Reset clears
both state and HP. Definition stat edits refresh effective base stats on Apply,
clamping current HP to the new maximum. Fully defeated parties remain retired
until Reset. Persistent member state and combat state are included in game
save files when no battle is active.

Planning runs once per queued member turn, so the current queue does not
speculatively repeat state changes. Attack legality is checked before constructing
an action and again when accepting it. The existing engine handles execution,
damage, and retargeting a target that dies before an attack executes. Waiting
is consumed without requiring an animation callback.

## Verification and next step

The focused core, registry, storage, audio, code editor, battle, movement,
and map-music suites pass 115 checks, including Chromium checks of the actual
party editor, preview actors, touch encounter dispatch, and battle queue. The
browser battle check suppresses the encounter presentation; a full animated
combat playthrough remains a manual check. The legacy eventTests.cjs suite
contains known obsolete checkbox/DOM assertions and is not part of this gate.

Healing item actions and effect estimates are now implemented in
[BAStard-battle-items.md](BAStard-battle-items.md). Member selection and type
filters are documented in
[BAStard-battle-selection.md](BAStard-battle-selection.md).
