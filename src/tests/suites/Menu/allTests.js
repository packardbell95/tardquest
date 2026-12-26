// Tests for Menu
function Menu_allTests()
{
    const menu = new Menu(document.createElement("div"));
    const createMenu = title => ({
        title,
        getOptions: () => [{ id: "_back", displayText: "Back" }],
        select: () => {},
    });
    const menus = {
        foo: createMenu("Foo"),
        bar: createMenu("Bar"),
        baz: createMenu("Baz"),
        quux: createMenu("Quux"),
    };

    test(
        "Getting a menu's full title",
        () => {
            Assert.isNull(
                menu.getFullTitle(),
                "The menu's title is null because the menu is not open"
            );

            menu.open(menus.foo);
            Assert.equals(
                "Foo",
                menu.getFullTitle(),
                "One menu is open"
            );

            menu.open(menus.bar);
            Assert.equals(
                "Foo > Bar",
                menu.getFullTitle(),
                "Two menus are open"
            );

            menu.open(menus.baz);
            menu.open(menus.quux);
            Assert.equals(
                "Foo > Bar > Baz > Quux",
                menu.getFullTitle(),
                "Four menus are open"
            );

            menu.close();
            Assert.equals(
                "Foo > Bar > Baz",
                menu.getFullTitle(),
                "Three menus are open"
            );

            menu.open(menus.foo);
            menu.open(menus.bar);
            menu.open(menus.baz);
            Assert.equals(
                "Foo > Bar > Baz > Foo > Bar > Baz",
                menu.getFullTitle(),
                "Six menus are open, including duplicates"
            );

            menu.closeAll();
            Assert.isNull(
                menu.getFullTitle(),
                "The menu has been closed"
            );
        },
    );
}
