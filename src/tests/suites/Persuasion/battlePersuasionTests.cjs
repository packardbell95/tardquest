"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

global.WEAPONS = {};
global.ITEMS = {};
const BattleSystem = require(
    "../../../scripts/engine/Battle/BattleSystem.js"
);

const phrase = [
    { id: "grufta", qualities: { reassurance: 0.8 } },
    { id: "moi", qualities: { reassurance: 0.4 } },
    { id: "klik", qualities: { curiosity: 0.6 } },
];

function encounter(scriptedResult, persuasion = 100) {
    const player = {
        id: "player",
        party: [],
        maxPartyMembers: 6,
        addPartyMember(member) {
            if (this.party.length >= this.maxPartyMembers) {
                return false;
            }
            member.parent = this;
            this.party.push(member);
            return true;
        },
    };
    const enemy = {
        id: "enemy",
        party: [],
        maxPartyMembers: 6,
        addPartyMember: player.addPartyMember,
    };
    const actor = {
        id: 1,
        name: "Speaker",
        parent: player,
        isDead: () => false,
        getEffectiveCoreStat: stat => stat === "persuasion" ? persuasion : 0,
    };
    const target = {
        id: 2,
        name: "Listener",
        parent: enemy,
        persuasion: {
            disposition: { reassurance: 0.75, curiosity: 0.2 },
        },
        battleStatuses: {},
        isDead: () => false,
    };
    player.party = [actor];
    enemy.party = [target];
    let presentation = null;
    Object.assign(BattleSystem, {
        isActive: true,
        playerEntity: player,
        enemyEntity: enemy,
        battleRestrictions: [],
        responseRoster: { player: [actor], enemy: [target] },
        responsePending: 0,
        _responseDeaths: new Set(),
        _endingResponse: false,
        persuadedMembers: { joiningPlayer: [], joiningEnemy: [] },
        battleDepartures: new Map(),
        queuedMoves: [],
        onBattleResponse: null,
        onPersuasionPhrase: null,
        onPersuasionAttempt: async () => scriptedResult,
        onPersuadeEnd: (source, destination, successful, detail) => {
            presentation = { source, destination, successful, detail };
        },
    });
    ++BattleSystem.responseVersion;
    return { player, enemy, actor, target,
        presentation: () => presentation };
}

test("battle queue rejects malformed and duplicate persuasion phrases", () => {
    const game = encounter(null);
    BattleSystem.queuedMoves = [];
    assert.equal(BattleSystem.persuade(
        game.actor, game.target, phrase.slice(0, 2)
    ), false);
    assert.equal(BattleSystem.persuade(game.actor, game.target, [
        phrase[0], phrase[0], phrase[2],
    ]), false);
    assert.equal(BattleSystem.queuedMoves.length, 0);
});

test("join override recruits without running normal resolution", async () => {
    const game = encounter("join", 0);
    assert.equal(await BattleSystem.performPersuade(
        game.actor, game.target, phrase
    ), true);
    assert.deepEqual(game.enemy.party, []);
    assert.deepEqual(BattleSystem.persuadedMembers.joiningPlayer, [game.target]);
    assert.deepEqual(game.target.persuadedBy.utteranceIds,
        ["grufta", "moi", "klik"]);
    assert.equal(game.presentation().detail.override, "join");
    assert.equal(game.presentation().detail.evaluation, null);
});

test("scripted join rejects safely when the destination party is full",
    async () => {
        const game = encounter("join", 0);
        game.player.maxPartyMembers = game.player.party.length;
        await BattleSystem.performPersuade(game.actor, game.target, phrase);

        assert.deepEqual(game.player.party, [game.actor]);
        assert.deepEqual(game.enemy.party, [game.target]);
        assert.deepEqual(BattleSystem.persuadedMembers.joiningPlayer, []);
        assert.equal(game.presentation().successful, false);
        assert.equal(game.presentation().detail.override, "reject");
    });

