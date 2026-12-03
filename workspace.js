import GLib from 'gi://GLib';
import Meta from 'gi://Meta';

import {calculateLayout, clampMasterRatio, DEFAULT_MASTER_RATIO, MASTER_RATIO_STEP} from './layout.js';

const WINDOW_GAP = 2;

function sameRect(first, second) {
    return first.x === second.x && first.y === second.y &&
        first.width === second.width && first.height === second.height;
}

function moveResize(window, rect, force = false) {
    if (force || !sameRect(window.get_frame_rect(), rect))
        window.move_resize_frame(false, rect.x, rect.y, rect.width, rect.height);
}

function isTileable(window) {
    return window.get_window_type() === Meta.WindowType.NORMAL &&
        !window.is_override_redirect() && !window.get_transient_for() &&
        !window.is_on_all_workspaces() && !window.is_above();
}

function getMaximizeFlags(window) {
    return window.get_maximize_flags?.() ?? window.get_maximized();
}

function maximize(window, flags) {
    if (window.set_maximize_flags)
        window.set_maximize_flags(flags);
    else
        window.maximize(flags);
}

function unmaximize(window, flags) {
    if (window.set_unmaximize_flags)
        window.set_unmaximize_flags(flags);
    else
        window.unmaximize(flags);
}

function canJoinLayout(window, record) {
    if (record?.floating || window.minimized || window.is_fullscreen() || !window.allows_move())
        return false;

    const maximized = getMaximizeFlags(window);
    return maximized ? !record?.original : window.allows_resize();
}

function setTileEdges(window, record, rect, area) {
    // Ubuntu's Mutter can tell Wayland clients that a window is tiled.
    // GNOME Terminal drops its character-cell size increments in that state.
    if (typeof window.override_constraints !== 'function' ||
        window.get_client_type() !== Meta.WindowClientType.WAYLAND)
        return false;

    const {MONITOR, WINDOW} = Meta.WindowConstraint;
    const edges = [
        rect.y === area.y ? MONITOR : WINDOW,
        rect.x === area.x ? MONITOR : WINDOW,
        rect.x + rect.width === area.x + area.width ? MONITOR : WINDOW,
        rect.y + rect.height === area.y + area.height ? MONITOR : WINDOW,
    ];
    if (record.edges && edges.every((edge, index) => edge === record.edges[index]))
        return false;

    window.override_constraints(...edges);
    record.edges = edges;
    return true;
}

function clearTileEdges(window, record) {
    if (!record.edges)
        return;

    const {NONE} = Meta.WindowConstraint;
    window.override_constraints(NONE, NONE, NONE, NONE);
    record.edges = null;
}

export class WorkspaceTiler {
    constructor() {
        this._manager = global.workspace_manager;
        this._workspaces = new Map();
        this._windows = new Map();
        this._signals = [];
        this._idle = 0;
        this._grabbed = null;

        const existingWindows = global.display.list_all_windows();
        this._connect(global.display, 'window-created', (_display, window) => this._watch(window, false));
        this._connect(global.window_manager, 'map', (_wm, actor) => {
            const record = this._windows.get(actor.meta_window);
            if (record) {
                record.ready = true;
                this._queueLayout();
            }
        });
        this._connect(global.display, 'workareas-changed', () => this._queueLayout());
        this._connect(global.display, 'window-entered-monitor', () => this._queueLayout());
        this._connect(global.display, 'window-left-monitor', () => this._queueLayout());
        this._connect(global.display, 'grab-op-begin', (_display, window) => {
            this._grabbed = window;
        });
        this._connect(global.display, 'grab-op-end', (_display, window, operation) => {
            this._grabbed = null;
            this._reorderAfterMove(window, operation);
            this._queueLayout();
        });
        this._connect(this._manager, 'active-workspace-changed', () => this._queueLayout());
        this._connect(this._manager, 'workspace-removed', () => {
            const remaining = new Set();
            for (let index = 0; index < this._manager.get_n_workspaces(); index++)
                remaining.add(this._manager.get_workspace_by_index(index));
            for (const workspace of this._workspaces.keys()) {
                if (!remaining.has(workspace))
                    this._workspaces.delete(workspace);
            }
            this._queueLayout();
        });

        for (const window of existingWindows)
            this._watch(window, true);
    }

    get active() {
        return this._workspaces.get(this._manager.get_active_workspace())?.enabled ?? false;
    }

    get monocle() {
        return this._workspaces.get(this._manager.get_active_workspace())?.monocle ?? false;
    }

