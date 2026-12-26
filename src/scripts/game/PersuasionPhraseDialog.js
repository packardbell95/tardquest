"use strict";

class PersuasionPhraseSelection {
    constructor(utterances, phraseLength = 3) {
        if (! Array.isArray(utterances)) {
            throw new TypeError("Utterances must be an array");
        }
        if (! Number.isInteger(phraseLength) || phraseLength < 1) {
            throw new TypeError("Phrase length must be a positive integer");
        }

        this.phraseLength = phraseLength;
        this.utterances = new Map();
        this.selectedIds = [];

        for (const utterance of utterances) {
            if (! utterance || typeof utterance.id !== "string" ||
                utterance.id.trim() === "") {
                throw new TypeError("Every utterance must have an id");
            }
            if (this.utterances.has(utterance.id)) {
                throw new Error(`Duplicate utterance id: ${utterance.id}`);
            }
            this.utterances.set(utterance.id, utterance);
        }
    }

    isSelected(id) {
        return this.selectedIds.includes(id);
    }

    select(id) {
        if (! this.utterances.has(id)) {
            return false;
        }
        if (this.isSelected(id)) {
            return true;
        }
        if (this.selectedIds.length >= this.phraseLength) {
            return false;
        }
        this.selectedIds.push(id);
        return true;
    }

    deselect(id) {
        const index = this.selectedIds.indexOf(id);
        if (index === -1) {
            return false;
        }
        this.selectedIds.splice(index, 1);
        return true;
    }

    toggle(id) {
        return this.isSelected(id) ? this.deselect(id) : this.select(id);
    }

    isComplete() {
        return this.selectedIds.length === this.phraseLength;
    }

    getPhrase() {
        return this.selectedIds.map(id => this.utterances.get(id));
    }
}

const PersuasionPhraseDialog = {
    _$dialog: null,
    _selection: null,
    _resolve: null,

    isOpen() {
        return Boolean(this._$dialog?.open);
    },

    choose(utterances) {
        this.cancel();

        const phraseLength = typeof PersuasionEvaluator !== "undefined"
            ? PersuasionEvaluator.phraseLength
            : 3;
        const selection = new PersuasionPhraseSelection(
            utterances,
            phraseLength
        );
        if (selection.utterances.size < phraseLength) {
            return Promise.resolve(null);
        }

        this._selection = selection;
        this._$dialog = this._createDialog(selection);
        document.body.append(this._$dialog);
        this._$dialog.showModal();
        this._$dialog.querySelector("input")?.focus();

        return new Promise(resolve => {
            this._resolve = resolve;
        });
    },

    cancel() {
        this._finish(null);
    },

    handleInput(action) {
        if (! this.isOpen()) {
            return false;
        }
        if (action === "cancel" || action === "menu") {
            this.cancel();
            return true;
        }

        const controls = Array.from(this._$dialog.querySelectorAll(
            "input:not(:disabled), button:not(:disabled)"
        ));
        if (controls.length === 0) {
            return true;
        }
        const currentIndex = controls.indexOf(document.activeElement);
        if (["up", "left", "down", "right"].includes(action)) {
            const offset = ["up", "left"].includes(action) ? -1 : 1;
            const nextIndex = currentIndex === -1
                ? 0
                : (currentIndex + offset + controls.length) % controls.length;
            controls[nextIndex].focus();
        } else if (action === "primary") {
            const control = currentIndex === -1 ? controls[0] :
                controls[currentIndex];
            control.click();
        }
        return true;
    },

    _createDialog(selection) {
        const $dialog = document.createElement("dialog");
        $dialog.className = "modal persuasion-phrase-dialog";
        $dialog.setAttribute("aria-labelledby", "persuasionPhraseTitle");

        const $header = document.createElement("div");
        $header.className = "header";
        const $title = document.createElement("div");
        $title.id = "persuasionPhraseTitle";
        $title.className = "title";
        $title.textContent = "Compose a Persuasion Phrase";
        const $close = document.createElement("button");
        $close.type = "button";
        $close.className = "close";
        $close.title = "Cancel";
        $close.setAttribute("aria-label", "Cancel persuasion");
        $close.addEventListener("click", () => this.cancel());
        $header.append($title, $close);

        const $bodyContainer = document.createElement("div");
        $bodyContainer.className = "bodyContainer";
        const $form = document.createElement("form");
        $form.id = "persuasionPhraseForm";
        $form.className = "body persuasion-phrase-form";
        const $instructions = document.createElement("p");
        $instructions.textContent =
            `Choose ${selection.phraseLength} different utterances.`;
        const $choices = document.createElement("fieldset");
        $choices.className = "persuasion-utterances";
        $choices.setAttribute("aria-describedby", "persuasionPhraseStatus");

        for (const utterance of selection.utterances.values()) {
            const $label = document.createElement("label");
            const $input = document.createElement("input");
            $input.type = "checkbox";
            $input.value = utterance.id;
            const $text = document.createElement("span");
            $text.textContent = utterance.displayText;
            $label.append($input, $text);
            $choices.append($label);
        }

        const $status = document.createElement("p");
        $status.id = "persuasionPhraseStatus";
        $status.className = "persuasion-phrase-status";
        $status.setAttribute("aria-live", "polite");
        $form.append($instructions, $choices, $status);

        const $footer = document.createElement("div");
        $footer.className = "footer";
        const $cancel = document.createElement("button");
        $cancel.type = "button";
        $cancel.className = "ghost";
        $cancel.textContent = "Cancel";
        $cancel.addEventListener("click", () => this.cancel());
        const $confirm = document.createElement("button");
        $confirm.type = "submit";
        $confirm.setAttribute("form", $form.id);
        $confirm.className = "primary";
        $confirm.textContent = "Persuade";
        $confirm.disabled = true;
        $footer.append($cancel, $confirm);
        $bodyContainer.append($form, $footer);
        $dialog.append($header, $bodyContainer);

        const refresh = () => {
            const atLimit =
                selection.selectedIds.length >= selection.phraseLength;
            for (const $input of $choices.querySelectorAll("input")) {
                $input.checked = selection.isSelected($input.value);
                $input.disabled = atLimit && ! $input.checked;
            }
            $status.textContent =
                `${selection.selectedIds.length} of ` +
                `${selection.phraseLength} selected`;
            $confirm.disabled = ! selection.isComplete();
        };
        $choices.addEventListener("change", event => {
            const $input = event.target;
            if (! ($input instanceof HTMLInputElement)) {
                return;
            }
            $input.checked
                ? selection.select($input.value)
                : selection.deselect($input.value);
            refresh();
        });
        $form.addEventListener("submit", event => {
            event.preventDefault();
            if (selection.isComplete()) {
                this._finish(selection.getPhrase());
            }
        });
        $dialog.addEventListener("cancel", event => {
            event.preventDefault();
            this.cancel();
        });
        $dialog.addEventListener("keydown", event => event.stopPropagation());
        refresh();
        return $dialog;
    },

    _finish(result) {
        const resolve = this._resolve;
        this._resolve = null;
        this._selection = null;
        if (this._$dialog) {
            this._$dialog.remove();
            this._$dialog = null;
        }
        resolve?.(result);
    },
};

if (typeof module !== "undefined") {
    module.exports = { PersuasionPhraseSelection, PersuasionPhraseDialog };
}