test("normal join rejects safely when the destination party is full",
    async () => {
        const game = encounter(null, 100);
        game.player.maxPartyMembers = game.player.party.length;
        const originalRandom = Math.random;
        Math.random = () => 0;
        try {
            await BattleSystem.performPersuade(
                game.actor, game.target, phrase
            );
        } finally {
            Math.random = originalRandom;
        }

        assert.deepEqual(game.player.party, [game.actor]);
        assert.deepEqual(game.enemy.party, [game.target]);
        assert.deepEqual(BattleSystem.persuadedMembers.joiningPlayer, []);
        assert.equal(game.presentation().successful, false);
        assert.equal(game.presentation().detail.override, "reject");
        assert.ok(game.presentation().detail.evaluation);
    });

test("multiple joins reserve capacity and transfer every accepted recruit",
    async () => {
        const game = encounter("join", 0);
        let cleanupCalls = 0;
        game.enemy.checkForDeath = () => { ++cleanupCalls; };
        const other = {
            ...game.target,
            id: 3,
            name: "Other Listener",
            battleStatuses: {},
        };
        game.enemy.party.push(other);
        BattleSystem.responseRoster.enemy.push(other);
        game.player.maxPartyMembers = 3;

        await BattleSystem.performPersuade(game.actor, game.target, phrase);
        await BattleSystem.performPersuade(game.actor, other, phrase);
        const resolution = BattleSystem.settleBattleEntity(game.enemy, {
            destination: game.player,
            targetParty: "joiningPlayer",
        });

        assert.deepEqual(resolution.transferred, [game.target, other]);
        assert.deepEqual(game.player.party, [game.actor, game.target, other]);
        assert.deepEqual(game.enemy.party, []);
        assert.equal(cleanupCalls, 1);
    });

test("reserved recruits count toward capacity before post-battle transfer",
    async () => {
        const game = encounter("join", 0);
        const other = {
            ...game.target,
            id: 3,
            name: "Other Listener",
            battleStatuses: {},
        };
        game.enemy.party.push(other);
        BattleSystem.responseRoster.enemy.push(other);
        game.player.maxPartyMembers = 2;

        await BattleSystem.performPersuade(game.actor, game.target, phrase);
        await BattleSystem.performPersuade(game.actor, other, phrase);

        assert.deepEqual(BattleSystem.persuadedMembers.joiningPlayer,
            [game.target]);
        assert.deepEqual(game.enemy.party, [other]);
    });

test("join plus defeat keeps recruitment and defeat rewards independent",
    async () => {
        const game = encounter("join", 0);
        let cleanupCalls = 0;
        game.enemy.checkForDeath = () => { ++cleanupCalls; };
        const defeated = {
            ...game.target,
            id: 3,
            name: "Defeated Listener",
            reward: 40,
            isDead: () => true,
        };
        game.enemy.party.push(defeated);
        BattleSystem.responseRoster.enemy.push(defeated);

        await BattleSystem.performPersuade(game.actor, game.target, phrase);
        const resolution = BattleSystem.settleBattleEntity(game.enemy, {
            destination: game.player,
            targetParty: "joiningPlayer",
        });

        assert.deepEqual(resolution.joined, [game.target]);
        assert.deepEqual(resolution.defeated, [defeated]);
        assert.equal(resolution.defeated.reduce(
            (total, member) => total + member.reward, 0
        ), 40);
        assert.deepEqual(game.player.party, [game.actor, game.target]);
        assert.equal(cleanupCalls, 1);
    });

test("leave plus defeat rewards only the defeated member", async () => {
    const game = encounter("leave");
    let cleanupCalls = 0;
    game.enemy.checkForDeath = () => { ++cleanupCalls; };
    game.target.reward = 90;
    const defeated = {
        ...game.target,
        id: 3,
        name: "Defeated Listener",
        reward: 25,
        isDead: () => true,
    };
    game.enemy.party.push(defeated);
    BattleSystem.responseRoster.enemy.push(defeated);

    await BattleSystem.performPersuade(game.actor, game.target, phrase);
    const resolution = BattleSystem.settleBattleEntity(game.enemy);

    assert.deepEqual(resolution.left, [game.target]);
    assert.deepEqual(resolution.defeated, [defeated]);
    assert.equal(resolution.defeated.reduce(
        (total, member) => total + member.reward, 0
    ), 25);
    assert.equal(cleanupCalls, 1);
});

