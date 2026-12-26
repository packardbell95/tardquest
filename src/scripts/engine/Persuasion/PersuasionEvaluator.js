"use strict";

/**
 * Renderer- and encounter-independent persuasion phrase evaluation.
 *
 * Qualities are intentionally opaque IDs. Worlds decide what they mean; this
 * service only combines authored weights and compares them with a disposition.
 */
const PersuasionEvaluator = (() => {
    const phraseLength = 3;
    const defaultDiminishingReturns = Object.freeze([1, 0.5, 0.25]);

    function isRecord(value) {
        return value !== null && typeof value === "object" &&
            ! Array.isArray(value);
    }

    function normalizeWeights(weights, label) {
        if (! isRecord(weights)) {
            throw new TypeError(`${label} must be an object.`);
        }
        const normalized = {};
        for (const [qualityId, weight] of Object.entries(weights)) {
            if (qualityId.trim() === "" || ! Number.isFinite(weight) ||
                weight < -1 || weight > 1) {
                throw new TypeError(
                    `${label} must contain weights from -1 through 1 keyed ` +
                    "by quality ID."
                );
            }
            normalized[qualityId] = weight;
        }
        return normalized;
    }

    function createPhrase(utterances) {
        if (! Array.isArray(utterances) ||
            utterances.length !== phraseLength) {
            throw new TypeError(
                `A persuasion phrase requires exactly ${phraseLength} utterances.`
            );
        }
        const ids = new Set();
        const phrase = utterances.map(utterance => {
            if (! isRecord(utterance) ||
                typeof utterance.id !== "string" ||
                utterance.id.trim() === "") {
                throw new TypeError(
                    "Each persuasion utterance requires a non-empty ID."
                );
            }
            if (ids.has(utterance.id)) {
                throw new TypeError(
                    "A persuasion phrase cannot repeat an utterance."
                );
            }
            ids.add(utterance.id);
            return Object.freeze({
                ...structuredClone(utterance),
                qualities: Object.freeze(normalizeWeights(
                    utterance.qualities ?? {},
                    `Utterance ${utterance.id} qualities`
                )),
            });
        });
        return Object.freeze(phrase);
    }

    function normalizeDiminishingReturns(value) {
        const multipliers = value ?? defaultDiminishingReturns;
        if (! Array.isArray(multipliers) ||
            multipliers.length < phraseLength ||
            multipliers.some(multiplier =>
                ! Number.isFinite(multiplier) || multiplier < 0)) {
            throw new TypeError(
                "Diminishing-return multipliers must be nonnegative numbers."
            );
        }
        return multipliers;
    }

    function combineQualities(utterances, options = {}) {
        const phrase = createPhrase(utterances);
        const multipliers = normalizeDiminishingReturns(
            options.diminishingReturns
        );
        const contributions = {};
        for (const utterance of phrase) {
            for (const [qualityId, weight] of
                Object.entries(utterance.qualities)) {
                if (weight === 0) {
                    continue;
                }
                (contributions[qualityId] ??= []).push(weight);
            }
        }

        return Object.fromEntries(Object.entries(contributions).map(
            ([qualityId, weights]) => {
                // Sorting by magnitude keeps phrase order irrelevant while
                // applying the strongest expression before repeated ones.
                weights.sort((left, right) =>
                    Math.abs(right) - Math.abs(left) || right - left);
                const total = weights.reduce((sum, weight, index) =>
                    sum + weight * multipliers[index], 0);
                return [qualityId, total];
            }
        ));
    }

    function evaluate(utterances, target, options = {}) {
        const dispositionSource = target?.persuasion?.disposition ?? target;
        const disposition = normalizeWeights(
            dispositionSource ?? {},
            "Persuasion disposition"
        );
        const multipliers = normalizeDiminishingReturns(
            options.diminishingReturns
        );
        const combinedQualities = combineQualities(utterances, options);
        const qualityScores = {};
        let score = 0;
        let normalizedScore = 0;
        const qualityIds = Object.keys(combinedQualities);
        const maximumExpression = multipliers.slice(0, phraseLength)
            .reduce((sum, multiplier) => sum + multiplier, 0);
        for (const qualityId of qualityIds) {
            const expression = combinedQualities[qualityId] ?? 0;
            const response = disposition[qualityId] ?? 0;
            const qualityScore = expression * response;
            const contributorCount = utterances.filter(utterance =>
                utterance.qualities?.[qualityId] !== undefined &&
                utterance.qualities[qualityId] !== 0
            ).length;
            const achievableExpression = multipliers.slice(0, contributorCount)
                .reduce((sum, multiplier) => sum + multiplier, 0);
            const normalizedExpression = maximumExpression === 0 ? 0 :
                Math.max(-1, Math.min(1, expression / maximumExpression));
            const normalizedQualityScore = normalizedExpression * response;
            qualityScores[qualityId] = {
                expression,
                disposition: response,
                score: qualityScore,
                contributorCount,
                achievableExpression,
                maximumExpression,
                normalizedExpression,
                normalizedScore: normalizedQualityScore,
            };
            score += qualityScore;
            normalizedScore += normalizedQualityScore;
        }
        const effectiveness = qualityIds.length === 0 ? 0 : Math.max(
            -1,
            Math.min(1, normalizedScore)
        );
        return {
            score,
            effectiveness,
            combinedQualities,
            qualityScores,
            utteranceIds: utterances.map(utterance => utterance.id),
        };
    }

    function resolvePhraseDisplayText(utteranceIds, resolveUtterance) {
        if (! Array.isArray(utteranceIds) ||
            typeof resolveUtterance !== "function") {
            return "";
        }
        return utteranceIds.filter(id => typeof id === "string" && id)
            .map(id => {
                const displayText = resolveUtterance(id)?.displayText;
                return typeof displayText === "string" && displayText
                    ? displayText : id;
            }).join(" ");
    }

    return Object.freeze({
        phraseLength,
        defaultDiminishingReturns,
        createPhrase,
        combineQualities,
        evaluate,
        resolvePhraseDisplayText,
    });
})();

if (typeof module !== "undefined" && module.exports) {
    module.exports = PersuasionEvaluator;
}
