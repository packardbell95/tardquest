"use strict";

function Persuasion_phraseSelection() {
    const utterances = [
        { id: "grufta", displayText: "GRUFTA" },
        { id: "moi", displayText: "MOI" },
        { id: "klik", displayText: "KLIK" },
        { id: "skrak", displayText: "SKRAK" },
    ];

    test("Shows authored text and requires exactly three choices", () => {
        PersuasionPhraseDialog.choose(utterances);
        const $dialog = document.querySelector(
            "dialog.persuasion-phrase-dialog"
        );
        Assert.notNull($dialog);
        Assert.isTrue($dialog.open);
        Assert.equals(
            "GRUFTA",
            $dialog.querySelector("label span").textContent
        );

        const $inputs = $dialog.querySelectorAll("input");
        const $confirm = $dialog.querySelector("button.primary");
        Assert.isTrue($confirm.disabled);
        for (const $input of [...$inputs].slice(0, 3)) {
            $input.click();
        }
        Assert.isFalse($confirm.disabled);
        Assert.isTrue($inputs[3].disabled);
        Assert.equals(
            "3 of 3 selected",
            $dialog.querySelector(".persuasion-phrase-status").textContent
        );
        PersuasionPhraseDialog.cancel();
        Assert.isFalse(PersuasionPhraseDialog.isOpen());
    });

    test("Controller cancel closes the phrase chooser", () => {
        PersuasionPhraseDialog.choose(utterances);
        Assert.isTrue(PersuasionPhraseDialog.handleInput("cancel"));
        Assert.isFalse(PersuasionPhraseDialog.isOpen());
    });
}
