"use strict";

Object.assign(Editor, {
    editorMapMusic: null,
    editorPreferenceKeys: Object.freeze({
        speechSynthesisEnabled:
            "tardquest.editor.speechSynthesisEnabled",
    }),

    initializeEditorMusic() {
        this.editorMapMusic = new MapMusicPlayer();
        const $enabled = document.getElementById("playEditorMapMusic");
        const $speech = document.getElementById(
            "editorSpeechSynthesisEnabled"
        );
        $enabled.checked = true;
        $enabled.addEventListener("change", () => {
            this.synchronizeEditorMusic();
        });
        const savedSpeech = localStorage.getItem(
            this.editorPreferenceKeys.speechSynthesisEnabled
        );
        $speech.checked = savedSpeech === null || savedSpeech === "true";
        $speech.addEventListener("change", () => {
            localStorage.setItem(
                this.editorPreferenceKeys.speechSynthesisEnabled,
                String($speech.checked)
            );
            this.synchronizeEditorMusic();
        });
        document.getElementById("mapMusic").addEventListener("change", event => {
            const gameMap = this.getCurrentMap();
            if (gameMap) {
                gameMap.musicId = event.currentTarget.value || null;
            }
            this.synchronizeEditorMusic();
        });
        document.querySelectorAll('input[name="editor-tab"]')
            .forEach($tab => $tab.addEventListener("change", () => {
                this.synchronizeEditorMusic();
            }));
        for (const eventName of ["pointerdown", "keydown"]) {
            document.addEventListener(eventName, () => {
                this.editorMapMusic.retry();
            });
        }
    },

    updateMapMusicControls() {
        const $select = document.getElementById("mapMusic");
        if (! $select) {
            return;
        }
        const gameMap = this.getCurrentMap();
        $select.replaceChildren(new Option("No music", ""));
        for (const track of this.world.getMusicDefinitions()
            .sort((first, second) => first.name.localeCompare(second.name))) {
            $select.appendChild(new Option(track.name, track.id));
        }
        $select.value = gameMap?.musicId ?? "";
        $select.disabled = ! gameMap;
        this.synchronizeEditorMusic();
    },

    synchronizeEditorMusic() {
        if (! this.editorMapMusic) {
            return;
        }
        const inTest = document.getElementById("tabTest").checked;
        const enabled = document.getElementById("playEditorMapMusic").checked;
        const speechEnabled = document.getElementById(
            "editorSpeechSynthesisEnabled"
        ).checked;
        const $preview = document.querySelector(
            '#soundEditor audio[data-sound-type="music"]'
        );
        const musicPreviewIsPlaying = $preview && ! $preview.paused &&
            ! $preview.ended && ! $preview.error;
        const gameMap = this.getCurrentMap();
        this.editorMapMusic.update(
            gameMap?.musicId,
            this.world.getMusicDefinition(gameMap?.musicId)?.src,
            enabled && ! inTest && ! musicPreviewIsPlaying
        );
        const frame = this.getTestPreviewElements().$frame;
        if (this.testPreview.isRunning && this.testPreview.documentReady &&
            frame?.contentWindow) {
            frame.contentWindow.postMessage(
                EditorPreviewProtocol.createMessage(
                    EditorPreviewProtocol.messageTypes.musicActive,
                    { active: inTest, speechEnabled },
                    null,
                    this.testPreview.sessionId
                ),
                EditorPreviewProtocol.getTargetOrigin()
            );
        }
    },
});
