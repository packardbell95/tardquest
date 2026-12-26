class Menu {
    #elements = {
        $menu: null,
        $landing: null,
        $list: null,
        $selectionDescription: null,
        $escapeMessage: null,
        $busyMessage: null,
    };

    #nextMenuId = 0;
    #portraitPresenter = null;
    #portraitSignature = null;
    #portraitPlayback = null;

    setPortraitPresenter(presenter) {
        this.#cancelPortrait();
        this.#portraitPresenter = presenter;
        this.#portraitSignature = null;
        this.#restorePortrait();
    }

    #getPresenter() {
        return this.#portraitPresenter || (
            typeof Portrait === "undefined" ? null : {
                show: (name, options) => Portrait.show(name, options),
                hide: () => Portrait.hide(),
                play: (name, options) => Portrait.playOnce(name, options),
            }
        );
    }

    #syncBusyPresentation() {
        const $menu = this.#elements.$menu;
        if (!$menu) {
            return;
        }
        const busy = Boolean(this.#portraitPlayback);
        $menu.classList.toggle("busy", busy);
        $menu.setAttribute("aria-busy", String(busy));
        this.#elements.$busyMessage?.classList.toggle("hidden", !busy);
        for (const $option of this.#elements.$list?.children || []) {
            if (!$option.classList.contains("option")) {
                continue;
            }
            const disabled = busy || $option.classList.contains("disabled");
            $option.setAttribute("aria-disabled", String(disabled));
            if ($option.getAttribute("role") === "button") {
                $option.tabIndex = disabled ? -1 : 0;
            }
        }
    }

    #cancelPortrait(outcome = "cancelled", invalidatePresentation = false) {
        const playback = this.#portraitPlayback;
        this.#portraitPlayback = null;
        if (playback) {
            playback.outcome = outcome;
            playback.completion.cancel?.();
        }
        if (playback || invalidatePresentation) {
            this.#portraitSignature = null;
        }
        this.#syncBusyPresentation();
    }

    #restorePortrait() {
        const frame = this.#breadcrumbs.at(-1);
        if (!frame?.direct || this.#portraitPlayback) {
            return;
        }
        const signature = JSON.stringify(frame.portrait);
        if (signature === this.#portraitSignature) {
            return;
        }
        this.#portraitSignature = signature;
        const presenter = this.#getPresenter();
        if (frame.portrait) {
            const { name, ...options } = frame.portrait;
            presenter?.show(name, options);
        } else {
            presenter?.hide();
        }
    }

    cancelPortraitPlayback() {
        this.#cancelPortrait("cancelled", true);
        this.#restorePortrait();
    }

    async playPortrait(name, options = {}) {
        const frame = this.#breadcrumbs.at(-1);
        if (!frame?.direct) {
            return "failed";
        }
        this.#cancelPortrait("replaced", true);
        const presenter = this.#getPresenter();
        if (!presenter?.play) {
            this.#restorePortrait();
            return "failed";
        }
        let playback;
        try {
            const { name: defaultName, ...presentation } = frame.portrait || {};
            const completion = presenter.play(name, {
                text: this.getFullTitle() || "Menu", ...presentation, ...options,
            });
            if (!completion || typeof completion.then !== "function") {
                this.#restorePortrait();
                return "failed";
            }
            playback = { completion, outcome: null };
            this.#portraitPlayback = playback;
            this.#syncBusyPresentation();
            const outcome = await completion;
            if (this.#portraitPlayback === playback) {
                this.#portraitPlayback = null;
                this.#syncBusyPresentation();
                if (this.#breadcrumbs.at(-1) === frame) {
                    this.#restorePortrait();
                }
            }
            return playback.outcome || outcome;
        } catch (error) {
            if (this.#portraitPlayback === playback) {
                this.#portraitPlayback = null;
                this.#syncBusyPresentation();
                this.#restorePortrait();
            }
            return "failed";
        }
    }
    #breadcrumbs = [];
    #selectionIndex = 0;
    #currentPage = 0;
    #defaultItemsPerPage = 10;
    #isOpen = false;
    #isFocused = false;

    // @TODO Make sure that menuData is passed to each of these
    // It's currently only passed to onOpen(), onClose(), and onCancel()
    #onOpen = null;
    #onPageChange = null;
    #onHighlight = null;
    #onSelect = null;
    #onCancel = null;
    #onClose = null;

    constructor($menu) {
        if ($menu) {
            this.setMenuElement($menu);
        }
    }

    setMenuElement($menu) {
        if (!($menu instanceof Element)) {
            console.error("$menu must be an element", { $menu });
            return;
        }

        this.initializeMenu($menu);
    }

    setDefaultItemsPerPage(defaultItemsPerPage) {
        const itemsPerPage = parseInt(defaultItemsPerPage, 10);

        if (itemsPerPage < 1) {
            console.error(
                "defaultItemsPerPage must be a positive value",
                { defaultItemsPerPage }
            );
            return;
        }

        this.#defaultItemsPerPage = itemsPerPage;
    }

    setOnOpen(onOpen) {
        if (typeof onOpen !== "function") {
            console.error("onOpen must be a function", { onOpen });
            return;
        }

        this.#onOpen = onOpen;
    }

    setOnPageChange(onPageChange) {
        if (typeof onPageChange !== "function") {
            console.error("onPageChange must be a function", { onPageChange });
            return;
        }

        this.#onPageChange = onPageChange;
    }

    setOnHighlight(onHighlight) {
        if (typeof onHighlight !== "function") {
            console.error("onHighlight must be a function", { onHighlight });
            return;
        }

        this.#onHighlight = onHighlight;
    }

    setOnSelect(onSelect) {
        if (typeof onSelect !== "function") {
            console.error("onSelect must be a function", { onSelect });
            return;
        }

        this.#onSelect = onSelect;
    }

    setOnCancel(onCancel) {
        if (typeof onCancel !== "function") {
            console.error("onCancel must be a function", { onCancel });
            return;
        }

        this.#onCancel = onCancel;
    }

    setOnClose(onClose) {
        if (typeof onClose !== "function") {
            console.error("onClose must be a function", { onClose });
            return;
        }

        this.#onClose = onClose;
    }

    focus() {
        if (! this.isOpen()) {
            return;
        }

        this.#isFocused = true;
        this.#elements.$menu.classList.remove("blurred");
        this.render();
    }

    blur() {
        if (! this.isOpen()) {
            return;
        }

        this.#isFocused = false;
        this.#elements.$menu.classList.add("blurred");
        this.render();
    }

    initializeMenu($menu) {
        this.#elements.$menu = $menu;
        this.#elements.$landing = document.createElement("div");
        this.#elements.$landing.classList.add("landing");

        this.#elements.$list = document.createElement("div");
        this.#elements.$list.classList.add("list");

        this.#elements.$selectionDescription = document.createElement("div");
        this.#elements.$selectionDescription.classList.add("selectionDescription");

        this.#elements.$escapeMessage = document.createElement("div");
        this.#elements.$escapeMessage.classList.add("escapeMessage");
        this.#elements.$escapeMessage.innerText = "Press Escape to go back";

        this.#elements.$busyMessage = document.createElement("div");
        this.#elements.$busyMessage.classList.add("busyMessage", "hidden");
        this.#elements.$busyMessage.setAttribute("role", "status");
        this.#elements.$busyMessage.textContent = "Playing animation…";
        this.#elements.$menu.classList.add("hidden");

        this.#elements.$menu.replaceChildren(
            this.#elements.$landing,
            this.#elements.$list,
            this.#elements.$selectionDescription,
            this.#elements.$busyMessage,
            this.#elements.$escapeMessage,
        );
    }

    getCurrentMenuId() {
        return this.#breadcrumbs.at(-1)?.menuName || null;
    }

    getCurrentMenuData() {
        return this.getActiveMenu() || null;
    }

    getActiveMenu() {
        return this.#breadcrumbs.at(-1)?.definition;
    }

    isOpenInBreadcrumbs(menuName) {
        return Boolean(this.#breadcrumbs.find((b) => b.menuName === menuName));
    }

    isOpen() {
        return this.#isOpen;
    }

    isFocused() {
        return this.isOpen() && this.#isFocused;
    }

    open(definition, menuData, onClose) {
        if (!definition || typeof definition !== "object") {
            console.error("A menu definition is required", { definition });
            return;
        }
        const parent = this.#breadcrumbs.at(-1);
        menuData = menuData ?? parent?.menuData ?? {};
        const activeMenu = {
            ...definition,
            getOptions: definition.getOptions || (
                () => definition.options || []
            ),
        };
        const leader = menuData.leader || menuData.entity?.leader;
        let title = typeof definition.title === "function"
            ? definition.title(menuData) : definition.title;
        title = title || (parent ? "" : (
            leader?.name || menuData.entity?.name || "Menu"
        ));
        let portrait = Object.hasOwn(definition, "portrait")
            ? definition.portrait
            : (parent ? parent.portrait : leader?.portrait || null);
        if (typeof portrait === "function") {
            portrait = portrait(menuData);
        }
        if (typeof portrait === "string") {
            portrait = { name: portrait };
        }
        if (portrait) {
            portrait = { text: leader?.name || title, ...portrait };
        }
        this.#cancelPortrait();
        this.#isOpen = true;
        const breadcrumb = {
            menuName: definition.id || `menu_${++this.#nextMenuId}`,
            definition: activeMenu,
            direct: true,
            title,
            portrait,
            menuData,
            selectionIndex: this.#selectionIndex,
            currentPage: this.#currentPage,
        };

        if (typeof onClose === "function") {
            breadcrumb.onClose = onClose;
        }

        this.#breadcrumbs.push(breadcrumb);

        this.#selectionIndex = 0; // Reset selection index
        this.#currentPage = 0; // Reset to the first page

        // @TODO Adjust selectors
        this.#elements.$menu.classList.remove("hidden");
        this.#elements.$selectionDescription.textContent = "";

        this.#onOpen?.(menuData);
        activeMenu.onOpen?.(menuData);
        this.#restorePortrait();
        this.focus();
        this.render();
    }

    close() {
        this.#cancelPortrait();
        const menuData = this.getMenuData();
        const previousMenu = this.#breadcrumbs.pop();

        if (previousMenu) {
            if (typeof previousMenu.onClose === "function") {
                previousMenu.onClose(menuData);
            }
            previousMenu.definition.onClose?.(menuData);
            this.#selectionIndex = previousMenu.selectionIndex;
            this.#currentPage = previousMenu.currentPage;
        }

        if (this.#breadcrumbs.length === 0) {
            this.#elements.$menu.classList.add("hidden");
            this.#isOpen = false;

            this.#onClose?.(menuData);
        } else {
            this.#onCancel?.(menuData);
        }
        if (previousMenu?.direct && !this.#breadcrumbs.length) {
            this.#getPresenter()?.hide();
            this.#portraitSignature = null;
        }
        this.#restorePortrait();
        this.render();
    }

    closeThrough(menuName) {
        while (this.#breadcrumbs.length > 0) {
            const lastMenu = this.getCurrentMenuId() === menuName;
            this.close();

            if (lastMenu) {
                break;
            }
        }

        this.render();
    }

    closeAll() {
        this.#cancelPortrait("cancelled", true);
        const managedPortrait = this.#breadcrumbs.some(frame => frame.direct);
        while (this.#breadcrumbs.length > 0) {
            const previousMenu = this.#breadcrumbs.pop();
            if (typeof previousMenu.onClose === "function") {
                previousMenu.onClose(previousMenu.menuData);
            }
            previousMenu.definition.onClose?.(previousMenu.menuData);
        }
        this.#elements.$menu.classList.add("hidden");
        this.#isOpen = false;
        this.#onClose?.();
        if (managedPortrait) {
            this.#getPresenter()?.hide();
        }
    }

    highlightOption(index) {
        this.#selectionIndex = index;
    }

    getMenuData() {
        return this.#breadcrumbs.at(-1)?.menuData || {};
    }

    getItemsPerPage() {
        const itemsPerPageOverride =
            parseInt(this.getActiveMenu()?.itemsPerPage || 0, 10);

        return itemsPerPageOverride > 0
            ? itemsPerPageOverride
            : this.#defaultItemsPerPage;
    }

    getTotalPages() {
        const menuData = this.getMenuData();
        const optionsLength =
            this.getActiveMenu()?.getOptions(menuData)?.length || 0;
        return Math.ceil(optionsLength / this.getItemsPerPage());
    }

    getPagination() {
        const menuData = this.getMenuData();
        const options = this.getActiveMenu()?.getOptions(menuData);
        const itemsPerPage = this.getItemsPerPage();
        const totalPages = this.getTotalPages();
        const itemsOnCurrentPage = (this.#currentPage + 1) >= totalPages
            ? ((options?.length % itemsPerPage) || itemsPerPage)
            : itemsPerPage;

        return {
            itemsPerPage,
            itemsOnCurrentPage,
            currentPage: this.#currentPage,
            totalPages,
            index: this.#currentPage * itemsPerPage,
            hasNextPage: this.#currentPage < totalPages - 1,
            hasPreviousPage: this.#currentPage > 0,
        };
    }

    getFullTitle() {
        if (! this.#isOpen) {
            return null;
        }

        return this.#breadcrumbs.map(frame => {
            if (frame.direct) {
                return frame.title;
            }
            const title = frame.definition.title;
            return (typeof title === "function"
                ? title(frame.menuData) : title) || "???";
        }).filter(Boolean).join(" > ");
    }

    #optionIsDisabled(option, menuData) {
        return Boolean(
            typeof option?.disabled === "function"
                ? option.disabled(menuData)
                : option?.disabled
        );
    }

    render() {
        const activeMenu = this.getActiveMenu();
        if (typeof activeMenu === "undefined") {
            return;
        }

        const menuData = this.getMenuData();
        const options = activeMenu.getOptions(menuData);

        const itemsPerPage = this.getItemsPerPage();
        const totalPages = this.getTotalPages();
        const startIndex = this.#currentPage * itemsPerPage;
        const endIndex = startIndex + itemsPerPage;
        const paginatedOptions = options.slice(startIndex, endIndex);
        const direct = this.#breadcrumbs.at(-1).direct;
        this.#elements.$landing.style.whiteSpace = direct ? "pre-wrap" : "";
        if (direct) {
            this.#elements.$landing.textContent =
                typeof activeMenu.text === "function"
                    ? activeMenu.text(menuData) : activeMenu.text || "";
        } else {
            this.#elements.$landing.innerHTML =
                `<div>${activeMenu?.landingHtml?.(menuData) || ""}</div>`;
        }
        this.#elements.$selectionDescription.textContent = "";

        // @TODO Have the menu list scroll rather than use pagination
        //       Pagination can be visually subtle and confusing for players
        const paginationText = totalPages > 1 ? (
            (this.#currentPage > 0 ? "◀ " : "  ") +
            `Page ${this.#currentPage + 1} of ${totalPages}` +
            (this.#currentPage + 1 < totalPages ? " ▶" : "  ")
        ) : "";

        const $list = document.createElement("div");
        $list.className = "list";

        const $pageNumber = document.createElement("div");
        $pageNumber.className = "pageNumber";
        $pageNumber.innerText = paginationText;
        $list.appendChild($pageNumber);

        // Render the options for the current page
        paginatedOptions.forEach((option, index) => {
            const isSelectedLine = index === this.#selectionIndex;
            const isDisabled = this.#optionIsDisabled(option, menuData);
            const classes = [
                "option",
                ...(isSelectedLine ? ["selected"] : []),
                ...(isDisabled ? ["disabled"] : []),
            ];

            const $option = document.createElement("span");
            $option.classList.add(...classes);
            $option.dataset.index = index;
            $option.dataset.optionId = option.id;
            if (direct) {
                $option.setAttribute("role", "button");
                $option.setAttribute("aria-label", option.displayText);
                $option.setAttribute("aria-disabled", String(isDisabled));
                $option.tabIndex = isDisabled ? -1 : 0;
                $option.onfocus = () => this.setSelection(index);
            }

            $option.onmouseover = () => this.setSelection(index);
            $option.onclick = () => this.select(index);

            const trailText = option.trailText ? `${option.trailText}` : "";

            const maxLineLength = 56; // Max "." trail width
            const repetitionLength = Math.max(
                0,
                maxLineLength - option.displayText.length - trailText.length - 4
            );

            const dots = trailText
                ? ".".repeat(repetitionLength)
                : "";

            const $cursor = document.createElement("span");
            $cursor.className = "cursor";
            $option.append($cursor);

            const $text = document.createElement("span");
            $text.className = "text";
            const optionClassName = option.className || (
                isDisabled ? "muted" : null
            );
            if (optionClassName) {
                $text.classList.add(optionClassName);
            }

            const $displayText = document.createElement("span");
            $displayText.textContent = option.displayText;
            $text.append($displayText);

            if (dots.length > 0) {
                const $dots = document.createElement("span");
                $dots.classList.add("gray");
                $dots.textContent = dots;
                $text.append($dots);
            }

            if (trailText.length > 0) {
                const $trailText = document.createElement("span");
                $trailText.textContent = trailText;
                $text.append($trailText);
            }

            if (option.progressBar) {
                const $bar = document.createElement("progress-bar");
                $bar.setAttribute("value", String(option.progressBar.value));
                $bar.setAttribute("max", String(option.progressBar.max));
                $bar.setAttribute("label", option.progressBar.label ?? "PP");
                $text.append($bar);
            }
            $option.append($text);
            $list.appendChild($option);

            if (isSelectedLine) {
                this.#setDescription(option.description);
                option.onHighlight?.(menuData);
            }
        });

        this.#elements.$list.replaceWith($list);
        this.#elements.$list = $list; // Make sure the reference is updated too
        this.#syncBusyPresentation();

        this.checkIfEscapeIsDisabled(activeMenu)
            ? this.#elements.$escapeMessage.classList.add("hidden")
            : this.#elements.$escapeMessage.classList.remove("hidden");
    }

    #setDescription(description) {
        const property = this.#breadcrumbs.at(-1)?.direct
            ? "textContent" : "innerHTML";
        this.#elements.$selectionDescription.style.whiteSpace =
            property === "textContent" ? "pre-wrap" : "";
        this.#elements.$selectionDescription[property] = description || "";
    }

    checkIfEscapeIsDisabled(activeMenu = null) {
        activeMenu = activeMenu || this.getActiveMenu();

        return Boolean(
            typeof activeMenu?.escapeDisabled === "function"
                ? activeMenu.escapeDisabled(this.getMenuData())
                : (activeMenu?.escapeDisabled || false)
        );
    }

    getItemIndex() {
        const offset = this.getItemsPerPage() * this.#currentPage;
        return offset + this.#selectionIndex;
    }

    refreshList() {
        const menuData = this.getMenuData();

        for (const $el of this.#elements.$list.children) {
            if (! $el.classList.contains("option")) {
                continue;
            }

            if (parseInt($el.dataset.index, 10) === this.#selectionIndex) {
                $el.classList.add("selected");
                const options = this.getActiveMenu().getOptions(menuData);
                this.#setDescription(options[this.getItemIndex()]?.description);
                options[this.getItemIndex()]?.onHighlight?.(menuData);
            } else if ($el.classList.contains("selected")) {
                $el.classList.remove("selected");
            }
        };
    }

    selectPreviousItem() {
        this.setSelection(
            this.#selectionIndex <= 0
                ? this.getPagination().itemsOnCurrentPage - 1
                : this.#selectionIndex - 1
        );
    }

    selectNextItem() {
        this.setSelection(
            this.#selectionIndex >= this.getPagination().itemsOnCurrentPage - 1
                ? 0
                : this.#selectionIndex + 1
        );
    }

    previousPage() {
        if (this.#portraitPlayback) {
            return;
        }
        if (this.#currentPage > 0) {
            this.#currentPage--;
            this.#selectionIndex = 0; // Reset selection index on page change
            this.render();
            this.#onPageChange?.();
            this.#onHighlight?.();
        }
    }

    nextPage() {
        if (this.#portraitPlayback) {
            return;
        }
        if (this.#currentPage < this.getPagination().totalPages - 1) {
            this.#currentPage++;
            this.#selectionIndex = 0; // Reset selection index on page change
            this.render();
            this.#onPageChange?.();
            this.#onHighlight?.();
        }
    }

    handleInput(action) {
        if (this.#portraitPlayback && action === "cancel") {
            this.goToPreviousMenu();
            return;
        }
        switch (action) {
            case "cancel":
                const activeMenu = this.getActiveMenu();
                const defaultCloseOption =
                    activeMenu?.defaultCloseOption || null;

                if (defaultCloseOption !== null) {
                    const menuData = this.getMenuData();
                    const closeOptionIndex =
                        activeMenu.getOptions(menuData).findIndex(
                            option => option.id === defaultCloseOption
                        );

                    if (closeOptionIndex === -1) {
                        console.error(
                            "Default close option was set, but no option was " +
                            "matched",
                            { defaultCloseOption, activeMenu }
                        );
                        this.goToPreviousMenu();
                        break;
                    }

                    this.select(closeOptionIndex);
                    break;
                }

                this.goToPreviousMenu();
                break;

            case "up":
                this.selectPreviousItem();
                break;

            case "down":
                this.selectNextItem();
                break;

            case "left":
                this.previousPage();
                break;

            case "right":
                this.nextPage();
                break;

            case "primary":
                this.select();
                break;
        }
    }

    goToPreviousMenu() {
        if (this.checkIfEscapeIsDisabled()) {
            return;
        }

        this.close();
        this.render();
    }

    setSelection(index) {
        if (this.#portraitPlayback) {
            return;
        }
        this.#selectionIndex = parseInt(index, 10);
        this.refreshList();
        this.#onHighlight?.();
    }

    select(index) {
        if (!this.isOpen() || this.#portraitPlayback) {
            return;
        }
        const selectedIndex = typeof index === "undefined"
            ? this.#selectionIndex
            : parseInt(index, 10);
        const activeMenu = this.getActiveMenu();
        const key = this.#currentPage * this.getItemsPerPage() + selectedIndex;
        const menuData = this.getMenuData();
        const selectedOption = activeMenu.getOptions(menuData)?.[key];
        if (!selectedOption) {
            return;
        }
        const selectedOptionId = selectedOption.id;
        if (this.#optionIsDisabled(selectedOption, menuData)) {
            return;
        }
        if (selectedOptionId === "_back") {
            this.close();
        } else if (selectedOptionId === "_exitAll") {
            this.closeAll();
        } else {
            if (selectedOption.select) {
                selectedOption.select(menuData, this);
            } else {
                activeMenu.select?.(selectedOptionId, this);
            }
            this.#onSelect?.();
        }

        this.render();
    }
};
