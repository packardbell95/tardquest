"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const { getEditorBrowser, launchEditorBrowser } = require("../../helpers/editorBrowser.cjs");
const browserType = getEditorBrowser();

test("party configurations drive placement variants and explicit overrides", {
    skip: ! browserType && "Install Playwright to run browser checks.",
}, async context => {
    const root = path.resolve(__dirname, "../../..");
    const server = http.createServer(async (request, response) => {
        const filename = path.resolve(root,
            `.${new URL(request.url, "http://localhost").pathname}`);
        if (! filename.startsWith(root + path.sep)) {
            response.writeHead(403).end();
            return;
        }
        try {
            response.end(await fs.readFile(filename));
        } catch {
            response.writeHead(404).end();
        }
    });
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    context.after(() => {
        server.closeAllConnections();
        return new Promise(resolve => server.close(resolve));
    });
    const browser = await launchEditorBrowser(browserType, context);
    context.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/editor.html`);
    await page.waitForFunction(() => Editor.world?.maps.length > 0);

    const result = await page.evaluate(() => {
        World.clear();
        const region = World.createRegion("Parties");
        const map = World.createMap(region.id, "Parties", 7, 7);
        World.setPartyMemberDefinition({ id: "rat", name: "Rat" });
        World.setPartyMemberDefinition({ id: "mouse", name: "Mouse" });
        World.setItemDefinition({ id: "ration", name: "Ration" });
        World.setWeaponDefinition({ id: "knife", name: "Knife" });
        World.setArmorDefinition({ id: "coat", name: "Coat" });
        World.setRingDefinition({ id: "ruby", name: "Ruby Ring" });
        World.setPartyConfigurationDefinition({
            id: "rats", name: "Rats", variants: [{
                id: "solo", name: "Default", members: [{
                    slotId: "rat_1", definitionId: "rat", overrides: {},
                }],
            }, {
                id: "pack", name: "Rat Pack", members: [{
                    slotId: "rat_1", definitionId: "rat", overrides: {},
                }, {
                    slotId: "rat_2", definitionId: "rat", overrides: {},
                }],
            }],
        });
        World.setEntityDefinition({
            id: "rat_entity", name: "Rat",
            partyConfigurationId: "rats",
        });
        const placement = map.addEntityPlacement("rat_entity", 2, 2, {
            id: "rat_placement", partyVariantId: "pack",
        });
        map.setEntrance(3, 3, 0);
        Editor.currentRegionId = region.id;
        Editor.currentMapId = map.id;
        Editor.mapSelection.x = 2;
        Editor.mapSelection.y = 2;
        Editor.mapSelection.entityPlacementId = placement.id;
        Editor.updateMapEntityInspector();
        Editor.selectDefinitionType("partyConfiguration");
        const created = Editor.createNewDefinition("partyConfiguration");
        Editor.selectDefinition("rats");
        return {
            createdVariants: created.variants.map(variant => variant.name),
            typeGroup: Editor.getDefinitionGroupForType(
                "partyConfiguration"),
        };
    });
    assert.deepEqual(result, {
        createdVariants: ["Default"],
        typeGroup: "entities",
    });
    assert.equal(await page.locator(
        'input[name="definition-type"][value="partyConfiguration"]'
    ).count(), 1);
    assert.match(await page.locator("#definitionEditor").innerText(),
        /Rat Pack/);

    await page.evaluate(() => Editor.updateMapEntityInspector());
    assert.equal(await page.locator("#mapEntityPartyConfiguration")
        .inputValue(), "__inherit__");
    assert.equal(await page.locator(
        "#mapEntityPartyConfiguration option:checked").textContent(),
    "Use Entity Default");
    assert.equal(await page.locator("#mapEntityPartyVariant").inputValue(),
        "pack");
    assert.deepEqual(await page.locator("#mapEntityPartyVariant option")
        .evaluateAll(options => options.map(option => option.value)),
    ["", "solo", "pack"]);
    assert.equal(await page.locator("#mapEntityParty li").count(), 2);
    assert.equal(await page.locator("#mapEntityPartyAdd").isHidden(), true);

    await page.evaluate(() => {
        const definition = structuredClone(
            World.getPartyConfigurationDefinition("rats"));
        definition.variants.reverse();
        World.setPartyConfigurationDefinition(definition);
        Editor.updateMapEntityInspector();
    });
    assert.equal(await page.locator("#mapEntityPartyVariant").inputValue(),
        "pack");
    assert.deepEqual(await page.locator("#mapEntityPartyVariant option")
        .evaluateAll(options => options.map(option => option.value)),
    ["", "pack", "solo"]);
    assert.match(await page.locator("#mapEntityPartyVariant option").first()
        .textContent(), /Default \(Rat Pack\)/);

    await page.evaluate(() => {
        const tab = document.getElementById("tabDefinitions");
        tab.checked = true;
        tab.dispatchEvent(new Event("change", { bubbles: true }));
    });
    const variantInputs = page.getByLabel("Variant ID");
    await variantInputs.first().fill("rat_pack");
    await variantInputs.first().dispatchEvent("change");
    assert.equal(await page.locator("#mapEntityPartyVariant").inputValue(),
        "rat_pack");
    assert.equal(await page.evaluate(() => World.getMap(Editor.currentMapId)
        .getEntityPlacement("rat_placement").partyVariantId), "rat_pack");

    const firstVariant = page.locator(".party-configuration-variant").first();
    assert.equal(await firstVariant.locator(
        ":scope > .editor-control-group").count(), 2);
    assert.match(await firstVariant.locator(":scope > legend").innerText(),
        /Variant: Rat Pack \(Default\)/);
    assert.equal(await firstVariant.locator(
        'input[aria-label="Stable member slot ID"]').count(), 0);
    assert.equal(await firstVariant.getByLabel(
        "Member overrides JSON").count(), 0);
    assert.equal(await firstVariant.getByLabel("Member scripts JSON").count(), 0);
    assert.match(await firstVariant.locator(
        ".party-member-card").first().innerText(), /Leader/);
    assert.equal(await firstVariant.locator(
        ".party-member-definition-control").count(), 2);
    assert.equal(await firstVariant.locator(
        ".party-member-definition-link").count(), 2);
    assert.equal(await firstVariant.locator(
        ".party-member-navigation").count(), 0);
    assert.equal(await firstVariant.locator(
        ".party-member-portrait[data-placeholder=true]").count(), 2);

    const firstCard = firstVariant.locator(".party-member-card").first();
    const firstDisclosure = firstCard.locator(".party-member-disclosure");
    assert.equal(await firstDisclosure.getAttribute("aria-expanded"), "true");
    await firstCard.locator(".party-member-portrait").click();
    await firstCard.locator(".party-member-position").click();
    assert.equal(await firstDisclosure.getAttribute("aria-expanded"), "true");
    await firstDisclosure.click();
    assert.equal(await firstDisclosure.getAttribute("aria-expanded"), "false");
    assert.equal(await firstCard.locator(
        ".party-member-card-body").isHidden(), true);
    await firstDisclosure.focus();
    await page.keyboard.press("Enter");
    assert.equal(await firstDisclosure.getAttribute("aria-expanded"), "true");
    await page.keyboard.press("Space");
    assert.equal(await firstDisclosure.getAttribute("aria-expanded"), "false");
    await firstDisclosure.click();
    await firstCard.locator(".party-member-override-group").filter({
        hasText: /^Statistics/,
    }).locator("summary").click();
    const enduranceRow = firstCard.locator(".party-member-override-row")
        .filter({ hasText: "Endurance" });
    await enduranceRow.getByLabel("Override Endurance").check();
    await enduranceRow.locator('input[type="number"]').fill("0");
    await enduranceRow.locator('input[type="number"]').dispatchEvent("change");
    await firstCard.locator(".party-member-override-group").filter({
        hasText: /^Traits/,
    }).locator("summary").click();
    const canAttackRow = firstCard.locator(".party-member-override-row")
        .filter({ hasText: "Can Attack" });
    await canAttackRow.getByLabel("Override Can Attack").check();
    assert.deepEqual(await page.evaluate(() => {
        const member = World.getPartyConfigurationDefinition("rats")
            .variants.find(variant => variant.id === "rat_pack").members[0];
        return {
            endurance: member.overrides.baseStats.endurance,
            canAttack: member.overrides.traits.canAttack,
        };
    }), { endurance: 0, canAttack: false });

    await firstCard.locator(".party-member-override-group").filter({
        hasText: /^Identity/,
    }).locator("summary").click();
    const nameRow = firstCard.locator(".party-member-override-row")
        .filter({ hasText: "Display Name" });
    await nameRow.getByLabel("Override Display Name").check();
    await nameRow.locator('input[type="text"]').fill("Captain Rat");
    await nameRow.locator('input[type="text"]').dispatchEvent("change");
    assert.match(await firstCard.locator(
        ".party-member-definition-link").getAttribute("aria-label"),
    /Captain Rat/);
    await nameRow.getByLabel("Override Display Name").uncheck();
    assert.match(await firstCard.locator(
        ".party-member-definition-link").getAttribute("aria-label"), /Rat/);

    await firstCard.locator(".party-member-override-group").filter({
        hasText: /^Equipment/,
    }).locator("summary").click();
    const weaponRow = firstCard.locator(".party-member-override-row")
        .filter({ hasText: "Weapon" });
    await weaponRow.getByLabel("Override Weapon").check();
    await weaponRow.locator("select").selectOption("knife");
    assert.equal(await page.evaluate(() => World
        .getPartyConfigurationDefinition("rats").variants[0]
        .members[0].overrides.equipped.weapon), "knife");

    await page.evaluate(() => {
        const source = document.querySelector(
            '[data-slot-id="rat_1"] textarea' +
            '[data-party-script-section="common"]'
        );
        source.value = "function first_slot return 1 end";
        source.dispatchEvent(new Event("input", { bubbles: true }));
    });
    assert.deepEqual(await page.evaluate(() => World
        .getPartyConfigurationDefinition("rats").variants[0].members.map(
            member => member.scripts.common.source
        )), ["function first_slot return 1 end", ""]);
    assert.equal(await page.evaluate(() => {
        const source = document.querySelector(
            '[data-slot-id="rat_1"] textarea' +
            '[data-party-script-section="battlePlan"]'
        );
        source.value = "function broken";
        source.dispatchEvent(new Event("input", { bubbles: true }));
        return source.closest(".entity-script-editor").dataset.error;
    }), "true");
    assert.equal(await page.evaluate(() => {
        const source = document.querySelector(
            '[data-slot-id="rat_1"] textarea' +
            '[data-party-script-section="battlePlan"]'
        );
        source.value = "";
        source.dispatchEvent(new Event("input", { bubbles: true }));
        return source.closest(".entity-script-editor").dataset.error;
    }), "false");

    await page.evaluate(() => {
        const definition = structuredClone(
            World.getPartyConfigurationDefinition("rats"));
        definition.variants[0].members.push({
            slotId: "rat_3", definitionId: "rat", overrides: {},
            scripts: ObjectScripts.create(),
        });
        World.setPartyConfigurationDefinition(definition);
        Editor.updateDefinitionEditor();
    });
    const memberCards = firstVariant.locator(".party-member-card");
    assert.equal(await memberCards.count(), 3);
    assert.equal(await memberCards.nth(1).locator(
        ".party-member-disclosure").getAttribute("aria-expanded"), "false");
    await memberCards.nth(1).locator(
        ".party-member-definition-control select").selectOption("mouse");
    assert.equal(await firstVariant.locator(
        '.party-member-card[data-slot-id="rat_2"] ' +
        ".party-member-disclosure").getAttribute("aria-expanded"), "false");
    await firstVariant.locator(
        '.party-member-card[data-slot-id="rat_2"] ' +
        ".party-member-definition-control select").selectOption("rat");
    await memberCards.nth(0).locator(".party-member-disclosure").click();
    await page.evaluate(() => Editor.updateDefinitionEditor());
    assert.deepEqual(await firstVariant.locator(
        ".party-member-disclosure").evaluateAll(buttons =>
            buttons.map(button => button.getAttribute("aria-expanded"))),
    ["false", "false", "false"]);
    for (const [index, value] of [[1, "7"], [2, "9"]]) {
        const card = memberCards.nth(index);
        if (await card.locator(".party-member-disclosure").getAttribute(
            "aria-expanded") === "false") {
            await card.locator(".party-member-disclosure").click();
        }
        await card.locator(".party-member-override-group").filter({
            hasText: /^Statistics/,
        }).locator("summary").click();
        const row = card.locator(".party-member-override-row")
            .filter({ hasText: "Endurance" });
        await row.getByLabel("Override Endurance").check();
        await row.locator('input[type="number"]').fill(value);
        await row.locator('input[type="number"]').dispatchEvent("change");
    }
    assert.equal(await memberCards.nth(1).locator(
        ".party-member-disclosure").getAttribute("aria-expanded"), "true");
    assert.equal(await memberCards.nth(2).locator(
        ".party-member-disclosure").getAttribute("aria-expanded"), "true");
    assert.deepEqual(await page.evaluate(() => World
        .getPartyConfigurationDefinition("rats").variants[0].members.map(
            member => member.overrides.baseStats?.endurance ?? null)),
    [0, 7, 9]);
    await page.evaluate(() => {
        for (const [slotId, source] of [["rat_2",
            "function second return 2 end"], ["rat_3",
            "function third return 3 end"]]) {
            const editor = document.querySelector(
                `[data-slot-id="${slotId}"] textarea` +
                '[data-party-script-section="common"]'
            );
            editor.value = source;
            editor.dispatchEvent(new Event("input", { bubbles: true }));
        }
    });
    assert.deepEqual(await page.evaluate(() => World
        .getPartyConfigurationDefinition("rats").variants[0].members.map(
            member => member.scripts.common.source)), [
        "function first_slot return 1 end",
        "function second return 2 end",
        "function third return 3 end",
    ]);
    assert.deepEqual(await page.evaluate(() => {
        const loaded = World.fromData(World.toData());
        Editor.updateDefinitionEditor();
        const members = World.getPartyConfigurationDefinition("rats")
            .variants[0].members;
        return {
            loaded,
            slotIds: members.map(member => member.slotId),
            endurance: members.map(member =>
                member.overrides.baseStats?.endurance ?? null),
            scripts: members.map(member => member.scripts.common.source),
        };
    }), {
        loaded: true,
        slotIds: ["rat_1", "rat_2", "rat_3"],
        endurance: [0, 7, 9],
        scripts: ["function first_slot return 1 end",
            "function second return 2 end",
            "function third return 3 end"],
    });

    const secondCard = memberCards.nth(1);
    const secondDefinition = secondCard.locator(
        ".party-member-definition-control select");
    await secondDefinition.selectOption("mouse");
    const refreshedSecond = firstVariant.locator(
        '.party-member-card[data-slot-id="rat_2"]');
    assert.equal(await refreshedSecond.locator(
        ".party-member-disclosure").getAttribute("aria-expanded"), "true");
    assert.equal(await refreshedSecond.locator(
        ".party-member-definition-control select").inputValue(), "mouse");
    await refreshedSecond.locator(".party-member-definition-link").click();
    assert.deepEqual(await page.evaluate(() => ({
        type: Editor.getActiveDefinitionType(),
        id: Editor.getSelectedDefinitionId(),
    })), { type: "partyMember", id: "mouse" });
    await page.evaluate(() => {
        Editor.selectDefinitionType("partyConfiguration");
        Editor.selectDefinition("rats");
        const definition = structuredClone(
            World.getPartyConfigurationDefinition("rats"));
        definition.variants[0].members = definition.variants[0].members
            .slice(0, 2);
        definition.variants[0].members[1].definitionId = "rat";
        World.setPartyConfigurationDefinition(definition);
        Editor.updateDefinitionEditor();
    });

    await firstVariant.locator(".party-variant-inventory summary").click();
    await firstVariant.locator(".party-variant-inventory > label input")
        .check();
    const itemAdd = firstVariant.locator(".party-inventory-category")
        .filter({ hasText: /^Items/ }).locator(".party-inventory-add");
    await itemAdd.locator("select").selectOption("ration");
    await itemAdd.locator('input[type="number"]').fill("2");
    await itemAdd.locator("button").click();
    assert.equal(await firstVariant.locator(
        ".party-variant-inventory").getAttribute("open"), "");
    const itemRow = firstVariant.locator(".party-inventory-category")
        .filter({ hasText: /^Items/ }).locator(".party-inventory-row");
    await itemRow.getByRole("button", { name: "Remove" }).click();
    assert.equal(await itemAdd.locator("select option[value=ration]").count(),
        1);
    await itemAdd.locator("select").selectOption("ration");
    await itemAdd.locator('input[type="number"]').fill("2");
    await itemAdd.locator("button").click();
    for (const [label, id] of [
        ["Weapons", "knife"], ["Armor", "coat"], ["Rings", "ruby"],
    ]) {
        const category = firstVariant.locator(".party-inventory-category")
            .filter({ hasText: new RegExp(`^${label}`) });
        const add = category.locator(".party-inventory-add");
        await add.locator("select").selectOption(id);
        await add.locator('input[type="number"]').fill("2");
        await add.locator("button").click();
        await category.locator(".party-inventory-row")
            .getByRole("button", { name: "Remove" }).click();
        assert.equal(await add.locator(`select option[value=${id}]`).count(), 1);
        await add.locator("select").selectOption(id);
        await add.locator('input[type="number"]').fill("2");
        await add.locator("button").click();
    }
    assert.deepEqual(await page.evaluate(() => World
        .getPartyConfigurationDefinition("rats").variants[0].inventory), {
        bitcoins: 0,
        items: { ration: 2 },
        weapons: { knife: 2 }, armor: { coat: 2 }, rings: { ruby: 2 },
    });

    const originalSlotIds = await page.evaluate(() => World
        .getPartyConfigurationDefinition("rats").variants[0].members.map(
            member => member.slotId
        ));
    await page.locator(".party-configuration-variant").first()
        .locator(".party-member-card").first()
        .locator(".party-member-card-actions button", { hasText: "Down" })
        .click();
    assert.deepEqual(await page.evaluate(() => World
        .getPartyConfigurationDefinition("rats").variants[0].members.map(
            member => member.slotId
        )), originalSlotIds.toReversed());
    assert.equal(await page.locator(".party-configuration-variant").first()
        .locator(
        '.party-member-card[data-slot-id="rat_1"] ' +
        ".party-member-disclosure").getAttribute("aria-expanded"), "false");
    assert.equal(await page.locator(".party-configuration-variant").first()
        .locator(
        '.party-member-card[data-slot-id="rat_2"] ' +
        ".party-member-disclosure").getAttribute("aria-expanded"), "true");
    assert.match(await page.locator(".party-configuration-variant").first()
        .locator(".party-member-card").first().innerText(), /Leader/);

    await page.locator(".party-configuration-variant").first()
        .locator(".party-member-definition-link").first().click();
    assert.deepEqual(await page.evaluate(() => ({
        type: Editor.getActiveDefinitionType(),
        id: Editor.getSelectedDefinitionId(),
    })), { type: "partyMember", id: "rat" });
    await page.evaluate(() => {
        Editor.selectDefinitionType("partyConfiguration");
        Editor.selectDefinition("rats");
    });

    await page.evaluate(() => {
        window.partyConfigurationMessages = [];
        window.alert = message => partyConfigurationMessages.push(
            `alert:${message}`);
    });
    await page.getByLabel("Variant ID").first().fill("solo");
    await page.getByLabel("Variant ID").first().dispatchEvent("change");
    assert.equal(await page.getByLabel("Variant ID").first().inputValue(),
        "rat_pack");
    assert.equal(await page.evaluate(() => World.getMap(Editor.currentMapId)
        .getEntityPlacement("rat_placement").partyVariantId), "rat_pack");

    await page.evaluate(() => {
        const input = document.getElementById("mapEntityOverrideParty");
        input.checked = true;
        input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    const override = await page.evaluate(() => {
        const placement = World.getMap(Editor.currentMapId)
            .getEntityPlacement("rat_placement");
        const shared = World.resolveEffectiveEntityParty(
            World.getMap(Editor.currentMapId), {
                ...placement, overrideParty: false,
            });
        return {
            enabled: placement.overrideParty,
            partyLength: placement.party.length,
            hasIndependentIds: placement.party.every((member, index) =>
                member.id !== shared[index].id),
        };
    });
    assert.deepEqual(override, {
        enabled: true,
        partyLength: 2,
        hasIndependentIds: true,
    });
    assert.equal(await page.locator("#mapEntityPartyAdd").evaluate(
        element => element.hidden), false);

    await page.evaluate(() => {
        const entity = structuredClone(World.getEntityDefinition("rat_entity"));
        entity.maxPartyMembers = 2;
        World.setEntityDefinition(entity);
        World.setPartyConfigurationDefinition({
            id: "fish_school", name: "Fish School", variants: [{
                id: "school", name: "School", members: [],
            }],
        });
        World.setPartyConfigurationDefinition({
            id: "too_many", name: "Too Many", variants: [{
                id: "crowd", name: "Crowd", members: [1, 2, 3].map(
                    number => ({
                        slotId: `rat_${number}`, definitionId: "rat",
                    })
                ),
            }],
        });
        window.confirm = message => {
            partyConfigurationMessages.push(`confirm:${message}`);
            return false;
        };
        Editor.selectDefinitionType("entity");
        Editor.selectDefinition("rat_entity");
    });
    const configurationSelect = page.locator("#definitionEditor label")
        .filter({ hasText: /^Party Configuration/ }).locator("select");
    await configurationSelect.selectOption("fish_school");
    assert.equal(await configurationSelect.inputValue(), "rats");
    assert.deepEqual(await page.evaluate(() => ({
        configurationId: World.getEntityDefinition("rat_entity")
            .partyConfigurationId,
        variantId: World.getMap(Editor.currentMapId)
            .getEntityPlacement("rat_placement").partyVariantId,
    })), { configurationId: "rats", variantId: "rat_pack" });

    await page.evaluate(() => {
        window.confirm = message => {
            partyConfigurationMessages.push(`confirm:${message}`);
            return true;
        };
    });
    await configurationSelect.selectOption("fish_school");
    assert.deepEqual(await page.evaluate(() => {
        const placement = World.getMap(Editor.currentMapId)
            .getEntityPlacement("rat_placement");
        return {
            configurationId: World.getEntityDefinition("rat_entity")
                .partyConfigurationId,
            variantId: placement.partyVariantId,
            overrideParty: placement.overrideParty,
            partyLength: placement.party.length,
            messages: window.partyConfigurationMessages,
        };
    }), {
        configurationId: "fish_school",
        variantId: null,
        overrideParty: true,
        partyLength: 2,
        messages: [
            "alert:The Variant ID could not be changed.",
            "confirm:1 placement variant selection(s) will be reset to " +
                "Default because they do not exist in the new Party " +
                "Configuration. Continue?",
            "confirm:1 placement variant selection(s) will be reset to " +
                "Default because they do not exist in the new Party " +
                "Configuration. Continue?",
            "alert:1 placement variant selection(s) were reset to Default.",
        ],
    });

    await page.locator("#definitionEditor label")
        .filter({ hasText: /^Party Configuration/ }).locator("select")
        .selectOption("too_many");
    assert.equal(await page.locator("#definitionEditor label")
        .filter({ hasText: /^Party Configuration/ }).locator("select")
        .inputValue(),
        "fish_school");
    assert.equal(await page.evaluate(() => World.getEntityDefinition(
        "rat_entity").partyConfigurationId), "fish_school");

    await page.evaluate(() => Editor.updateMapEntityInspector());
    await page.evaluate(() => {
        const change = (id, value) => {
            const control = document.getElementById(id);
            control.value = value;
            control.dispatchEvent(new Event("change", { bubbles: true }));
        };
        change("mapEntityPartyConfiguration", "rats");
        change("mapEntityPartyVariant", "rat_pack");
        change("mapEntityPartyConfiguration", "__none__");
    });
    assert.deepEqual(await page.evaluate(() => {
        const placement = World.getMap(Editor.currentMapId)
            .getEntityPlacement("rat_placement");
        return {
            configuration: placement.partyConfigurationId,
            variant: placement.partyVariantId,
            overrideParty: placement.overrideParty,
            partyLength: placement.party.length,
        };
    }), { configuration: null, variant: null, overrideParty: true,
        partyLength: 2 });
    await page.evaluate(() => {
        const control = document.getElementById(
            "mapEntityPartyConfiguration");
        control.value = "__inherit__";
        control.dispatchEvent(new Event("change", { bubbles: true }));
    });
    assert.equal(await page.evaluate(() => Object.hasOwn(
        World.getMap(Editor.currentMapId).getEntityPlacement("rat_placement"),
        "partyConfigurationId")), false);

    await page.evaluate(() => {
        Editor.mapEditing.entities.selectedDefinitionId = "rat_entity";
        Editor.updateEntityBrushPartyControls();
    });
    await page.evaluate(() => {
        for (const [id, value] of [
            ["entityBrushPartyConfiguration", "rats"],
            ["entityBrushPartyVariant", "rat_pack"],
        ]) {
            const control = document.getElementById(id);
            control.value = value;
            control.dispatchEvent(new Event("change", { bubbles: true }));
        }
    });
    assert.deepEqual(await page.evaluate(() => Editor.mapEditing.brushes
        .primary.value.placement), {
        definitionId: "rat_entity", direction: 0, properties: {},
        variables: {}, scripts: { common: { source: "" }, events: {} },
        partyConfigurationId: "rats", partyVariantId: "rat_pack",
    });

    assert.equal(await page.evaluate(() => {
        const data = World.toData();
        const loaded = World.fromData(data);
        Editor.updateDefinitionEditor();
        Editor.updateMapEntityInspector();
        return loaded;
    }), true);
    assert.equal(await page.locator("#mapEntityPartyVariant").inputValue(), "");
    assert.equal(await page.locator("#mapEntityOverrideParty").isChecked(),
        true);
    assert.equal(await page.locator("#mapEntityParty li").count(), 2);

    assert.deepEqual(await page.evaluate(() => {
        World.setPartyConfigurationDefinition({
            id: "placement_limited", name: "Placement Limited",
            variants: [{
                id: "default", name: "Default", members: [{
                    slotId: "limited_1", definitionId: "rat",
                }],
            }],
        });
        World.setEntityDefinition({
            id: "limited_entity", name: "Limited Entity",
            maxPartyMembers: 1, scripts: {},
        });
        const map = World.getMap(Editor.currentMapId);
        map.addEntityPlacement("limited_entity", 4, 4, {
            id: "limited_placement",
            partyConfigurationId: "placement_limited",
        });
        Editor.selectDefinitionType("partyConfiguration");
        Editor.selectDefinition("placement_limited");
        const changed = structuredClone(
            World.getPartyConfigurationDefinition("placement_limited"));
        changed.variants[0].members.push({
            slotId: "limited_2", definitionId: "mouse",
        });
        return {
            limit: World.getPartyConfigurationMemberLimit(
                "placement_limited"),
            accepted: World.setPartyConfigurationDefinition(changed),
            memberCount: World.getPartyConfigurationDefinition(
                "placement_limited").variants[0].members.length,
        };
    }), { limit: 1, accepted: false, memberCount: 1 });
    const limitedAdd = page.getByRole("button", {
        name: "Add Party Member",
    }).first();
    assert.equal(await limitedAdd.isDisabled(), true);
    assert.match(await limitedAdd.getAttribute("title"), /at most 1/);
    assert.deepEqual(errors, []);
});
