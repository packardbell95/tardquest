"use strict";

function Editor_inventoryDefinitions() {
    const getControl = ($editor, label) => {
        const $label = [...$editor.querySelectorAll("label")].find($entry => {
            const $caption = $entry.querySelector(
                ":scope > .editor-control-label"
            );
            const caption = $caption?.textContent ??
                $entry.childNodes[0]?.textContent;
            return caption?.trim() === label;
        });

        return $label?.querySelector("input, textarea, select") ?? null;
    };

    const openDefinition = (type, definition) => {
        const $editor = document.createElement("div");
        $editor.id = "definitionEditor";
        document.body.appendChild($editor);

        Editor.world = World;
        Editor.definitionEditing.type = type;
        Editor.definitionEditing.selectedIds[type] = definition.id;
        Editor.setDefinition(definition);
        Editor.updateDefinitionEditor();

        return $editor;
    };

    const closeDefinition = (type, id, $editor) => {
        const remove = {
            item: "removeItemDefinition",
            weapon: "removeWeaponDefinition",
            armor: "removeArmorDefinition",
            ring: "removeRingDefinition",
        }[type];
        World[remove](id);
        $editor.remove();
    };

    test("Renders and saves every item metadata field", () => {
        const item = {
            ...Editor.createInventoryDefinitionDefaults(
                "editorItem",
                "EDITOR ITEM"
            ),
            article: "an",
            description: "An item edited by a test.",
            weight: 2,
            price: 12,
        };
        const $editor = openDefinition("item", item);

        Assert.equals("an", getControl($editor, "Article").value);
        Assert.equals(
            "An item edited by a test.",
            getControl($editor, "Description").value
        );
        Assert.isNull(getControl($editor, "Merchant Stock Chance"));
        Assert.isNull(getControl($editor, "Chest Drop Chance"));
        Assert.equals("2", getControl($editor, "Weight").value);

        const $price = getControl($editor, "Base Price");
        $price.value = "19";
        $price.dispatchEvent(new Event("change"));
        Assert.equals(19, World.getItemDefinition("editorItem").price);

        closeDefinition("item", "editorItem", $editor);
    });

    test("Renames item IDs from the identity editor", () => {
        const item = Editor.createInventoryDefinitionDefaults(
            "oldItemId",
            "RENAMABLE ITEM"
        );
        const $editor = openDefinition("item", item);
        const $id = getControl($editor, "ID");

        Assert.isFalse($id.readOnly);
        Assert.equals("[A-Za-z0-9_-]+", $id.pattern);
        $id.value = "newItemId";
        $id.dispatchEvent(new Event("change"));

        Assert.isNull(World.getItemDefinition("oldItemId"));
        Assert.notNull(World.getItemDefinition("newItemId"));

        closeDefinition("item", "newItemId", $editor);
    });

    test("Editing C4 preserves and can author its complete enemy policy", () => {
        const item = Editor.createInventoryDefinitionDefaults(
            "brickOfC4",
            "Brick of C4"
        );
        item.usePolicy.contexts = ["exploration", "battle"];
        item.usePolicy.actor.role = "playerCharacter";
        item.usePolicy.target = {
            kind: "member",
            allegiance: "enemy",
            allowSelf: false,
            living: true,
            wounded: false,
            required: false,
        };
        const $editor = openDefinition("item", item);

        Assert.equals("enemy",
            getControl($editor, "Target allegiance").value);
        getControl($editor, "Description").value = "Edited safely.";
        getControl($editor, "Description").dispatchEvent(new Event("change"));

        const saved = World.getItemDefinition("brickOfC4").usePolicy;
        Assert.equals("enemy", saved.target.allegiance);
        Assert.equals("member", saved.target.kind);
        Assert.equals("playerCharacter", saved.actor.role);
        Assert.isFalse(saved.target.required);

        closeDefinition("item", "brickOfC4", $editor);
    });

    test("Renders weapon requirements, damage, and trait modifiers", () => {
        const weapon = {
            ...Editor.createEquipmentDefinitionDefaults(
                "editorWeapon",
                "EDITOR WEAPON"
            ),
            damage: { base: 3, randomMultiplier: 4 },
            maxRandomDamageBonus: 5,
        };
        const $editor = openDefinition("weapon", weapon);
        const legends = [...$editor.querySelectorAll("legend")]
            .map($legend => $legend.textContent);

        Assert.contains("Core Stat Requirements", legends);
        Assert.contains("Damage", legends);
        Assert.contains("Core Trait Modifiers", legends);
        Assert.equals("3", getControl($editor, "Base Damage").value);
        Assert.equals("4", getControl(
            $editor,
            "Random Damage Multiplier"
        ).value);
        Assert.equals("5", getControl(
            $editor,
            "Maximum Random Damage Bonus"
        ).value);

        closeDefinition("weapon", "editorWeapon", $editor);
    });

    test("Renders armor and ring stat modifier controls", () => {
        for (const type of ["armor", "ring"]) {
            const definition = Editor.createEquipmentDefinitionDefaults(
                `editor${type}`,
                `EDITOR ${type.toUpperCase()}`
            );
            const $editor = openDefinition(type, definition);
            const legends = [...$editor.querySelectorAll("legend")]
                .map($legend => $legend.textContent);

            Assert.contains("Core Stat Requirements", legends);
            Assert.contains("Core Stat Modifiers", legends);
            Assert.contains("Core Trait Modifiers", legends);
            Assert.notNull(getControl($editor, "Defense"));
            Assert.notNull(getControl($editor, "Can Equip"));

            closeDefinition(type, definition.id, $editor);
        }
    });
}