test("join plus leave ends with no defeated-member rewards or null leader",
    async () => {
        const game = encounter("join", 0);
        let cleanupCalls = 0;
        game.enemy.checkForDeath = () => { ++cleanupCalls; };
        const leaving = {
            ...game.target,
            id: 3,
            name: "Leaving Listener",
            battleStatuses: {},
        };
        game.enemy.party.push(leaving);
        BattleSystem.responseRoster.enemy.push(leaving);

        await BattleSystem.performPersuade(game.actor, game.target, phrase);
        BattleSystem.onPersuasionAttempt = async () => "leave";
        await BattleSystem.performPersuade(game.actor, leaving, phrase);
        const resolution = BattleSystem.settleBattleEntity(game.enemy, {
            destination: game.player,
            targetParty: "joiningPlayer",
        });

        assert.deepEqual(resolution.joined, [game.target]);
        assert.deepEqual(resolution.left, [leaving]);
        assert.deepEqual(resolution.defeated, []);
        assert.equal(game.enemy.party[0] ?? null, null);
        assert.equal(cleanupCalls, 1);
    });

test("victory messages reflect whether an enemy was actually defeated", () => {
    const member = {};
    const message = resolution =>
        BattleSystem.getPlayerVictoryMessage(resolution);

    assert.equal(message({ defeated: [member], joined: [], left: [] }),
        "The enemy has been vanquished!");
    assert.equal(message({ defeated: [], joined: [member], left: [member] }),
        "The battle is over.");
    assert.equal(message({ defeated: [], joined: [member], left: [] }),
        "The battle is over.");
    assert.equal(message({ defeated: [], joined: [], left: [member] }),
        "The battle is over.");
    assert.equal(message({ defeated: [member], joined: [member], left: [] }),
        "The enemy has been vanquished!");
});

test("leave, reject, and enrage apply their distinct scripted outcomes",
    async () => {
        let game = encounter("leave");
        await BattleSystem.performPersuade(game.actor, game.target, phrase);
        assert.deepEqual(game.enemy.party, []);
        assert.deepEqual(BattleSystem.persuadedMembers.joiningPlayer, []);

        game = encounter("reject");
        await BattleSystem.performPersuade(game.actor, game.target, phrase);
        assert.deepEqual(game.enemy.party, [game.target]);
        assert.equal(game.presentation().successful, false);

        game = encounter("enrage");
        await BattleSystem.performPersuade(game.actor, game.target, phrase);
        assert.equal(
            game.target.battleStatuses.enraged.outgoingDamageMultiplier,
            1.25
        );
        assert.deepEqual(game.enemy.party, [game.target]);
    });

test("unknown script values fall back to normal evaluation", async () => {
    const game = encounter("something-else", 100);
    await BattleSystem.performPersuade(game.actor, game.target, phrase);
    assert.equal(game.presentation().detail.override, null);
    assert.ok(game.presentation().detail.evaluation.score > 0);
    assert.deepEqual(BattleSystem.persuadedMembers.joiningPlayer, [game.target]);
});

test("multiple living enemies can be targeted independently", async () => {
    const game = encounter("reject");
    const other = {
        ...game.target,
        id: 3,
        name: "Other Listener",
        persuasion: { disposition: { reassurance: -0.75 } },
        battleStatuses: {},
    };
    game.enemy.party.push(other);
    let receivedTarget = null;
    BattleSystem.onPersuasionAttempt = async (actor, target) => {
        receivedTarget = target;
        return "reject";
    };
    assert.equal(await BattleSystem.performPersuade(
        game.actor, other, phrase
    ), true);
    assert.equal(receivedTarget, other);
    assert.deepEqual(game.enemy.party, [game.target, other]);
});

