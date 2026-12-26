"use strict";

/** We queue one-time interactions and share the game's Menu presentation. */
class BAStardDialogueAdapter {
    #queue = [];
    #current = null;
    #active = false;
    #document;
    #menus;
    #textInputPresenter = null;

    constructor(
        documentObject = typeof document === "undefined" ? null : document,
        menuAdapter = null
    ) {
        this.#document = documentObject;
        this.#menus = menuAdapter;
    }

    get modalInputLocked() {
        return Boolean(this.#current && !this.#current.session);
    }

    get inputLocked() {
        return Boolean(this.#current);
    }

    setTextInputPresenter(presenter) {
        this.#textInputPresenter = presenter;
    }

    setActive(active) {
        this.#active = Boolean(active);
        if (! this.#active) {
            for (const request of [...this.#queue]) {
                request.cancel();
            }
            this.#current?.cancel();
        } else {
            this.#next();
        }
    }

    input(message) {
        return this.present(message, null, true);
    }

    present(
        message, options = null, input = false, data = {}, descriptions = null
    ) {
        let resolve;
        const completion = new Promise(callback => { resolve = callback; });
        const request = { message, options, input, data, descriptions,
            resolve, settled: false, session: null, inputHandle: null,
            field: null,
            element: null, selected: 0, previousFocus: null, keyboard: null };
        request.cancel = () => this.#finish(request,
            options === null && ! input ? "cancelled" : false);
        completion.cancel = request.cancel;
        const missingInputPresenter = input &&
            !this.#textInputPresenter && !this.#document;
        const missingMessagePresenter = !input &&
            !this.#menus && !this.#document;
        const missingPresenter = missingInputPresenter || missingMessagePresenter;
        if (!this.#active || missingPresenter) {
            request.cancel();
            return completion;
        }
        this.#queue.push(request);
        this.#next();
        return completion;
    }

    #finish(request, result) {
        if (request.settled) {
            return;
        }
        request.settled = true;
        this.#queue = this.#queue.filter(entry => entry !== request);
        request.session?.close();
        request.inputHandle?.close?.();
        request.element?.remove();
        if (request.keyboard) {
            this.#document.removeEventListener("keydown", request.keyboard, true);
        }
        if (this.#current === request) {
            this.#current = null;
            if (request.previousFocus?.isConnected) {
                request.previousFocus.focus();
            }
        }
        request.resolve(result);
        this.#next();
    }

    handleInput(action) {
        const request = this.#current;
        if (! request) {
            return false;
        }
        if (request.session) {
            return this.#menus.handleInput(action);
        }
        if (request.inputHandle) {
            if (["primary", "talk"].includes(action)) {
                request.inputHandle.submit?.();
            } else if (action === "cancel") {
                request.inputHandle.cancel?.();
            }
            return true;
        }
        if (["primary", "talk"].includes(action)) {
            request.element.querySelectorAll("button")[request.selected].click();
        } else if (action === "cancel") {
            request.cancel();
        } else if (["up", "down", "left", "right"].includes(action)) {
            const buttons = [...request.element.querySelectorAll("button")];
            const direction = ["up", "left"].includes(action) ? -1 : 1;
            request.selected = (request.selected + direction + buttons.length) %
                buttons.length;
            buttons[request.selected].focus();
        }
        // We consume gameplay actions while the interaction owns input.
        return true;
    }

    #next() {
        if (! this.#active || this.#current || ! this.#queue.length) {
            return;
        }
        const request = this.#queue.shift();
        this.#current = request;
        if (request.input && this.#textInputPresenter?.open) {
            request.inputHandle = this.#textInputPresenter.open({
                message: request.message,
                submit: value => this.#finish(request, value),
                cancel: () => this.#finish(request, false),
            });
            return;
        }
        if (!request.input && this.#menus) {
            const labels = request.options ?? ["Continue"];
            const options = labels.map((label, index) => ({
                label, description: request.descriptions?.[index] || "",
            }));
            if (request.options !== null) {
                options.push({ label: "Cancel", description: "Go back." });
            }
            const definition = { text: request.message, options };
            request.session = this.#menus.open(definition, request.data);
            request.session.next(definition).then(selected => {
                const cancelled = selected === false || selected === labels.length;
                const result = request.options === null
                    ? (cancelled ? "cancelled" : "completed")
                    : (cancelled ? false : selected);
                this.#finish(request, result);
            }, () => request.cancel());
            return;
        }
        const documentObject = this.#document;
        request.previousFocus = documentObject.activeElement;
        const element = documentObject.createElement("dialog");
        request.element = element;
        element.className = "bastard-dialogue";
        element.setAttribute("aria-label", request.input ? "Text input" :
            request.options === null ? "Dialogue" : "Choose an option");
        element.style.cssText = "z-index:2147483647;max-width:min(90vw,42rem);" +
            "max-height:80vh;overflow:auto;background:#181a20;color:#fff;" +
            "border:2px solid #aaa;padding:1.5rem;font:inherit;";
        const message = documentObject.createElement("p");
        message.textContent = request.message;
        message.style.whiteSpace = "pre-wrap";
        element.appendChild(message);
        if (request.input) {
            const field = documentObject.createElement("input");
            request.field = field;
            field.type = "text";
            field.setAttribute("aria-label", request.message || "Your answer");
            field.style.cssText = "box-sizing:border-box;width:100%;" +
                "padding:.6rem;font:inherit;";
            element.appendChild(field);
        }
        const labels = request.options ?? [request.input ? "Submit" : "Continue"];
        labels.forEach((label, index) => {
            const button = documentObject.createElement("button");
            button.type = "button";
            button.textContent = label;
            button.style.cssText = "display:block;margin:.6rem 0;padding:.6rem;" +
                "font:inherit;min-width:12rem;";
            button.onfocus = () => { request.selected = index; };
            button.onclick = () => this.#finish(request,
                request.input ? request.field.value :
                    request.options === null ? "completed" : index);
            element.appendChild(button);
        });
        if (request.options !== null || request.input) {
            const cancel = documentObject.createElement("button");
            cancel.type = "button";
            cancel.textContent = "Cancel";
            cancel.style.cssText = "display:block;margin:.6rem 0;padding:.6rem;font:inherit;";
            cancel.onfocus = () => { request.selected = labels.length; };
            cancel.onclick = request.cancel;
            element.appendChild(cancel);
        }
        element.addEventListener("cancel", event => {
            event.preventDefault();
            request.cancel();
        });
        request.keyboard = event => {
            const editingText = request.input &&
                documentObject.activeElement === request.field;
            const nativeTextKey = editingText &&
                (event.isComposing || ! ["Enter", "Escape"].includes(event.key));
            if (nativeTextKey) {
                // We keep text editing native while shielding gameplay listeners.
                event.stopPropagation();
                return;
            }
            const actions = { ArrowUp: "up", ArrowDown: "down",
                ArrowLeft: "left", ArrowRight: "right", Enter: "primary",
                " ": "primary", Escape: "cancel" };
            const action = actions[event.key];
            // Tab stays native so assistive technology can navigate the buttons.
            if (event.key !== "Tab") {
                event.stopImmediatePropagation();
                event.preventDefault();
                if (action && ! event.repeat) {
                    this.handleInput(action);
                }
            }
        };
        documentObject.addEventListener("keydown", request.keyboard, true);
        documentObject.body.appendChild(element);
        element.showModal();
        (request.field ?? element.querySelector("button")).focus();
    }
}

if (typeof module !== "undefined") {
    module.exports = BAStardDialogueAdapter;
}
