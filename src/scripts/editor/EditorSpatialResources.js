"use strict";

// Map-owned metadata. This layer never creates runtime entities or terrain.
(() => {
    const originalInitialize = Editor.initialize;
    const originalRender = Editor.renderMap;
    const originalCellRender = Editor.renderMapCell;
    const originalInspector = Editor.updateMapEntityInspector;
    const originalSelectMap = Editor.selectMap;
    const originalSetLayer = Editor.setMapEditingLayer;
    const originalSelectSidebar = Editor.selectMapSidebarTab;
    const originalDelete = Editor.deleteSelectedMapContent;
    const state = { mapId: null, waypointId: "", routeId: "", append: false };
    const selections = new Map();
    const deletedRouteIds = new WeakMap();
    const waypointCellTitles = new Map();
    let restoringHistory = false;
    let gesture = null;
    const element = id => document.getElementById(id);
    const map = () => Editor.getCurrentMap();
    const make = (tag, text) => { const node = document.createElement(tag); if (text) node.textContent = text; return node; };
    const input = (id, label, type = "text") => {
        const field = make("input");
        field.id = id;
        field.type = type;
        return Editor.createDefinitionControl(label, field);
    };
    const button = (label, action) => { const node = make("button", label); node.type = "button"; node.addEventListener("click", action); return node; };
    const select = (id, items, selected) => {
        const field = element(id); field.replaceChildren();
        if (id !== "spatialRoute") field.add(new Option("Choose…", ""));
        for (const item of items) field.add(new Option(`${item.name} (${item.id})`, item.id));
        field.value = selected;
    };
    const snapshot = gameMap => ({
        waypoints: gameMap.waypoints,
        routes: gameMap.routes,
        bindings: gameMap.entityPlacements.map(placement => ({
            id: placement.id,
            ...Object.fromEntries(["homeWaypointId", "patrolRouteId"]
                .filter(key => placement.properties[key] !== undefined)
                .map(key => [key, placement.properties[key]])),
        })),
    });
    const selectedIds = () => ({ waypointId: state.waypointId, routeId: state.routeId });
    const routePositions = (route, waypointId) => (route?.waypointIds ?? [])
        .flatMap((id, index) => id === waypointId ? [index + 1] : []);
    // Keep labels deterministic; the cell title and accessible image name carry
    // every occurrence, including those omitted from this compact label.
    Editor.formatWaypointRouteMarker = positions => {
        if (!positions.length) return "◆";
        const numbers = positions.length <= 2 ? positions.join(",")
            : `${positions[0]}…${positions.at(-1)}`;
        return `◆${numbers.length <= 5 ? numbers : `${positions[0]}…`}`;
    };
    function restoreCellTitle(cell) {
        const saved = waypointCellTitles.get(cell);
        if (!saved) return;
        if (cell.getAttribute("title") === saved.assigned) {
            if (saved.before === null) cell.removeAttribute("title");
            else cell.setAttribute("title", saved.before);
        }
        waypointCellTitles.delete(cell);
    }
    function describeWaypointCell(cell, id, description) {
        if (!waypointCellTitles.has(cell)) waypointCellTitles.set(cell, {
            before: cell.getAttribute("title"), descriptions: new Map(), assigned: null,
        });
        const saved = waypointCellTitles.get(cell);
        saved.descriptions.set(id, description);
        saved.assigned = [saved.before, ...saved.descriptions.values()].filter(Boolean).join("\n");
        cell.title = saved.assigned;
    }
    function changed() {
        refresh();
        Editor.renderMap();
        Editor.updateMapEntityInspector();
        Editor.queueTestPreviewWorldUpdate();
        Editor.scheduleInformationArchitectureUpdate?.();
    }
    function commit(label, next, selection = selectedIds()) {
        const gameMap = map(), before = snapshot(gameMap), selectionBefore = selectedIds();
        if (JSON.stringify(before) === JSON.stringify(next)) return true;
        if (!gameMap.replaceSpatialResources(next)) return false;
        Object.assign(state, selection);
        Editor.recordMapEditTransaction({ type: "spatial", label, mapId: gameMap.id,
            before, after: snapshot(gameMap), selectionBefore, selectionAfter: selectedIds() });
        changed();
        return true;
    }
    Editor.restoreSpatialEditTransaction = function(transaction, property) {
        if (!["before", "after"].includes(property)) return false;
        const gameMap = this.world.getMap(transaction.mapId);
        const expected = transaction[property === "before" ? "after" : "before"];
        if (!gameMap || JSON.stringify(snapshot(gameMap)) !== JSON.stringify(expected) ||
            !gameMap.replaceSpatialResources(transaction[property])) return false;
        restoringHistory = true;
        try {
            if (this.currentMapId !== gameMap.id) this.selectMap(gameMap.id);
        } finally { restoringHistory = false; }
        state.append = false;
        Object.assign(state, transaction[property === "before" ? "selectionBefore" : "selectionAfter"]);
        changed();
        this.announceMapEditingStatus(`${property === "before" ? "Undid" : "Redid"} ${transaction.label}.`);
        return true;
    };
    Editor.updateSpatialResourceVisibility = function() {
        const active = this.mapEditing.layer === "waypoints";
        if (element("spatialResources")) element("spatialResources").hidden = !active;
        if (!active || this.mapEditing.tool !== "select") state.append = false;
        if (gesture && (!active || gesture.tool !== this.mapEditing.tool || gesture.map !== map())) {
            const grid = element("map");
            if (grid.hasPointerCapture(gesture.pointerId)) grid.releasePointerCapture(gesture.pointerId);
            gesture = null;
        }
        if (element("appendRouteStops")) element("appendRouteStops").textContent =
            state.append ? "Finish adding stops" : "Add stops by clicking waypoints";
    };
    function feedback(message = "", field = null) {
        element("waypointFeedback").textContent = message;
        for (const id of ["waypointId", "waypointName", "waypointX", "waypointY"]) {
            element(id).setAttribute("aria-invalid", String(id === field));
        }
    }
    function commitWaypoint() {
        const old = map()?.getWaypoint(state.waypointId);
        if (!old) return;
        const id = element("waypointId").value.trim();
        if (!GameMap.isSpatialResourceId(id)) return feedback("Use an ID starting with a letter or underscore, followed by letters, numbers, underscores or hyphens (up to 128 characters).", "waypointId");
        if (id !== old.id && map().getWaypoint(id)) return feedback("That waypoint ID already exists.", "waypointId");
        const point = { id, name: element("waypointName").value };
        for (const key of ["x", "y"]) {
            const field = `waypoint${key.toUpperCase()}`, value = element(field).value.trim();
            const number = Number(value), limit = key === "x" ? map().width : map().height;
            if (!value || !Number.isInteger(number) || number < 0 || number >= limit)
                return feedback(`Use an integer ${key.toUpperCase()} coordinate from 0 to ${limit - 1}.`, field);
            point[key] = number;
        }
        const next = snapshot(map());
        next.waypoints = next.waypoints.map(entry => entry.id === old.id ? point : entry);
        for (const route of next.routes) route.waypointIds = route.waypointIds.map(stop => stop === old.id ? id : stop);
        for (const binding of next.bindings) if (binding.homeWaypointId === old.id) binding.homeWaypointId = id;
        if (!commit("edit waypoint", next, { ...selectedIds(), waypointId: id }))
            return feedback("Could not save this waypoint. Check its values and try again.");
        feedback();
    }
    function routeFeedback(message = "", field = null) {
        element("routeFeedback").textContent = message;
        for (const id of ["routeId", "routeName"]) element(id).setAttribute("aria-invalid", String(id === field));
    }
    function generatedRoute(data, excluded = []) {
        const reserved = new Set([...data.routes.map(route => route.id),
            ...data.bindings.map(binding => binding.patrolRouteId),
            ...(deletedRouteIds.get(map()) ?? []), ...excluded]);
        let index = 1;
        while (reserved.has(`route_${index}`)) ++index;
        return { id: `route_${index}`, name: `Route ${index}`, waypointIds: [] };
    }
    function createRoute() {
        const next = snapshot(map()), route = generatedRoute(next);
        next.routes.push(route);
        if (!commit("add route", next, { ...selectedIds(), routeId: route.id })) {
            routeFeedback("Could not create a route. A map supports at most 10,000 routes.");
            return false;
        }
        state.append = false;
        refresh(); routeFeedback();
        return true;
    }
    // Called only by deliberate entry/actions, never by refresh or drawing.
    function ensureSelectedRoute() {
        if (restoringHistory || !element("spatialResources") || !map() ||
            Editor.mapEditing.layer !== "waypoints" || !Editor.isMapTabActive() ||
            Editor.mapSidebarTab !== "edit") return false;
        refresh();
        if (map().getRoute(state.routeId)) return true;
        return createRoute();
    }
    function commitRoute() {
        const old = map()?.getRoute(state.routeId);
        if (!old) return;
        const id = element("routeId").value.trim();
        if (!GameMap.isSpatialResourceId(id))
            return routeFeedback("Use an ID starting with a letter or underscore, followed by letters, numbers, underscores or hyphens (up to 128 characters).", "routeId");
        if (id !== old.id && map().getRoute(id)) return routeFeedback("That route ID already exists.", "routeId");
        const next = snapshot(map()), route = { ...old, id, name: element("routeName").value };
        next.routes = next.routes.map(entry => entry.id === old.id ? route : entry);
        for (const binding of next.bindings) if (binding.patrolRouteId === old.id) binding.patrolRouteId = id;
        if (!commit("edit route", next, { ...selectedIds(), routeId: id }))
            return routeFeedback("Could not save this route. Check its values and try again.");
        routeFeedback();
    }
    function autoCommitFields(root, ids, feedbackId, action) {
        for (const id of ids) {
            const field = root.querySelector(`#${id}`);
            field.setAttribute("aria-describedby", feedbackId);
            let composing = false;
            field.addEventListener("compositionstart", () => { composing = true; });
            field.addEventListener("compositionend", () => { composing = false; });
            field.addEventListener("change", () => { if (!composing) action(); });
            field.addEventListener("blur", () => { if (!composing) action(); });
            field.addEventListener("keydown", event => {
                if (event.key === "Enter" && !event.isComposing && !composing) {
                    event.preventDefault(); action();
                }
            });
        }
    }
    function createWaypoint(cell) {
        let index = 1;
        while (map().getWaypoint(`waypoint_${index}`)) ++index;
        const point = { id: `waypoint_${index}`, name: `Waypoint ${index}`, ...cell };
        const next = snapshot(map()); next.waypoints.push(point);
        if (!commit("add waypoint", next, { ...selectedIds(), waypointId: point.id })) {
            feedback("Could not add a waypoint. The map supports at most 10,000 waypoints.");
            return null;
        }
        feedback();
        return point;
    }
    Editor.applySpatialMapOperation = function(x, y, context) {
        if (!map()?.inBounds(x, y)) return false;
        const point = map().waypoints.find(point => point.x === x && point.y === y);
        if (["erase", "clear"].includes(context?.operation)) {
            if (!point) return false;
            state.waypointId = point.id; remove("waypoint"); return true;
        }
        if (context?.operation === "paint" && !point) return Boolean(createWaypoint({ x, y }));
        if (point && ["select", "paint"].includes(context?.operation)) {
            state.waypointId = point.id; refresh(); draw(); return true;
        }
        return false;
    };
    Editor.deleteSelectedMapContent = function(...args) {
        if (this.mapEditing.layer !== "waypoints") return originalDelete.apply(this, args);
        return this.applySpatialMapOperation(this.mapSelection.x, this.mapSelection.y, { operation: "clear" });
    };
    function references(id, kind) {
        const result = [];
        if (kind === "waypoint") for (const route of map().routes) {
            if (route.waypointIds.includes(id)) result.push(`Route: ${route.name}`);
        }
        for (const placement of map().entityPlacements) {
            if (placement.properties[kind === "waypoint" ? "homeWaypointId" : "patrolRouteId"] === id)
                result.push(`Placement: ${placement.id}`);
        }
        // Literal references are discoverable; dynamic expressions cannot be inferred.
        const visit = (value, path) => {
            if (!value || typeof value !== "object") return;
            for (const [key, child] of Object.entries(value)) {
                if (key === "source" && typeof child === "string" &&
                    (child.includes(`"${id}"`) || child.includes(`'${id}'`))) result.push(`Possible script reference (review): ${path}`);
                else if (child && typeof child === "object") visit(child, `${path}.${key}`);
            }
        };
        visit(Editor.world.toData(), "World");
        return result;
    }
    function remove(kind) {
        const id = state[kind + "Id"]; if (!id) return;
        const refs = references(id, kind);
        if (!window.confirm(`Delete ${kind} ${id}?${refs.length ? "\nReferences will need repair:\n" + refs.join("\n") : ""}`)) return;
        const next = snapshot(map());
        const key = kind === "waypoint" ? "waypoints" : "routes";
        const deletedIndex = next[key].findIndex(entry => entry.id === id);
        next[key] = next[key].filter(entry => entry.id !== id);
        let selectedId = kind === "waypoint"
            ? next.waypoints[Math.max(0, deletedIndex - 1)]?.id ?? ""
            : "";
        if (kind === "route") {
            if (!next.routes.length) next.routes.push(generatedRoute(next, [id]));
            selectedId = next.routes[0].id;
        }
        if (commit(`delete ${kind}`, next, { ...selectedIds(), [kind + "Id"]: selectedId }) && kind === "route") {
            if (!deletedRouteIds.has(map())) deletedRouteIds.set(map(), new Set());
            deletedRouteIds.get(map()).add(id);
            state.append = false; refresh();
        }
    }
    let lastSignature = "";
    let lastPointSignature = "", lastRouteSignature = "";
    function refresh(force = false) {
        Editor.updateSpatialResourceVisibility();
        if (!element("spatialResources")) return;
        if (state.mapId !== (map()?.id ?? null)) {
            if (state.mapId) selections.set(state.mapId, selectedIds());
            state.mapId = map()?.id ?? null;
            Object.assign(state, selections.get(state.mapId) ?? { waypointId: "", routeId: "" });
            state.append = false;
            force = true;
        }
        if (!map()) { element("spatialResources").hidden = true; return; }
        if (!map().getWaypoint(state.waypointId)) state.waypointId = "";
        if (!map().getRoute(state.routeId)) { state.routeId = map().routes[0]?.id ?? ""; state.append = false; }
        const signature = JSON.stringify([state, map().waypoints, map().routes, map().entityPlacements.map(p => [p.id, p.properties.homeWaypointId, p.properties.patrolRouteId])]);
        if (!force && signature === lastSignature) return;
        lastSignature = signature;
        select("spatialWaypoint", map().waypoints, state.waypointId);
        select("spatialRoute", map().routes, state.routeId);
        const point = map().getWaypoint(state.waypointId);
        const pointSignature = JSON.stringify([state.mapId, point]);
        if (force || pointSignature !== lastPointSignature) {
            for (const [key, id] of [["id", "waypointId"], ["name", "waypointName"], ["x", "waypointX"], ["y", "waypointY"]]) {
                const field = element(id), value = String(point?.[key] ?? "");
                if (field.value !== value) field.value = value;
                field.disabled = !point;
            }
            feedback(); lastPointSignature = pointSignature;
        }
        const route = map().getRoute(state.routeId);
        const routeSignature = JSON.stringify([state.mapId, route]);
        if (force || routeSignature !== lastRouteSignature) {
            for (const [id, value] of [["routeId", route?.id ?? ""], ["routeName", route?.name ?? ""]]) {
                if (element(id).value !== value) element(id).value = value;
                element(id).disabled = !route;
            }
            routeFeedback();
            lastRouteSignature = routeSignature;
        }
        element("appendRouteStops").textContent = state.append ? "Finish adding stops" : "Add stops by clicking waypoints";
        const stops = element("routeStops"); stops.replaceChildren();
        const selectedWaypoint = map().getWaypoint(state.waypointId);
        for (const [index, id] of (route?.waypointIds ?? []).entries()) {
            const row = make("li");
            const selected = Boolean(selectedWaypoint) && id === state.waypointId;
            row.classList.toggle("selected-waypoint-stop", selected);
            if (selected) row.setAttribute("aria-description", `Stop ${index + 1} uses the selected waypoint ${id}.`);
            const name = `${map().getWaypoint(id)?.name ?? "Missing waypoint"} (${id})`;
            const content = make("div"); content.className = "route-stop-row";
            const label = make("span", map().getWaypoint(id)?.name ?? "Missing waypoint");
            label.className = "route-stop-name"; label.title = label.textContent;
            const identifier = make("code", id); identifier.title = id;
            const actions = make("div");
            actions.className = "editor-field-actions";
            content.append(label, identifier, actions); row.append(content);
            for (const [label, offset] of [["▴", -1], ["▾", 1], ["×", 0]]) {
                const control = button(label, () => {
                    const next = map().getRoute(state.routeId);
                    if (! next) {
                        return;
                    }
                    if (offset === 0) {
                        const confirmation = `Remove stop ${index + 1}: ${name} ` +
                            `from route ${next.name} (${next.id})?`;
                        if (! window.confirm(confirmation)) {
                            return;
                        }
                        next.waypointIds.splice(index, 1);
                    } else if (index + offset >= 0 &&
                        index + offset < next.waypointIds.length) {
                        [next.waypointIds[index], next.waypointIds[index + offset]] =
                            [next.waypointIds[index + offset],
                                next.waypointIds[index]];
                    }
                    const data = snapshot(map());
                    data.routes = data.routes.map(route => route.id === next.id ? next : route);
                    commit("edit route stops", data);
                });
                control.setAttribute("aria-label", `${offset ? "Move " : "Remove "}stop ${index + 1}${offset ? offset < 0 ? " up" : " down" : ""}: ${name}`);
                control.title = offset === 0 ? "Remove stop" :
                    offset < 0 ? "Move stop up" : "Move stop down";
                if (offset === 0) {
                    control.classList.add("route-stop-remove");
                }
                control.disabled = offset !== 0 &&
                    (index + offset < 0 || index + offset >= route.waypointIds.length);
                actions.append(control);
            }
            stops.append(row);
        }
        const problems = [];
        for (const route of map().routes) for (const [index, id] of route.waypointIds.entries())
            if (!map().getWaypoint(id)) problems.push({ kind: "waypoint", routeId: route.id, id, field: `stop ${index + 1}` });
        for (const placement of map().entityPlacements) {
            for (const [key, getter] of [["homeWaypointId", "getWaypoint"], ["patrolRouteId", "getRoute"]]) {
                const id = placement.properties[key];
                if (id && !map()[getter](id)) problems.push({ kind: getter === "getWaypoint" ? "waypoint" : "route", placementId: placement.id, id, field: key });
            }
        }
        const kinds = new Set(problems.map(problem => problem.kind));
        const kind = kinds.size === 1 ? problems[0].kind : "spatial";
        element("spatialProblems").hidden = problems.length === 0;
        element("spatialProblems").textContent = `View ${problems.length} broken ${kind} reference${problems.length === 1 ? "" : "s"}`;
        const list = element("spatialProblemList"); list.replaceChildren();
        for (const problem of problems) {
            const row = make("li");
            const description = `${problem.routeId ? `Route ${problem.routeId}` : `Entity ${problem.placementId}`} · ${problem.field}: missing ${problem.kind} ${problem.id}`;
            row.append(button(description, () => {
                element("spatialProblemDialog").close();
                if (problem.routeId) {
                    state.routeId = problem.routeId; refresh(); draw();
                    const stop = element("routeStops").children[Number(problem.field.split(" ")[1]) - 1];
                    stop?.scrollIntoView({ block: "nearest" });
                    stop?.querySelector("button:not(:disabled)")?.focus();
                } else {
                    Editor.setMapEditingLayer("entities"); Editor.setMapEditingTool("select");
                    const placement = map().getEntityPlacement(problem.placementId);
                    if (placement) Editor.selectMapCell(placement.x, placement.y, { entityPlacementId: placement.id });
                    Editor.mapSelection.entityPlacementId = problem.placementId;
                    Editor.updateMapEntityInspector(); element(problem.field)?.focus();
                }
            })); list.append(row);
        }
    }
    function draw() {
        for (const cell of waypointCellTitles.keys()) restoreCellTitle(cell);
        const grid = element("map"); grid?.querySelectorAll(".spatial-marker, .spatial-route-lines").forEach(node => node.remove());
        if (!grid || !map() || Editor.mapEditing.layer !== "waypoints") return;
        grid.style.position = "relative";
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.classList.add("spatial-route-lines");
        svg.setAttribute("viewBox", `0 0 ${map().width} ${map().height}`);
        svg.setAttribute("preserveAspectRatio", "none");
        svg.setAttribute("aria-hidden", "true");
        // Follow the cell tracks directly, including resizeMap() calls made
        // after drawing. Geometry is in cells; strokes and dashes stay in pixels.
        Object.assign(svg.style, { position: "absolute", inset: "0",
            width: `calc(var(--map-cell-size) * ${map().width})`,
            height: `calc(var(--map-cell-size) * ${map().height})`,
            pointerEvents: "none", overflow: "visible", zIndex: "3" });
        const route = map().getRoute(state.routeId);
        let previous = null;
        for (const id of route?.waypointIds ?? []) {
            const point = map().getWaypoint(id), cell = point && Editor.getMapCellElement(map(), point.x, point.y);
            if (!cell) { previous = null; continue; }
            const center = { x: point.x + 0.5, y: point.y + 0.5 };
            if (previous) { const line = document.createElementNS(svg.namespaceURI, "line");
                for (const [key, value] of Object.entries({ x1: previous.x, y1: previous.y, x2: center.x, y2: center.y, stroke: "#f3be4b", "stroke-width": 2, "stroke-dasharray": "5 4", "vector-effect": "non-scaling-stroke" })) line.setAttribute(key, value);
                svg.append(line);
            } previous = center;
        }
        grid.append(svg);
        for (const point of map().waypoints) drawMarker(point);
    }
    function drawMarker(point) {
            const route = map().getRoute(state.routeId);
            const cell = Editor.getMapCellElement(map(), point.x, point.y); if (!cell) return;
            const positions = routePositions(route, point.id);
            const description = `${point.name} (${point.id}) — ${positions.length
                ? `Route stop${positions.length === 1 ? "" : "s"}: ${positions.join(", ")}`
                : "Not in selected route"}`;
            const marker = make("span", Editor.formatWaypointRouteMarker(positions));
            marker.className = "spatial-marker";
            marker.setAttribute("role", "img"); marker.setAttribute("aria-label", description);
            describeWaypointCell(cell, point.id, description);
            Object.assign(marker.style, { position: "absolute", inset: "0", color: point.id === state.waypointId ? "#fff" : "#f3be4b", background: "#182c4180", pointerEvents: "none" });
            cell.style.position = "relative"; cell.append(marker);
    }
    function mount() {
        const panel = make("fieldset"); panel.id = "spatialResources"; panel.append(make("legend", "Waypoints and routes"));
        const help = make("p", "Select inspects or drags a waypoint. Brush adds one waypoint per click; Eraser removes one. Dashed route links show stop order, not walkable paths."); panel.append(help);
        const waypointFields = make("fieldset");
        waypointFields.className = "spatial-resource-group";
        waypointFields.append(make("legend", "Waypoint"));
        const routeFields = make("fieldset");
        routeFields.className = "spatial-resource-group";
        routeFields.append(make("legend", "Route"));
        panel.append(waypointFields, routeFields);
        for (const [id, title] of [["spatialWaypoint", "Waypoint"], ["spatialRoute", "Route"]]) {
            const field = make("select");
            field.id = id;
            field.setAttribute("aria-label", `Select ${title.toLowerCase()}`);
            (id === "spatialWaypoint" ? waypointFields : routeFields)
                .append(Editor.createDefinitionControl("Select", field));
            field.addEventListener("change", () => {
                if (id === "spatialRoute") state.append = false;
                state[id === "spatialWaypoint" ? "waypointId" : "routeId"] = field.value;
                refresh(); draw();
            });
        }
        waypointFields.append(input("waypointId", "ID"), input("waypointName", "Name"), input("waypointX", "X", "number"), input("waypointY", "Y", "number"));
        const feedbackOutput = make("p"); feedbackOutput.id = "waypointFeedback";
        feedbackOutput.setAttribute("role", "status"); waypointFields.append(feedbackOutput);
        autoCommitFields(waypointFields, ["waypointId", "waypointName", "waypointX", "waypointY"], "waypointFeedback", commitWaypoint);
        const waypointActions = make("div");
        waypointActions.className = "editor-field-actions";
        waypointFields.append(waypointActions);
        waypointActions.append(button("New waypoint", () => {
            Editor.setMapEditingTool("brush");
            Editor.announceMapEditingStatus("Click an empty map cell to add a waypoint.");
            element("map").focus({ preventScroll: true });
        }), button("Delete waypoint", () => remove("waypoint")));
        routeFields.append(input("routeId", "ID"), input("routeName", "Name"));
        const routeStatus = make("p"); routeStatus.id = "routeFeedback";
        routeStatus.setAttribute("role", "status"); routeFields.append(routeStatus);
        autoCommitFields(routeFields, ["routeId", "routeName"], "routeFeedback", commitRoute);
        const routeActions = make("div");
        routeActions.className = "editor-field-actions";
        routeFields.append(routeActions);
        routeActions.append(button("New route", createRoute), button("Delete route", () => remove("route")));
        const append = button("Add stops by clicking waypoints", () => {
            if (!ensureSelectedRoute()) return;
            const append = !state.append && Boolean(map().getRoute(state.routeId));
            Editor.setMapEditingTool("select"); state.append = append; refresh();
        }); append.id = "appendRouteStops";
        const stopHeading = make("h3", "Stop order");
        stopHeading.id = "routeStopsHeading";
        const stops = make("ol");
        stops.id = "routeStops";
        stops.setAttribute("aria-labelledby", stopHeading.id);
        const stopActions = make("div");
        stopActions.className = "editor-field-actions";
        stopActions.append(append);
        routeFields.append(stopHeading, stopActions, stops);
        const problems = button("", () => element("spatialProblemDialog").showModal());
        problems.id = "spatialProblems"; problems.className = "spatial-problems-link";
        problems.setAttribute("aria-haspopup", "dialog");
        const dialog = make("dialog"); dialog.id = "spatialProblemDialog";
        dialog.setAttribute("aria-labelledby", "spatialProblemHeading");
        const heading = make("h2", "Broken spatial references"); heading.id = "spatialProblemHeading";
        const list = make("ul"); list.id = "spatialProblemList";
        dialog.append(heading, list, button("Close", () => dialog.close()));
        dialog.addEventListener("close", () => { if (!problems.hidden) problems.focus(); });
        panel.append(problems, dialog);
        const inspector = element("mapEntityInspector"), selection = element("mapSelectionDetails");
        selection.parentElement.insertBefore(panel, selection);
        for (const [key, labelText] of [["homeWaypointId", "Home waypoint"], ["patrolRouteId", "Patrol route"]]) {
            const field = make("select");
            field.id = key;
            inspector.append(Editor.createDefinitionControl(labelText, field));
            field.addEventListener("change", () => {
                const placement = map()?.getEntityPlacement(Editor.mapSelection.entityPlacementId); if (!placement) return;
                const next = snapshot(map()), binding = next.bindings.find(entry => entry.id === placement.id);
                if (field.value) binding[key] = field.value; else delete binding[key];
                commit("edit spatial binding", next);
            });
        }
        const grid = element("map");
        const coordinate = event => { const cell = document.elementFromPoint(event.clientX, event.clientY)?.closest("#map .cell"); return cell ? { x: Number(cell.dataset.x), y: Number(cell.dataset.y) } : null; };
        grid.addEventListener("pointerdown", event => {
            if (Editor.mapEditing.layer !== "waypoints" || Editor.mapEditing.entrance.isSelecting) return;
            event.stopImmediatePropagation();
            if (event.button !== 0 || !map() || !Editor.isMapTabActive() ||
                !Editor.isMapToolSupportedForLayer("waypoints", Editor.mapEditing.tool)) return;
            event.preventDefault(); grid.focus({ preventScroll: true });
            const cell = coordinate(event); if (!cell || !map().inBounds(cell.x, cell.y)) return;
            const point = map().waypoints.find(point => point.x === cell.x && point.y === cell.y);
            const tool = Editor.mapEditing.tool;
            if (tool === "eraser") {
                if (point) { state.waypointId = point.id; remove("waypoint"); }
                return;
            }
            if (tool === "brush") {
                if (!point) createWaypoint(cell);
                else { state.waypointId = point.id; refresh(); draw(); }
                return;
            }
            if (!point) return;
            if (state.append) {
                const next = snapshot(map()), route = next.routes.find(route => route.id === state.routeId);
                if (route) { route.waypointIds.push(point.id); commit("append route stop", next); }
            } else {
                state.waypointId = point.id;
                gesture = { point, map: map(), pointerId: event.pointerId, tool };
                grid.setPointerCapture(event.pointerId);
            }
            refresh(); draw();
        }, true);
        grid.addEventListener("pointermove", event => {
            if (gesture && gesture.pointerId === event.pointerId) event.stopImmediatePropagation();
        }, true);
        const finish = event => {
            if (!gesture || gesture.pointerId !== event.pointerId) return;
            event.stopImmediatePropagation();
            const drag = gesture, cell = coordinate(event); gesture = null;
            if (grid.hasPointerCapture(drag.pointerId)) grid.releasePointerCapture(drag.pointerId);
            if (event.type !== "pointerup" || !cell || map() !== drag.map ||
                Editor.mapEditing.layer !== "waypoints" || Editor.mapEditing.tool !== drag.tool ||
                !map().inBounds(cell.x, cell.y) ||
                (cell.x === drag.point.x && cell.y === drag.point.y)) return;
            const next = snapshot(map());
            next.waypoints = next.waypoints.map(point => point.id === drag.point.id ? { ...point, ...cell } : point);
            commit("move waypoint", next);
        };
        grid.addEventListener("pointerup", finish, true); grid.addEventListener("pointercancel", finish, true);
        grid.addEventListener("lostpointercapture", () => { gesture = null; });
        document.addEventListener("change", event => {
            if (event.target.matches('input[name="editor-tab"]:checked') && event.target.id === "tabMap") ensureSelectedRoute();
        });
        refresh();
        ensureSelectedRoute();
    }
    Editor.initialize = function(...args) { const result = originalInitialize.apply(this, args); mount(); return result; };
    Editor.selectMap = function(...args) {
        const result = originalSelectMap.apply(this, args); refresh(); ensureSelectedRoute(); return result;
    };
    Editor.setMapEditingLayer = function(...args) {
        const result = originalSetLayer.apply(this, args); ensureSelectedRoute(); return result;
    };
    Editor.selectMapSidebarTab = function(...args) {
        const result = originalSelectSidebar.apply(this, args); ensureSelectedRoute(); return result;
    };
    Editor.renderMapCell = function(x, y) {
        const cell = map() && this.getMapCellElement(map(), x, y);
        if (cell) restoreCellTitle(cell);
        const result = originalCellRender.call(this, x, y);
        if (map() && this.mapEditing.layer === "waypoints") for (const point of map().waypoints)
            if (point.x === x && point.y === y) drawMarker(point);
        return result;
    };
    Editor.renderMap = function(...args) { const result = originalRender.apply(this, args); refresh(); draw(); return result; };
    Editor.updateMapEntityInspector = function(...args) {
        const result = originalInspector.apply(this, args);
        const placement = map()?.getEntityPlacement(this.mapSelection.entityPlacementId);
        if (element("homeWaypointId") && placement) for (const [key, items] of [["homeWaypointId", map().waypoints], ["patrolRouteId", map().routes]]) {
            const id = placement.properties[key] ?? ""; select(key, items, id);
            if (id && !items.some(item => item.id === id)) { element(key).add(new Option(`Missing: ${id}`, id)); element(key).value = id; }
        }
        return result;
    };
})();
