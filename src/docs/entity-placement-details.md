# Editable entity placement details

Apply over BAStard-movement-goals.zip in the directory containing editor.html.

The Map entity inspector now edits Name, ID, Tags and Sprite in addition to facing.
Name, tags and sprite overrides are stored in the placement's existing properties
object and survive world serialization. The definition remains unchanged.

- Name initially inherits. Clearing it restores the definition name.
- Tags initially inherit. Enter comma-separated tags to replace the list for this
  instance; an empty list explicitly removes tags for the instance.
- Sprite offers Use definition sprite, No sprite, and imported sprite definitions.
  An explicit instance sprite also takes precedence over the party leader's sprite.
- Use Definition Details clears name, tags and sprite overrides together, retaining
  the placement ID, facing, scripts and other properties.
- Placement IDs are unique within their map. Editable IDs must start with a letter
  or underscore and contain only letters, digits or underscores. Duplicate and
  invalid IDs are rejected.

New placement IDs use entity_1, entity_2, etc. Generated party assignment IDs use
party_member_1, etc. Existing saved IDs are preserved, including older hyphenated
IDs. Rename older placements before referencing them from BAStard.

For a placement named guard_one, another entity's Movement destination can use:

```text
return @guard_one
```

ID changes do not rewrite existing BAStard source references. Update those scripts
when renaming a target. Renaming is an identity change, so the next preview update
creates a new script scope for that placement; its previous preview runtime state
is not transferred to the new ID.

The live browser movement test edits and renames a placement, verifies generated
IDs and serialized overrides, and confirms the instance name, tags and sprite in
Test. The existing 27 storage and image-import tests pass.
