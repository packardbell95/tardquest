"use strict";

/** Minimal DOM tree for editor unit tests; layout is covered in real browsers. */
function element(tagName = "div", properties = {}) {
    return Object.assign({
        tagName: tagName.toUpperCase(), children: [], parentElement: null,
        dataset: {}, style: {}, attributes: {}, listeners: {},
        hidden: false, scrollTop: 0, scrollHeight: 0, clientHeight: 0,
        _text: "",
        get textContent() {
            return this._text + this.children.map(child => child.textContent).join("");
        },
        set textContent(value) {
            this.replaceChildren();
            this._text = String(value);
        },
        get firstElementChild() { return this.children[0] ?? null; },
        get lastElementChild() { return this.children.at(-1) ?? null; },
        append(...nodes) {
            for (const node of nodes) {
                node.parentElement = this;
                this.children.push(node);
            }
        },
        appendChild(node) { this.append(node); return node; },
        prepend(node) { node.parentElement = this; this.children.unshift(node); },
        replaceChildren(...nodes) {
            for (const child of this.children) child.parentElement = null;
            this.children = [];
            this._text = "";
            this.append(...nodes);
        },
        remove() {
            if (this.parentElement) this.parentElement.children =
                this.parentElement.children.filter(child => child !== this);
            this.parentElement = null;
        },
        contains(node) {
            return this === node || this.children.some(child => child.contains(node));
        },
        querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; },
        querySelectorAll(selector) {
            return this.children.flatMap(child => {
                const matches = selector.startsWith(".")
                    ? child.className?.split(" ").includes(selector.slice(1))
                    : child.tagName.toLowerCase() === selector.toLowerCase();
                return [...(matches ? [child] : []),
                    ...child.querySelectorAll(selector)];
            });
        },
        setAttribute(name, value) { this.attributes[name] = String(value); },
        getAttribute(name) { return this.attributes[name] ?? null; },
        removeAttribute(name) { delete this.attributes[name]; },
        addEventListener(type, callback) { this.listeners[type] = callback; },
        pause() {}, load() {},
    }, properties);
}

module.exports = { element };
