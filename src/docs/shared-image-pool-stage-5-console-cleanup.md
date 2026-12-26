# Stage 5 editor console cleanup

This update applies on top of Shared Image Pool Stage 5.

- Removed the obsolete self-linking Sprites workflow hint. Its layout observer,
  visibility toggle and unused CSS selectors were removed as well.
- Escaped the hyphen in the definition-ID input's HTML pattern so it compiles
  under browsers using the Unicode `v` regular-expression flag. ID validation
  still permits letters, numbers, underscores and hyphens.
- The editor's `Web437_IBM_CGAthin` face now uses a locally installed face
  when available, otherwise falling back to monospace. The downloadable WOFF
  URL previously pointed to a file missing from the editor's asset directory.
  No fonts are bundled or moved by this patch.
- Updated cache versions for the changed editor script and stylesheet.

## Verification

Run:

```sh
node --test tests/suites/Editor/stageFiveConsoleCleanup.cjs \
    tests/suites/Editor/spriteFrameAuthoringStage5.cjs \
    tests/suites/Editor/editorAppearancePreferences.cjs \
    tests/suites/Editor/imagePoolWorkspace.cjs
```

The wider `definitionCreation.cjs` suite still contains two unrelated failures
that reproduce against the unmodified Stage 5 source.
