"use strict";

function Editor_persuasionDefinitions() {
    const qualityId = "editorReassurance";
    const utteranceId = "editorGrufta";
    const partyMemberId = "editorListener";

    const openDefinition = (type, definition) => {
        const $editor = document.createElement("div");
        $editor.id = "definitionEditor";
        document.body.appendChild($editor);
        Editor.world = World;
        Editor.definitionEditing.type = type;
        Editor.definitionEditing.selectedIds[type] = definition.id;
        Assert.isTrue(Editor.setDefinition(definition));
        Editor.updateDefinitionEditor();
        return $editor;
    };

    const closeDefinition = (type, id, $editor) => {
        Editor.definitionEditing.type = type;
        Editor.removeDefinition(id);
        Editor.clearDefinitionPreviews();
        $editor.remove();
    };

    test("Authors vocabulary quality descriptions", () => {
        Editor.definitionEditing.type = "vocabularyQuality";
        const definition = Editor.createDefinitionDefaults(
            qualityId,
            "Reassurance"
        );
        const $editor = openDefinition("vocabularyQuality", definition);
        const $description = $editor.querySelector(
            "#vocabularyQualityDescription"
        );
        Assert.notNull($description);
        $description.value = "A calming expression.";
        $description.dispatchEvent(new Event("change"));
        Assert.equals(
            "A calming expression.",
            World.getPersuasionQualityDefinition(qualityId).description
        );
        const $identityInputs = $editor.querySelectorAll(
            ".definition-identity input"
        );
        Assert.equals(1, $identityInputs.length);
        const renamedId = "editorComfort";
        $identityInputs[0].value = renamedId;
        $identityInputs[0].dispatchEvent(new Event("change"));
        Assert.isNull(World.getPersuasionQualityDefinition(qualityId));
        Assert.equals(
            "A calming expression.",
            World.getPersuasionQualityDefinition(renamedId).description
        );
        closeDefinition("vocabularyQuality", renamedId, $editor);
    });

    test("Generates utterance weight controls from authored qualities", () => {
        Assert.isTrue(World.setPersuasionQualityDefinition({
            id: qualityId,
        }));
        Editor.definitionEditing.type = "utterance";
        const definition = Editor.createDefinitionDefaults(
            utteranceId,
            "GRUFTA"
        );
        const $editor = openDefinition("utterance", definition);
        const $weight = $editor.querySelector(
            `[data-persuasion-quality-id="${qualityId}"]`
        );
        Assert.notNull($weight);
        $weight.value = "0.8";
        $weight.dispatchEvent(new Event("change"));
        Assert.equals(
            0.8,
            World.getUtteranceDefinition(utteranceId).qualities[qualityId]
        );
        closeDefinition("utterance", utteranceId, $editor);
        World.removePersuasionQualityDefinition(qualityId);
    });

    test("Authors party member dispositions and exposes Persuade scripts", () => {
        Assert.isTrue(World.setPersuasionQualityDefinition({
            id: qualityId,
        }));
        Editor.definitionEditing.type = "partyMember";
        const definition = Editor.createDefinitionDefaults(
            partyMemberId,
            "Listener"
        );
        const $editor = openDefinition("partyMember", definition);
        const $weight = $editor.querySelector(
            `[data-persuasion-quality-id="${qualityId}"]`
        );
        Assert.notNull($weight);
        $weight.value = "-0.4";
        $weight.dispatchEvent(new Event("change"));
        Assert.equals(
            -0.4,
            World.getPartyMemberDefinition(partyMemberId)
                .persuasion.disposition[qualityId]
        );
        Assert.notNull($editor.querySelector("#definitionSource_persuade"));
        Assert.equals("-1", $weight.min);
        Assert.equals("1", $weight.max);
        closeDefinition("partyMember", partyMemberId, $editor);
        World.removePersuasionQualityDefinition(qualityId);
    });
}
