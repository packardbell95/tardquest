# BAStard code editor

Extract this update into the project root after the definition-defaults update.
It replaces the plain script fields in both the entity definition editor and
the placed-instance editor with independently configurable code editors.

## Editing

- Line numbers stay aligned with the code while scrolling.
- Highlighting covers keywords, names, numbers, strings, comments, references,
  operators, and interpolation. Incomplete source remains editable and colored.
- Syntax themes, font family, and font size are configured independently.
  TardQuest Settings exposes Noctis, Light, High Contrast, and fourteen
  additional palettes, plus DejaVu Sans Mono, SmileBASIC, and 10–24 px sizes
  (14 px by default). Settings also controls keyword completion.
  Components embedded outside TardQuest can set these options individually.
- Type the beginning of a keyword to show suggestions. Up/Down selects an
  option, Tab or Enter accepts it, and Escape dismisses the list. Clicking a
  candidate also accepts it. Completion does not appear inside ordinary string
  text or comments, or while an IME composition is in progress.
- Without a suggestion popup, Tab inserts four spaces or indents selected
  lines. Shift+Tab removes indentation. Press Escape, then Tab to move keyboard
  focus out of the editor.
- Native textarea selection, clipboard, and browser editing remain available.
  Programmatic edits prefer the browser's native insertion operation to retain
  undo history, with `setRangeText` as a fallback.
- Each field has its own diagnostics. Click an error to focus the source,
  select the compiler's range, and scroll it into view. An end-of-file error
  uses a visible caret marker. Errors without a source position can focus the
  field but cannot identify a precise range.

For inherited errors, the instance editor opens the original definition code
read-only and highlights the error there. The instance override remains empty.
Edit the definition itself to correct the default source.

The existing compiler currently returns the first compilation error in the
combined Common/events program. The editor routes that error to its section;
it does not claim that later sections are error-free. Fixing it reveals any
subsequent errors.

## Font and themes

The default font is `DejaVuSansMono`, falling back to `monospace`.
Select SmileBASIC to use `fonts/smilebasic.woff`, falling back to
`DejaVuSansMono` and then `monospace`. Both fonts are loaded locally through
`@font-face`; no remote fonts are used. Neither WOFF file was included in the
November 9 source ZIP, so these paths are referenced without embedding fonts.
Make sure both files exist in `fonts/` in the deployed project.

TardQuest saves these options separately from world data using browser storage:
`tardquest.editor.bastard.theme`, `tardquest.editor.bastard.font`, and
`tardquest.editor.bastard.fontSize`. Changing an option updates the Settings
preview and all active BAStard editors, including read-only diagnostic editors.
The size selector is immediately beside the font dropdown and has an accessible
name but no visible label. Changing the size scales line height proportionally,
keeping code, line numbers, and diagnostics aligned.
Newly created editors receive the same preferences.

Theme colors are CSS custom properties scoped to each editor. Noctis is
now the default, alongside Light and High Contrast. The other bundled palettes
are `monokai`, `cobalt`, `doki`, `deepdark-material`, `matrix`, `tiny-light`,
`amethyst`, `hello-kitty`, `solarized-light`, `gruvbox-light`,
`eclipse-classic`, `turbo-cpp`, `ansi`, and `hot-dog-stand`. The Dark option was
removed in favor of Noctis; there is no migration for old saved preferences.
These are original palettes inspired by the named aesthetics, rather than
exact copies of third-party IDE themes.

Custom themes can define the same variables under their own `data-theme`
selector:

```css
.bastard-code-editor[data-theme="custom"] {
    --bce-background: #191a24;
    --bce-foreground: #f0eafa;
    --bce-keyword: #cab0ff;
    --bce-string: #b9e99d;
}
```

Other color variables are `muted`, `number`, `reference`, `comment`, `operator`,
`border`, `error`, `error-background`, and `selection`, each prefixed `--bce-`.
Font size scales through the root's `--bce-font-size` custom property; the
textarea, highlighted overlay, and line numbers inherit it. The line-height
ratio is constant. `data-font="smilebasic"`
selects the SmileBASIC font. The font does not affect the rest of the UI.

For editor-wide initial defaults, set `Editor.codeEditorOptions` before
`Editor.initialize()`:

```javascript
Editor.codeEditorOptions = {
    theme: "noctis",
    font: "dejavu",
    fontSize: 14,
    autocomplete: true,
};
```

