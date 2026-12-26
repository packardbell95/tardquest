"use strict";

function Editor_mediaDefinitions() {
    for (const type of ["soundEffect", "viewportOverlay"]) {
        test(`Creates and renders a ${type} definition`, () => {
            const $editor = document.createElement("div");
            $editor.id = "definitionEditor";
            document.body.appendChild($editor);

            Editor.world = World;
            Editor.definitionEditing.type = type;
            const definition = Editor.createDefinitionDefaults(
                `${type}-test`,
                `Test ${type}`
            );
            Assert.equals("", definition.src);
            Assert.isTrue(Editor.setDefinition(definition));

            Editor.definitionEditing.selectedIds[type] = definition.id;
            Editor.updateDefinitionEditor();

            Assert.notNull($editor.querySelector(".definition-media-preview"));
            Assert.equals(
                type === "soundEffect" ? "Audio File" : "WebM Overlay",
                $editor.querySelectorAll("legend")[1].textContent
            );

            Editor.removeDefinition(definition.id);
            $editor.remove();
        });
    }

    test("Accepts audio files only for sound effects", () => {
        const audio = new File(["test"], "effect.ogg", {
            type: "audio/ogg",
        });
        const video = new File(["test"], "overlay.webm", {
            type: "video/webm",
        });

        Assert.isTrue(Editor.mediaDefinitionFileIsValid("soundEffect", audio));
        Assert.isFalse(Editor.mediaDefinitionFileIsValid("soundEffect", video));
        Assert.isTrue(Editor.mediaDefinitionFileIsValid(
            "viewportOverlay",
            video
        ));
        Assert.isFalse(Editor.mediaDefinitionFileIsValid(
            "viewportOverlay",
            audio
        ));
    });

    Editor.definitionEditing.type = "entity";
}