    shouldSkipWindowEffect(window) {
        return this._workspaces.get(window.get_workspace())?.enabled &&
            isTileable(window) && canJoinLayout(window, this._windows.get(window)) &&
            window.get_monitor() >= 0;
    }

    toggle() {
        const workspace = this._manager.get_active_workspace();
        let state = this._workspaces.get(workspace);
        if (!state) {
            state = {
                enabled: false,
                ratio: DEFAULT_MASTER_RATIO,
                monocle: false,
                gaps: true,
                order: [],
                tiles: new Map(),
            };
            this._workspaces.set(workspace, state);
        }
        state.enabled = !state.enabled;
        this._queueLayout();
    }

    focus(direction) {
        const workspace = this._manager.get_active_workspace();
        const state = this._workspaces.get(workspace);
        if (!state?.enabled)
            return;
        const windows = state.order.filter(window => state.tiles.has(window) &&
            this._windows.has(window) && window.get_workspace() === workspace && !window.minimized);
        if (windows.length === 0)
            return;

        const current = windows.indexOf(global.display.focus_window);
        const index = current === -1
            ? (direction > 0 ? 0 : windows.length - 1)
            : (current + direction + windows.length) % windows.length;
        windows[index].raise();
        windows[index].activate(global.get_current_time());
    }

    adjustMaster(direction) {
        const state = this._workspaces.get(this._manager.get_active_workspace());
        if (!state?.enabled)
            return;
        state.ratio = clampMasterRatio(state.ratio + direction * MASTER_RATIO_STEP);
        this._queueLayout();
    }

    promote() {
        const workspace = this._manager.get_active_workspace();
        const state = this._workspaces.get(workspace);
        const window = global.display.focus_window;
        if (!state?.enabled || !state.tiles.has(window) || !this._windows.has(window) ||
            window.get_workspace() !== workspace)
            return;
        state.order.splice(state.order.indexOf(window), 1);
        state.order.unshift(window);
        this._queueLayout();
    }

    toggleMonocle() {
        const state = this._workspaces.get(this._manager.get_active_workspace());
        if (!state?.enabled)
            return;
        state.monocle = !state.monocle;
        this._queueLayout();
    }

    toggleGaps() {
        const state = this._workspaces.get(this._manager.get_active_workspace());
        if (!state?.enabled)
            return;
        state.gaps = !state.gaps;
        this._queueLayout();
    }

    toggleFloating() {
        const window = global.display.focus_window;
        const record = this._windows.get(window);
        if (!this.active || !record || !isTileable(window) ||
            window.get_workspace() !== this._manager.get_active_workspace())
            return;
        record.floating = !record.floating;
        this._queueLayout();
    }

    destroy() {
        if (this._idle) {
            GLib.Source.remove(this._idle);
            this._idle = 0;
        }
        for (const [object, id] of this._signals)
            object.disconnect(id);
        this._signals.length = 0;
        for (const [window, record] of this._windows) {
            for (const id of record.signals)
                window.disconnect(id);
            if (record.original) {
                // Update Mutter's restore geometry even if the extension is being
                // disabled while the window is fullscreen.
                const fullscreen = window.is_fullscreen();
                if (fullscreen)
                    window.unmake_fullscreen();
                this._restore(window, record);
                if (fullscreen)
                    window.make_fullscreen();
            }
        }
        this._windows.clear();
        this._workspaces.clear();
        this._grabbed = null;
    }

    _connect(object, signal, handler) {
        this._signals.push([object, object.connect(signal, handler)]);
    }

    _watch(window, ready) {
        if (window.is_override_redirect() || this._windows.has(window))
            return;

        const record = {ready, floating: false, original: null, target: null, edges: null, signals: []};
        this._windows.set(window, record);
        for (const signal of [
            'workspace-changed', 'notify::on-all-workspaces',
            'notify::window-type', 'notify::above', 'notify::resizeable', 'notify::minimized',
            'notify::fullscreen', 'notify::maximized-horizontally', 'notify::maximized-vertically',
        ])
            record.signals.push(window.connect(signal, () => this._queueLayout()));
        record.signals.push(window.connect('unmanaged', () => {
            for (const id of record.signals)
                window.disconnect(id);
            this._windows.delete(window);
            if (this._grabbed === window)
                this._grabbed = null;
            this._queueLayout();
        }));
        this._queueLayout();
    }

