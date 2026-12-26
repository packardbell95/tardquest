# Entity list, script indicator, and inventory UI refinement

This update builds on the Entity Brush and script-source interface update.

## Script indicators

- Entity instance Script Section options always display two dots, in the
  **Instance / Definition** order used by the code editor:
  - `◦◦`: no authored source in either location
  - `•◦`: instance source only
  - `◦•`: definition source only
  - `••`: both sources
- Comment-only sources do not count as authored code.
- Other code-editor workspaces retain their prior single-dot convention.
- The read-only Definition source tab is available only for script sections
  where the definition actually supplies code. It is hidden for sections with
  no inherited source; selecting such a section restores the editable view.
- Entity definition and placement selectors no longer show script indicators.

## Entity lists

- **Definitions → Map Entities** uses an accessible, keyboard-navigable entity
  list with an individual minimap glyph for each definition, showing its
  authored map character, foreground, and background. Other definition types
  keep the original native select control.
- **Maps → Edit → Entities** shows the same glyph beside each entity definition
  in the Brush picker.
- The Entity Brush's definition picker, Find, party configuration, and variant
  settings are hidden for Select, Eraser, and Eyedropper.

## Starting inventory

- **Definitions → Map Entities → Starting inventory** now displays only assigned
  entries. Each entry has a quantity input (minimum **1**) and a **Remove**
  button; zero is not a valid replacement for removal.
- Unassigned definitions can be added through a dropdown with a quantity input
  and an **Add** button, initially 1.
- If no unassigned definitions remain in a category, the entire Add group is
  omitted. Removing an entry makes it available again.
- Bitcoins remain a separate numeric control supporting zero.
- The existing per-placement inventory override semantics are unchanged.

## Verification

Run the non-browser editor regressions with:

```sh
node --test $(find tests/suites/Editor -maxdepth 1 -name '*.cjs' \
    ! -name '*Browser.cjs' | sort)
```

Browser checks still require Playwright, which was not present in the
implementation environment. Updated browser test expectations cover the new
entity picker and Starting Inventory controls.
