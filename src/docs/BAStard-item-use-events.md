# Item use events

Item definitions expose **Common functions**, **Can Use**, **Use**, and
**After Use** under their BAStard scripts section. Sources survive world
serialization. Common functions are compiled with each event; they do not
automatically execute.

- **Can Use** is an optional, read-only restriction and must explicitly return
  true. It runs in an isolated, bounded evaluation and cannot use command
  helpers.
- **Use** is the primary implementation for items whose effect mode is
  Scripted. It must explicitly return true before the item can commit.
- **After Use** is an optional post-commit response. Failures here do not undo
  the effect or refund an item.

Version 1 worlds are migrated so their former Use response is stored as After
Use.

## After Use example

Configure an item's healing effect and enter this in After Use (replace the
sound ID with an imported sound):

```text
increment uses by 1
print "{{ member name event actor }} healed {{ member name event target }}."
print "Target HP: {{ member hp event target }}. Uses: {{ uses }}."
play sound "heal" at volume 0.7
```

Item scripts can use audio and sprite commands where the event permits command
helpers. For example, `add sprite entity "sparkle"` changes the acting
member's map entity. Sprite changes persist; this does not automatically remove
a sprite after an animation.

## Context and state

| Value | Meaning |
| --- | --- |
| `event itemId` | The used item's definition ID |
| `event actor` | Acting party-member reference |
| `event target` | Target party-member reference; actor when omitted |
| `event entity` | Acting member's map entity |
| `event targetEntity` | Target member's map entity, or false when unavailable |
| `event name` | `"canUse"`, `"use"`, or `"afterUse"` |

The `member id`, `member type`, `member name`, `member hp`, `member max hp`, and
`member alive` queries accept these member references. After Use observes HP
after the effect. Battle roster, selection, and action-building helpers remain
specific to Battle plan.

Unqualified variables belong to the item definition's runtime scope. A `uses`
counter is therefore shared by all uses of that item rather than by each
physical inventory unit. Persistent state is included in game saves; member and
event references are transient, so retain IDs or scalar facts instead.

## Ordering

The coordinator validates actor, target, context, inventory, and Can Use;
reserves stock while an asynchronous Use is pending; applies the built-in effect
or runs scripted Use; consumes on success; then runs After Use. Failed or
cancelled primary effects do not consume the item. Reservations last until
pending response/presentation work settles and release on every exit.

Battle use inserts one engine settlement handoff **after successful consumption
and on-commit reporting, before After Use**. It records actual target HP changes
and awaits `actionResolved` and new `memberDeath` responses. A rejected or failed
item emits one failed-action response and skips After Use. No second Can Use
check or deduction occurs at the handoff. Exploration retains its existing
commit → After Use lifecycle and ignores the battle-only handoff.

If a battle response ends/cancels the encounter, After Use and action completion
presentation are skipped. A committed item still returns `true`, keeps its
effects, and remains consumed. Suspended battle Use/After Use invocations are
cancelled with the encounter; stale callbacks cannot continue scripts or
advance a later action. Battle animation skipping bypasses only video waits;
required After Use dialogue still runs.
