# Map music and editor Settings

Apply this ZIP over the directory containing `editor.html`, after the sound
imports update.

- Settings appears to the right of Test. "Play the current map's music while
  editing" starts enabled for each editor session and changes playback immediately.
- Map → Appearance → Music lists Sounds → Music, plus No music.
- The selected track loops while editing. Switching maps with the same track
  preserves the audio element and its playback position. Different tracks replace
  the current audio; No music stops it.
- Test pauses editor music. The preview game loops its own current map's imported
  track, independently of the editor-only Settings toggle. Leaving Test pauses its
  map music and resumes editor music if enabled. Late preview loading respects the
  currently active editor section.
- Renaming a music definition updates map assignments; deletion clears them.
  Replacement/reload updates playback when the embedded audio changes.
- `musicId` is serialized with each map; older maps default to no music.

Browsers may require a click or keypress before starting audio. Playback retries
on interaction without interrupting an already-playing track.

The preview's existing legacy music system remains disabled in preview mode;
imported map music uses the shared `MapMusicPlayer` instead. This update does not
add battle music selection or BAStard music commands.

Validation: six browser scenarios pass, including same-track continuity, the live
Settings toggle, map serialization, and playback inside the actual Test iframe.
The 20 script-storage checks and four sound-import browser scenarios also pass.

```sh
node --test tests/suites/Editor/mapMusicBrowser.cjs
```

Browser checks require Playwright and Chromium. Set `BASTARD_BROWSER_EXECUTABLE`
for an existing Chromium executable. No new game/editor runtime dependency.
