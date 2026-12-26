# Music preview priority

Apply over the previous map music update, in the directory containing editor.html.

Playing an audio preview in Sounds → Music pauses the editor's map music without
resetting its playback position. Pausing, ending, closing, or replacing that
preview resumes the map track only if editor music is enabled and Test is inactive.
Preview errors also release the map music. Sound Effects previews retain their
previous behavior.

The real-browser map music suite passes, including playback-position preservation,
preview pause and natural end, the disabled Settings toggle, changing the selected
preview, leaving Sounds, and the existing Test iframe handoff.

Run with Playwright and Chromium:

```sh
node --test tests/suites/Editor/mapMusicBrowser.cjs
```
