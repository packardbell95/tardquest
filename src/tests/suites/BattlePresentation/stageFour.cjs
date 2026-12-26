"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ZipArchive = require("../../../scripts/TardQuestZipArchive.js");
const WorldPackage = require("../../../scripts/TardQuestWorldPackage.js");
const Schema = require("../../../scripts/BattlePresentationSchema.js");
const fixture = require("../../helpers/movementFixture.cjs");

const root = path.resolve(__dirname, "../../..");
const labPath = path.join(
    root, "examples/battle-presentation-stage-2-lab.tqworld"
);

test("example stat-allocation presentation uses packaged World assets",
    async () => {
        const archive = await ZipArchive.open(
            new Blob([fs.readFileSync(labPath)])
        );
        const data = JSON.parse(await archive.text("world.json"));
        const { world } = fixture();
        assert.equal(world.fromData(data), true, world.lastLoadError);
        const presentationId =
            world.battlePresentationDefaults.statAllocationId;
        assert.equal(presentationId, "presentation-rat-chomp");
        const presentation = world.getBattlePresentationDefinition(
            presentationId
        );
        assert.equal(presentation.impactEvent, "chomped");
        const overlay = world.getViewportOverlayDefinition(
            presentation.overlayId
        );
        assert.ok(overlay.cues.some(cue => cue.event === "chomped"));
        assert.ok(archive.has(overlay.src));

        assert.equal(world.renameBattlePresentationDefinition(
            presentationId, "post-stats-example"
        ), true);
        assert.equal(world.battlePresentationDefaults.statAllocationId,
            "post-stats-example");
        assert.equal(world.removeBattlePresentationDefinition(
            "post-stats-example"
        ), false);
        assert.equal(world.fromData(world.toData()), true,
            world.lastLoadError);
    });

test("stat allocation supports an optional but validated default", () => {
    const defaults = Schema.normalizeDefaults();
    assert.equal(defaults.statAllocationId, null);
    assert.equal(Schema.normalizeDefaults({
        statAllocationId: "my-custom-effect",
    }).statAllocationId, "my-custom-effect");
    assert.throws(() => Schema.normalizeDefaults({
        statAllocationId: "invalid reference!",
    }), /valid ID/);
    assert.throws(() => Schema.normalizeDefaults({
        ratConsumptionId: "hardcoded",
    }), /Invalid World battle presentation defaults/);
});

test("the editor exposes stat allocation as an authored default", () => {
    const source = fs.readFileSync(path.join(
        root, "scripts/editor/EditorBattlePresentations.js"
    ), "utf8");
    assert.match(source, /statAllocationId: "Stat Allocation"/);
    assert.match(source, /BattlePresentationSchema\.defaults/);
});

test("game inline scripts still parse after legacy player removal", () => {
    const html = fs.readFileSync(path.join(root, "game.html"), "utf8");
    const expression = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
    let index = 0;
    for (const match of html.matchAll(expression)) {
        if (/\bsrc\s*=/.test(match[1])) {
            continue;
        }
        new vm.Script(match[2], { filename: `inline-${++index}.js` });
    }
    assert.ok(index > 0);
});
