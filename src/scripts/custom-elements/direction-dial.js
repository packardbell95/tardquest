"use strict";

// A compass-oriented rotary input: zero points north, angles grow clockwise.
class DirectionDial extends HTMLElement {
    static get observedAttributes() {
        return ["value"];
    }

    constructor() {
        super();
        this.attachShadow({ mode: "open" });
        this.shadowRoot.innerHTML = `
            <style>
                :host {
                    display: inline-block;
                    width: 4rem;
                    height: 4rem;
                    vertical-align: middle;
                    touch-action: none;
                    cursor: crosshair;
                    user-select: none;
                    flex: 0 0 auto;
                }
                svg { display: block; width: 100%; height: 100%; }
                .rim { fill: #ddd; stroke: #666; stroke-width: 2; }
                .inner { fill: #c7c7c7; stroke: #888; stroke-width: 1; }
                .tick { stroke: #666; stroke-width: 2; }
                .needle { stroke: #116c9c; stroke-width: 4; stroke-linecap: round; }
                .hub { fill: #116c9c; }
                :host(:focus-visible) svg { outline: 2px solid #0055a2; }
                :host([disabled]) { opacity: .5; cursor: default; }
            </style>
            <svg viewBox="0 0 64 64" aria-hidden="true">
                <circle class="rim" cx="32" cy="32" r="29" />
                <circle class="inner" cx="32" cy="32" r="23" />
                <path class="tick" d="M32 6v6 M58 32h-6 M32 58v-6 M6 32h6" />
                <line class="needle" x1="32" y1="32" x2="32" y2="13" />
                <circle class="hub" cx="32" cy="32" r="4" />
            </svg>`;
        this.needle = this.shadowRoot.querySelector(".needle");
        this.dragging = false;
        this.addEventListener("pointerdown", this.onPointerDown.bind(this));
        this.addEventListener("pointermove", this.onPointerMove.bind(this));
        this.addEventListener("pointerup", this.onPointerUp.bind(this));
        this.addEventListener("pointercancel", this.onPointerCancel.bind(this));
        this.addEventListener("keydown", this.onKeyDown.bind(this));
    }

    connectedCallback() {
        if (! this.hasAttribute("tabindex")) {
            this.tabIndex = 0;
        }
        this.setAttribute("role", "slider");
        this.setAttribute("aria-valuemin", "0");
        this.setAttribute("aria-valuemax", "359");
        this.updateNeedle();
    }

    attributeChangedCallback() {
        this.updateNeedle();
    }

    get value() {
        const number = Number(this.getAttribute("value"));
        return Number.isFinite(number) ? ((Math.round(number) % 360) + 360) % 360 : 0;
    }

    set value(angle) {
        this.setAttribute("value", String(angle));
    }

    updateNeedle() {
        if (! this.needle) {
            return;
        }
        const angleRad = this.value * Math.PI / 180;
        this.needle.setAttribute("x2", String(32 + Math.sin(angleRad) * 19));
        this.needle.setAttribute("y2", String(32 - Math.cos(angleRad) * 19));
        this.setAttribute("aria-valuenow", String(this.value));
        this.setAttribute("aria-valuetext", `${this.value} degrees`);
    }

    updateFromPointer(event) {
        const bounds = this.getBoundingClientRect();
        const centerX = bounds.left + bounds.width / 2;
        const centerY = bounds.top + bounds.height / 2;
        const radians = Math.atan2(event.clientX - centerX,
            centerY - event.clientY);
        const angle = ((Math.round(radians * 180 / Math.PI) % 360) + 360) % 360;
        if (angle !== this.value) {
            this.value = angle;
            this.dispatchEvent(new Event("input", { bubbles: true }));
        }
    }

    onPointerDown(event) {
        if (event.button !== 0 || this.hasAttribute("disabled")) {
            return;
        }
        this.dragging = true;
        this.focus();
        this.setPointerCapture(event.pointerId);
        this.updateFromPointer(event);
        event.preventDefault();
    }

    onPointerMove(event) {
        if (this.dragging) {
            this.updateFromPointer(event);
        }
    }

    onPointerUp(event) {
        if (! this.dragging) {
            return;
        }
        this.updateFromPointer(event);
        this.dragging = false;
        this.releasePointerCapture(event.pointerId);
        this.dispatchEvent(new Event("change", { bubbles: true }));
    }

    onPointerCancel() {
        this.dragging = false;
    }

    onKeyDown(event) {
        if (this.hasAttribute("disabled")) {
            return;
        }
        let next = this.value;
        switch (event.key) {
            case "ArrowRight":
            case "ArrowUp":
                next++;
                break;
            case "ArrowLeft":
            case "ArrowDown":
                next--;
                break;
            case "PageUp":
                next += 15;
                break;
            case "PageDown":
                next -= 15;
                break;
            case "Home":
                next = 0;
                break;
            case "End":
                next = 359;
                break;
            default:
                return;
        }
        event.preventDefault();
        this.value = next;
        this.dispatchEvent(new Event("input", { bubbles: true }));
        this.dispatchEvent(new Event("change", { bubbles: true }));
    }
}

customElements.define("direction-dial", DirectionDial);
