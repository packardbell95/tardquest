# BAStard definition defaults and instance overrides

Apply this update over the project with the previous automatic-event update
installed. Extract the ZIP into the project root, preserving its paths.

## Authoring

Select an entity under Definitions. Its editor now includes a BAStard scripts
section with Common functions, Touch, Movement Destination, Before Move, After
Move, and Enter. Changes are stored in memory
as each field is edited, with compilation diagnostics shown below the fields.
Switch to Test to apply changes using the existing preview flow.

Placed instances retain their own fields for all of those script sections.
They contain only the authored overrides; inherited source is not copied into
the instance or serialized there.

Each section resolves independently:

| Instance source | Effective source |
| --- | --- |
| Missing, blank, or comment-only | Corresponding definition section |
| Code | Instance section replaces the definition section |
| Invalid code | Report an error; do not fall back |

Common functions resolve as an entire section. Functions are not merged by
name. An overridden event can call definition helpers when Common is empty.
Conversely, inherited events use the instance's Common section when supplied.
That replacement must provide all helpers needed by the effective events.

Use an explicit `return` to override a default event with no action. This still
registers the callback: a Touch script containing `return` still blocks normal
entry. This update does not add an explicit way to unregister a definition's
Touch callback on one instance. An Enter-only definition remains walk-through.

If neither level provides executable event code, that callback is absent.
Common and the resolved events compile as one program; a compilation failure
prevents its callbacks from registering. Definition diagnostics check the
definition's standalone program, while instance diagnostics check its resolved
program. A defective definition event that is replaced by a valid instance
override does not invalidate that instance's program.

## Example

Definition Common functions:

```text
function greeting
    return "Welcome"
end
```

Definition Touch:

```text
increment visits
print "{{ greeting }}, {{ @player name }}. Visit {{ visits }}."
```

Leave the instance fields empty to use this behavior. Each placed entity has
its own `visits` variable even though it uses the same definition source.

For one special instance, put this in its Touch field:

```text
print "{{ greeting }}. The captain is expecting you."
```

Leave its Common field empty to retain the definition's `greeting` helper.
Clear the Touch override to restore the default event.

## Implementation and validation

Definition source already used the same serialized script structure as
instances, so no schema migration is needed. World script lookup and bulk
compilation now pass the entity definition to the program cache for map
placements. The cache resolves sources and detects changes to both levels.
The existing live event bridge registers callbacks from the resolved program.

Definition scripts execute with the placed entity as owner. Variables remain
independent per instance, and preview updates preserve existing state. This
change does not introduce inheritance for definition variables, party-member
scripts, or other object data.

Validation: all 83 runtime, storage, and event tests passed, including default
helpers, separate instance state, independent overrides, comment handling,
invalid source, cache refresh, serialization, and editor input persistence.
The movement and preview integration tests use the actual game functions in
a VM with host stubs. No visual browser test was performed.

```sh
node --test tests/suites/BAStard/allTests.cjs \
    tests/suites/BAStard/storageTests.cjs \
    tests/suites/BAStard/eventTests.cjs
```
