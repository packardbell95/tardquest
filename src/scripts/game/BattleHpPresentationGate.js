"use strict";

/** Keep already-committed combat HP hidden until its presentation impact. */
class BattleHpPresentationGate {
    #held = new Map();

    begin(members = []) {
        this.releaseAll();
        for (const member of members) {
            this.hold(member);
        }
    }

    hold(member) {
        if (!member || this.#held.has(member)) {
            return false;
        }
        const handlers = member.statEventHandlers?.core;
        if (!handlers || typeof handlers.hp !== "function") {
            return false;
        }
        const original = handlers.hp;
        const record = {
            handlers,
            original,
            visibleHp: member.getEffectiveCoreStat("hp"),
            visibleBaseHp: member.stats.core.hp,
        };
        this.#held.set(member, record);
        record.wrapper = (...args) => {
            if (!this.#held.has(member)) {
                original(...args);
            }
        };
        handlers.hp = record.wrapper;
        return true;
    }

    getVisibleHp(member) {
        return this.#held.get(member)?.visibleHp ??
            member.getEffectiveCoreStat("hp");
    }

    isVisiblyDead(member) {
        const record = this.#held.get(member);
        return record ? record.visibleBaseHp <= 0 : member.isDead();
    }

    release(member) {
        const record = this.#held.get(member);
        if (!record) {
            return false;
        }
        this.#held.delete(member);
        if (record.handlers.hp === record.wrapper) {
            record.handlers.hp = record.original;
        }
        const currentHandler = member.statEventHandlers?.core?.hp;
        currentHandler?.(
            member.getEffectiveCoreStat("hp"),
            member.stats.core.hp
        );
        return true;
    }

    releaseAll() {
        for (const member of this.#held.keys()) {
            this.release(member);
        }
    }
}

if (typeof module !== "undefined" && module.exports) {
    module.exports = BattleHpPresentationGate;
}
