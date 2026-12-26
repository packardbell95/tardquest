"use strict";

/**
 * Autocomplete Element for TardQuest
 *
 * This is a custom HTML element that displays an editable dropdown list
 *
 * Options can be supplied as a string through the `options` attribute, but
 * because these are comma-delimited, it would be better to supply these using
 * the `options` setter via JavaScript instead
 *
 * Autocomplete options can be selected with the mouse or with arrow keys.
 * Clicking or pressing Enter will select the active option. Escape will close
 * the suggestions
 *
 * @element options-autocomplete
 *
 * Values
 * @attribute {string} [placeholder] - Placeholder text
 * @attribute {string} [options] - List of options delimited by ";"
 */
class OptionsAutocomplete extends HTMLElement {
    constructor() {
        super();
        const $root = this.attachShadow({ mode: "open" });

        $root.innerHTML = `
            <style>
                :host {
                    display: inline-block;
                    position: relative;
                }

                input {
                    box-sizing: border-box;
                    width: 100%;
                }

                .list {
                    position: absolute;
                    left: 0;
                    right: 0;
                    top: 100%;
                    background: #fff;
                    border: 1px solid #aaa;
                    z-index: 1000;
                }

                .option {
                    padding: 4px 8px;
                    cursor: pointer;
                }

                .option:hover,
                .option.selected {
                    background: #ddd;
                }
            </style>

            <input>
            <div class="list" hidden></div>
        `;

        this.$input = $root.querySelector("input");
        this.$list = $root.querySelector(".list");
        this._options = [];
        this._selectedIndex = -1;
        this._selectedValue = null;
    }

    connectedCallback() {
        this.$input.placeholder = this.getAttribute("placeholder") ?? "";
        this.options = this.splitOptions(this.getAttribute("options"));

        this.$input.addEventListener("input", () => this.update());
        this.$input.addEventListener("focus", () => this.update());
        this.$input.addEventListener("blur", () => {
            this.$list.hidden = true;
            this.selectIndex(-1);
            this.commitValue();
        });

        this.$input.addEventListener("keydown", e => {
            const items = [...this.$list.children];

            switch (e.key) {
                case "ArrowDown":
                    e.preventDefault();

                    if (this.$list.hidden) {
                        this.update();
                    }

                    this.selectIndex(
                        Math.min(this._selectedIndex + 1, items.length - 1)
                    );
                    break;

                case "ArrowUp":
                    e.preventDefault();

                    this.selectIndex(Math.max(this._selectedIndex - 1, 0));
                    break;

                case "Enter":
                    e.preventDefault();

                    if (this._selectedIndex >= 0) {
                        this.chooseIndex(this._selectedIndex);
                    } else {
                        this.commitValue();
                        this.$list.hidden = true;
                    }

                    break;

                case "Escape":
                    this.$list.hidden = true;
                    this.selectIndex(-1);
                    break;
            }
        });
    }

    splitOptions(input) {
        return typeof input === "string"
            ? input.split(";").map(e => e.trim()).filter(Boolean)
            : [];
    }

    selectIndex(index) {
        const items = [...this.$list.children];

        this._selectedIndex = index;

        items.forEach(($item, i) => {
            $item.classList.toggle("selected", i === index);
        });

        items[index]?.scrollIntoView({ block: "nearest" });
    }

    chooseIndex(index) {
        const $item = this.$list.children[index];
        if (! $item) {
            return;
        }

        const value = $item.textContent;
        this.$input.value = value;
        this._selectedValue = value;
        this.$list.hidden = true;
        this.selectIndex(-1);

        this.dispatchEvent(new CustomEvent("optionselect", {
            detail: { value },
            bubbles: true
        }));
    }

    commitValue() {
        const value = this.$input.value.trim();
        if (! value) {
            return;
        }

        const existingOptionSelected = this._selectedValue !== null;
        if (existingOptionSelected) {
            if (value !== this._selectedValue) {
                const oldValue = this._selectedValue;
                this._selectedValue = value;

                this.dispatchEvent(new CustomEvent("optionupdated", {
                    detail: { oldValue, newValue: value },
                    bubbles: true
                }));
            }

            return;
        }

        const optionExists =
            this.options.some(o => o.toLowerCase() === value.toLowerCase());

        if (! optionExists) {
            this._selectedValue = value;

            this.dispatchEvent(new CustomEvent("optioncreate", {
                detail: { value },
                bubbles: true
            }));
        }
    }

    update() {
        this._selectedIndex = -1;

        const query = this.$input.value.toLowerCase();
        const matches =
            this.options.filter(o => o.toLowerCase().includes(query));

        this.$list.replaceChildren(
            ...matches.map((value, index) => {
                const $item = document.createElement("div");

                $item.className = "option";
                $item.textContent = value;

                $item.addEventListener("mousedown", () => {
                    this.chooseIndex(index);
                });

                return $item;
            })
        );

        this.$list.hidden = matches.length === 0;
    }

    get value() {
        return this.$input.value;
    }

    set value(value) {
        this.$input.value = value;
    }

    get options() {
        return this._options;
    }

    set options(value) {
        this._options = Array.isArray(value) ? value : this.splitOptions(value);
    }
}

customElements.define("options-autocomplete", OptionsAutocomplete);
