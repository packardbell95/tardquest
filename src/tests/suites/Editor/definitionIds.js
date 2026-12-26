"use strict";

function Editor_definitionIds() {
    test("Uses the same ID pattern across definition types", () => {
        const $id = document.createElement("input");
        Editor.world = World;

        Editor.definitionEditing.type = "item";
        Editor.configureDefinitionIdInput($id);
        Assert.equals("[A-Za-z0-9_-]+", $id.pattern);

        Editor.definitionEditing.type = "entity";
        Editor.configureDefinitionIdInput($id);
        Assert.equals("[A-Za-z0-9_-]+", $id.pattern);
        Assert.isTrue($id.title.includes("hyphens"));
    });

    for (const definitionType of ["entity", "partyMember"]) {
        test(`Edits an existing ${definitionType} ID`, () => {
            const $editor = document.createElement("div");
            $editor.id = "definitionEditor";
            document.body.appendChild($editor);

            Editor.world = World;
            Editor.definitionEditing.type = definitionType;

            const oldId = `old${definitionType}Id`;
            const newId = `new${definitionType}Id`;
            const definition = Editor.createDefinitionDefaults(
                oldId,
                `Test ${definitionType}`
            );
            Editor.setDefinition(definition);
            Editor.definitionEditing.selectedIds[definitionType] = oldId;
            Editor.updateDefinitionEditor();

            const $id = $editor.querySelector(
                ".definition-identity input"
            );
            Assert.isFalse($id.readOnly);
            Assert.equals("[A-Za-z0-9_-]+", $id.pattern);

            $id.value = newId;
            $id.dispatchEvent(new Event("change"));

            Assert.isNull(Editor.getDefinitionById(oldId));
            Assert.equals(newId, Editor.getDefinitionById(newId).id);

            Editor.removeDefinition(newId);
            $editor.remove();
        });
    }

    test("Creates valid definitions immediately with unique IDs", () => {
        const $editor = document.createElement("div");
        $editor.id = "definitionEditor";
        document.body.appendChild($editor);
        Editor.world = World;

        for (const type of [
            "entity", "partyMember", "item", "weapon", "armor", "ring",
            "vocabularyQuality", "utterance",
        ]) {
            Editor.definitionEditing.type = type;
            Editor.definitionEditing.selectedIds[type] = null;
            const first = Editor.createNewDefinition(type);
            const second = Editor.createNewDefinition(type);
            Assert.notNull(first);
            Assert.notNull(second);
            Assert.isFalse(first.id === second.id);
            if (["item", "weapon", "armor", "ring"].includes(type)) {
                Assert.isTrue(World.isInventoryDefinitionId(first.id));
            } else {
                Assert.isTrue(World.isDefinitionId(first.id));
            }
            Assert.equals(second.id,
                Editor.definitionEditing.selectedIds[type]);
            Editor.removeDefinition(first.id);
            Editor.removeDefinition(second.id);
        }

        Assert.isNull(document.getElementById("definitionDialog"));
        $editor.remove();
    });

    test("Duplicates inventory definitions without overwriting the source", () => {
        const $editor = document.createElement("div");
        $editor.id = "definitionEditor";
        document.body.appendChild($editor);
        Editor.world = World;
        Editor.definitionEditing.type = "weapon";
        const source = Editor.createDefinitionDefaults(
            "testWeapon", "Test Weapon"
        );
        source.description = "Copied metadata";
        Assert.isTrue(Editor.setDefinition(source));
        Editor.definitionEditing.selectedIds.weapon = source.id;

        const duplicate = Editor.duplicateCurrentDefinition();
        Assert.notNull(duplicate);
        Assert.isTrue(World.isInventoryDefinitionId(duplicate.id));
        Assert.equals("Test Weapon Copy", duplicate.name);
        Assert.equals("Copied metadata", duplicate.description);
        Assert.equals("Test Weapon",
            World.getWeaponDefinition(source.id).name);

        Editor.removeDefinition(source.id);
        Editor.removeDefinition(duplicate.id);
        $editor.remove();
    });
}