In the main editor, Settings stores the preferences across reloads in
`localStorage`; they are not saved into world data. Individual standalone
components may still receive different appearance options through `attach()`.

## Reuse

Load `assets/editor/code-editor.css` and
`scripts/editor/BAStardCodeEditor.js`. The component has no runtime dependency
on Prism or another editing library; the referenced Prism Code Editor inspired
the textarea/overlay approach. The standalone component does not require the
game or compiler globals. Compiler validation is supplied by its host.

Start with an ordinary labeled textarea already attached to the document:

```html
<label for="customScript">Script</label>
<textarea id="customScript"></textarea>
```

```javascript
const input = document.getElementById("customScript");
const editor = BAStardCodeEditor.attach(input, {
    theme: "noctis",
    font: "dejavu",
    fontSize: 14,
    autocomplete: true,
});

input.addEventListener("input", () => {
    saveScript(input.value);
});

editor.value = 'print "Hello"';
editor.setTheme("light");
editor.setFont("smilebasic");
editor.setFontSize(18);
editor.setAutocomplete(false);
```

`attach` returns the existing component if that textarea is already enhanced.
IDs for suggestion lists are unique across instances. The original textarea
keeps its ID and ordinary input events, allowing existing forms and persistence
handlers to work. Use `editor.value` for programmatic changes to update the
overlay; assigning it does not emit an input event. If existing code assigns
`input.value`, call `editor.render()` afterward.

Supported options:

| Option | Default | Meaning |
| --- | --- | --- |
| `theme` | `"noctis"` | Built-in or custom syntax palette |
| `font` | `"dejavu"` | `"dejavu"` or `"smilebasic"` |
| `fontSize` | `14` | Pixel size, from 10 to 24 |
| `colors` | `{}` | Per-instance overrides keyed by color variable suffix |
| `autocomplete` | `true` | Enable keyword suggestions |
| `keywords` | Supported BAStard keywords | Replace the candidate list |
| `readOnly` | Textarea's current setting | Disable editing and completion |

For example, `colors: { keyword: "#ffff80" }` sets `--bce-keyword` on this
component. Inline color overrides persist when switching the base theme.

## Diagnostics API

Pass compiler-style source ranges using zero-based UTF-16 offsets, with `end`
exclusive. A line/column fallback accepts one-based values.

```javascript
editor.setDiagnostics([{
    message: "Expected 'to'.",
    source: { start: 10, end: 11, line: 1, column: 11 },
}]);

editor.setDiagnostics([], "Script compiles successfully.");
```

Optional `sourceText` carries the original source when newline normalization
could affect offsets. `external: true` plus `sourceText` opens a separate
read-only source editor when clicked. Diagnostic strings and source text use
text nodes, not HTML insertion.

`editor.reveal(diagnostic)` performs the same navigation as clicking its error.
`editor.destroy()` removes the generated UI and its event listeners/resize
observer and restores the original textarea. Definition editor rebuilds call
this cleanup automatically.

The compiler now accepts optional `sourceNames.functions` and
`sourceNames.handlers[eventName]` labels. The program cache supplies these so
errors retain the source identity of inherited code. This changes diagnostic
labels, not the BAStard grammar or serialized script schema.

## Validation and scope

96 tests passed: the existing 83 runtime/storage/event tests, six editor/source
mapping tests, and a Chromium browser suite with six interaction subtests.
Browser coverage runs against `editor.html`, including independent instances,
completion and undo, per-instance configuration, diagnostic selection and
scrolling, safe text rendering, cleanup, and inherited-source navigation.
The actual definition editor was also visually inspected. Firefox and Safari
were not tested in this environment.

Run the dependency-free tests with Node:

```sh
node --test tests/suites/BAStard/*Tests.cjs
```

The browser suite skips if Playwright is unavailable. When Playwright is
installed, use its Chromium installation, or set `BASTARD_BROWSER_EXECUTABLE`
to a local Chromium executable. Optional `BASTARD_EDITOR_SCREENSHOT` writes a
screenshot to the supplied path. Browser testing dependencies are not required
by the game and are not included in this update.

This is a small script editor: highlighting rebuilds after edits, and there is
no document virtualization, folding, search/replace UI, or semantic completion
for variables/functions. Keyword completion deliberately excludes deferred
BAStard commands.