test("members in one enemy party use their own dispositions", async () => {
    const game = encounter(null, 50);
    game.target.persuasion.disposition = { reassurance: 1, curiosity: 0 };
    const opposed = {
        ...game.target,
        id: 3,
        name: "Opposed Listener",
        persuasion: { disposition: { reassurance: -1, curiosity: 0 } },
        battleStatuses: {},
    };
    game.enemy.party.push(opposed);
    BattleSystem.responseRoster.enemy.push(opposed);
    const originalRandom = Math.random;
    Math.random = () => 0.5;
    try {
        await BattleSystem.performPersuade(game.actor, game.target, phrase);
        await BattleSystem.performPersuade(game.actor, opposed, phrase);
    } finally {
        Math.random = originalRandom;
    }
    assert.deepEqual(BattleSystem.persuadedMembers.joiningPlayer,
        [game.target]);
    assert.deepEqual(game.enemy.party, [opposed]);
    assert.equal(game.presentation().destination, opposed);
    assert.equal(game.presentation().successful, false);
});

test("joining and leaving cancel only the selected member's queued move",
    async () => {
        for (const override of ["join", "leave"]) {
            const game = encounter(override);
            const other = { ...game.target, id: 3, name: "Other" };
            game.enemy.party.push(other);
            BattleSystem.queuedMoves = [
                { type: "attack", actor: game.target, target: game.actor },
                { type: "attack", actor: other, target: game.actor },
            ];
            await BattleSystem.performPersuade(
                game.actor, game.target, phrase
            );
            assert.deepEqual(BattleSystem.queuedMoves.map(move => move.actor),
                [other]);
            assert.deepEqual(game.enemy.party, [other]);
            assert.equal(BattleSystem.battleDepartures.get(game.target),
                override === "join" ? "joined" : "left");
        }
    });

test("the final peaceful departure ends without a defeat outcome", async () => {
    const game = encounter("leave");
    let outcome = null;
    BattleSystem.onEncounterEnd = value => { outcome = value; };
    await BattleSystem.performPersuade(game.actor, game.target, phrase);
    BattleSystem.nextMove();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(outcome, "enemy departed");
    assert.equal(BattleSystem.persuadedMembers.joiningPlayer.length, 0);
});

test("persuasion presentation receives authored display text", async () => {
    const game = encounter("reject");
    let spoken = null;
    BattleSystem.onPersuasionPhrase = (actor, target, selected) => {
        spoken = selected.map(utterance => utterance.displayText).join(" ");
    };
    const displayedPhrase = phrase.map((utterance, index) => ({
        ...utterance,
        displayText: ["GRUFTA", "MOI", "*KLIK*"][index],
    }));
    await BattleSystem.performPersuade(
        game.actor, game.target, displayedPhrase
    );
    assert.equal(spoken, "GRUFTA MOI *KLIK*");
});

test("enraged status increases observable outgoing attack damage", async () => {
    const game = encounter("enrage");
    await BattleSystem.performPersuade(game.actor, game.target, phrase);
    const damage = [];
    const victim = {
        stats: { progression: { level: 1 }, core: { hp: 100 } },
        isDead: () => false,
        getEffectiveCoreStat: () => 0,
        damage(points) { damage.push(points); this.stats.core.hp -= points; },
    };
    game.player.party.push(victim);
    victim.parent = game.player;
    Object.assign(game.target, {
        equipped: { weapon: null },
        stats: { progression: { level: 1 }, core: { hp: 10 } },
        getEffectiveCoreStat: stat => stat === "strength" ? 4 : 0,
    });
    const originalRandom = Math.random;
    Math.random = () => 0.5;
    try {
        await BattleSystem.performAttack(game.target, victim);
        delete game.target.battleStatuses.enraged;
        await BattleSystem.performAttack(game.target, victim);
    } finally {
        Math.random = originalRandom;
    }
    assert.ok(damage[0] > damage[1]);
});
