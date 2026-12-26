# Menu system refactor

The shared `Menu` class now accepts direct definition objects exclusively.
Named registration through `setMenus()` has been removed.

## Runtime files

- `GameMenu.js` creates the shared menu and configures game-wide lifecycle
  callbacks.
- `MenuStats.js` renders equipment comparisons and requirements.
- `SystemMenus.js` owns Settings, Inventory/Equipment, and Stat Allocation.
- `BAStardMenuAdapter.js` continues to open script-authored direct menus.

External game code should use these entry points:

```js
SystemMenus.openSettings();
SystemMenus.openInventory();
SystemMenus.openStatAllocation();
```

Legacy Merchant, Gambler, Erok, Pigeon, and Treasure Chest menu definitions
were removed. Their factory-created entities no longer install automatic Touch
handlers; authored worlds can provide those interactions through BAStard.

The obsolete `scripts/gamepad.js` predecessor was also removed. Input remains
routed through `TqGamepad.js` and `PlayerInput.js`.
