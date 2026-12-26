# Menu foundation

This update prepares Menu for inline BAStard interactions. It does not yet
add BAStard `menu` grammar or replace dialog, prompt, or input presentation.
Settings and existing named interactions retain their compatibility path.

## Direct definitions

Open a definition without registering it first:

```js
menu.open({
    id: "merchant",
    text: "Welcome. What would you like?",
    options: [
        {
            id: "buy",
            displayText: "Buy",
            description: "Browse this merchant's goods.",
            select(data, activeMenu) {
                activeMenu.open({
                    title: "Buy",
                    text: "Stock browsing will be connected separately.",
                    options: [{ id: "_back", displayText: "Back" }],
                });
            },
        },
        { id: "_exitAll", displayText: "Leave" },
    ],
}, { entity: merchantEntity });
```

A definition supports `options` or the existing `getOptions(data)` function.
An option's `select(data, menu)` callback takes precedence over the definition's
legacy `select(optionId, menu)` dispatcher. `_back` and `_exitAll` retain their
built-in navigation. Option actions refresh the menu and do not automatically
close it. Empty menus can still be closed with Escape unless escape is disabled.

Breadcrumbs retain the opened definition, interaction data, selection, and page.
Changing the compatibility registry cannot change an already opened definition.
Direct children inherit interaction data when the second argument is omitted.
`onClose` receives that frame's data, including when closing the whole stack.

## Titles and portraits

A direct root title defaults to `data.leader.name`, then
`data.entity.leader.name`, then `data.entity.name`, then `Menu`.
An explicit title can be a string or function of interaction data.
An untitled child adds no breadcrumb segment.

A root portrait defaults to the leader's portrait. A portrait can be an animation
name, `{ name, text, tint, flipped }`, or a function of interaction data.
An omitted child portrait inherits the parent's; `portrait: null` hides it.
Going Back restores the parent's presentation. Names refer to animations already
loaded by the existing Portrait renderer; this does not add asset loading.

Direct menu body text and descriptions are plain text. Named legacy menus keep
`landingHtml` and HTML descriptions for compatibility.

## Temporary animations

```js
const outcome = await menu.playPortrait("erokPet", { text: "Erok" });
```

The animation plays one forward cycle even when its idle definition loops.
Completion follows the configured frame durations, with no hardcoded timeout.
The active menu's portrait is restored after completion. Opening or closing a
menu cancels its temporary animation; a late completion cannot alter another
frame. Option activation is blocked during the temporary animation; Back still
works. Outcomes are `completed`, `cancelled`, `replaced`, or `failed`.

`Portrait.playOnce(name, options)` supplies the cancellable playback Promise;
its `.cancel()` method stops only that playback.

Tests or alternate renderers can call `menu.setPortraitPresenter({ show, hide,
play })`. `play` returns a Promise with an optional `.cancel()` method.

## System-menu integration

BAStard and generated commerce menus use direct definitions through the
presentation adapter. Settings, inventory, equipment, and stat allocation now
use the same direct-definition interface through `SystemMenus`. The named menu
repository and legacy authored interaction definitions have been removed.

Merchant stock and pricing remain a separate engine-owned integration.