    _queueLayout() {
        if (this._idle || this._grabbed)
            return;
        this._idle = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this._idle = 0;
            if (!this._grabbed)
                this._layout();
            return GLib.SOURCE_REMOVE;
        });
    }

    _layout() {
        const members = new Map();
        for (const [workspace, state] of this._workspaces) {
            state.tiles.clear();
            if (state.enabled)
                members.set(workspace, new Set());
            else
                state.order = [];
        }

        // Reconcile ownership before moving windows so that moves between two
        // tiled workspaces keep the geometry from before SwashTile took over.
        for (const [window, record] of this._windows) {
            const workspace = window.get_workspace();
            const group = members.get(workspace);
            if (group && record.ready && isTileable(window)) {
                group.add(window);
                if (!record.floating)
                    continue;
            }
            if (record.original && !window.is_fullscreen())
                this._restore(window, record);
        }

        for (const [workspace, group] of members) {
            const state = this._workspaces.get(workspace);
            state.order = state.order.filter(window => group.delete(window));
            state.order.push(...[...group].sort((a, b) => a.get_stable_sequence() - b.get_stable_sequence()));

            const monitors = new Map();
            for (const window of state.order) {
                const record = this._windows.get(window);
                if (!canJoinLayout(window, record)) {
                    clearTileEdges(window, record);
                    record.target = null;
                    continue;
                }
                const monitor = window.get_monitor();
                if (monitor < 0)
                    continue;
                if (!monitors.has(monitor))
                    monitors.set(monitor, []);
                monitors.get(monitor).push(window);
            }

            for (const [monitor, windows] of monitors) {
                const area = workspace.get_work_area_for_monitor(monitor);
                const gap = state.gaps ? WINDOW_GAP : 0;
                const rectangles = calculateLayout(area, windows.length, state.ratio, state.monocle, gap);
                rectangles.forEach((rect, index) => {
                    const window = windows[index];
                    const record = this._windows.get(window);
                    if (!record.original) {
                        const maximized = getMaximizeFlags(window);
                        const originalFrame = window.get_frame_rect();
                        if (maximized)
                            unmaximize(window, maximized);
                        const normalFrame = window.get_frame_rect();
                        // Mutter reports a native side tile as vertically maximized.
                        const rectToRestore = maximized === Meta.MaximizeFlags.VERTICAL
                            ? {x: originalFrame.x, y: normalFrame.y,
                                width: originalFrame.width, height: normalFrame.height}
                            : normalFrame;
                        record.original = {rect: rectToRestore, area, maximized};
                    }
                    state.tiles.set(window, rect);
                    const edgesChanged = setTileEdges(window, record, rect, area);
                    moveResize(window, rect, edgesChanged || !record.target || !sameRect(record.target, rect));
                    record.target = rect;
                });
            }
        }
    }

    _restore(window, record) {
        clearTileEdges(window, record);
        const {rect, area, maximized} = record.original;
        record.original = null;
        record.target = null;
        const currentMaximized = getMaximizeFlags(window);
        if (currentMaximized)
            unmaximize(window, currentMaximized);

        const monitor = window.get_monitor();
        if (monitor >= 0) {
            const destination = window.get_work_area_for_monitor(monitor);
            // Keep the original offset on the destination monitor after a move.
            const restored = sameRect(area, destination) ? rect : {
                x: rect.x + destination.x - area.x,
                y: rect.y + destination.y - area.y,
                width: rect.width,
                height: rect.height,
            };
            moveResize(window, restored, true);
        } else {
            moveResize(window, rect, true);
        }

        if (maximized)
            maximize(window, maximized);
    }

    _reorderAfterMove(window, operation) {
        if (![Meta.GrabOp.MOVING, Meta.GrabOp.MOVING_UNCONSTRAINED,
            Meta.GrabOp.KEYBOARD_MOVING].includes(operation) || !window)
            return;
        const state = this._workspaces.get(window.get_workspace());
        if (!state?.enabled || state.monocle || !state.tiles.has(window) || getMaximizeFlags(window))
            return;

        let [x, y] = global.get_pointer();
        if (operation === Meta.GrabOp.KEYBOARD_MOVING) {
            const frame = window.get_frame_rect();
            x = frame.x + frame.width / 2;
            y = frame.y + frame.height / 2;
        }
        for (const [other, rect] of state.tiles) {
            if (other === window || x < rect.x || x >= rect.x + rect.width ||
                y < rect.y || y >= rect.y + rect.height)
                continue;
            const from = state.order.indexOf(window);
            const to = state.order.indexOf(other);
            [state.order[from], state.order[to]] = [state.order[to], state.order[from]];
            break;
        }
    }
}
