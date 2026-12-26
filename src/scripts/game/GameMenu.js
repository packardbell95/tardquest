"use strict";

const menu = new Menu();
menu.setMenuElement(document.getElementById("menu"));
menu.setDefaultItemsPerPage(15);
menu.setOnOpen(() => {
    document.getElementById("scene").classList.add("hidden");
    InventorySidebar.close();
    GameControl.update();
    updateViewportHeader();
    pauseAmbientSfx();
});
menu.setOnPageChange(() => GameControl.update());
menu.setOnHighlight(() => playSFX("uiOption"));
menu.setOnSelect(() => {
    playSFX("uiSelect");
    GameControl.update();
    updateViewportHeader();
});
menu.setOnCancel(() => {
    playSFX("uiCancel");
    GameControl.update();
    updateViewportHeader();
});
menu.setOnClose(() => {
    document.getElementById("scene").classList.remove("hidden");
    InventorySidebar.open("main");
    GameControl.update();
    updateViewportHeader();
    render();
    if (! BattleSystem.isActive && ! TITLE_SCREEN.isActive) {
        resumeAmbientSfx();
    }
});
