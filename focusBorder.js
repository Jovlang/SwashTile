import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

export class FocusBorder {
    constructor(tiler) {
        this._tiler = tiler;
        this._window = null;
        this._actor = null;
        this._border = new St.Widget({
            name: 'swashtile-focus-border',
            style_class: 'slider',
            reactive: false,
            can_focus: false,
            visible: false,
        });
        global.window_group.add_child(this._border);
        this._border.connect('style-changed', () => this._updateStyle());
        this._updateStyle();

        global.display.connectObject(
            'notify::focus-window', () => this._follow(global.display.focus_window),
            'restacked', () => this.update(),
            this._border);
        Main.overview.connectObject(
            'showing', () => this._border.hide(),
            'hidden', () => this.update(),
            this._border);
        this._follow(global.display.focus_window);
    }

    update() {
        const workspace = global.workspace_manager.get_active_workspace();
        if (!this._tiler.active || this._tiler.monocle || Main.overview.visible || !this._window ||
            this._window.minimized || !this._window.located_on_workspace(workspace) ||
            !this._actor?.mapped || this._actor.get_parent() !== global.window_group) {
            this._border.hide();
            return;
        }

        const {x, y, width, height} = this._window.get_frame_rect();
        this._border.set_position(x, y);
        this._border.set_size(width, height);
        if (this._actor.get_next_sibling() !== this._border)
            global.window_group.set_child_above_sibling(this._border, this._actor);
        this._border.show();
    }

    destroy() {
        this._follow(null);
        this._border.destroy();
    }

    _follow(window) {
        this._window?.disconnectObject(this._border);
        this._actor?.disconnectObject(this._border);
        this._window = window;
        this._actor = window?.get_compositor_private() ?? null;
        window?.connectObject(
            'position-changed', () => this.update(),
            'size-changed', () => this.update(),
            'workspace-changed', () => this.update(),
            'notify::minimized', () => this.update(),
            'unmanaging', () => this._follow(null),
            this._border);
        this._actor?.connectObject('notify::mapped', () => this.update(), this._border);
        this.update();
    }

    _updateStyle() {
        // GNOME 46 themes use the active slider color for their accent.
        const [found, color] = this._border.get_theme_node()
            .lookup_color('-barlevel-active-background-color', false);
        const accent = found
            ? `rgba(${color.red}, ${color.green}, ${color.blue}, ${color.alpha / 255})`
            : '#3584e4';
        const style = `border: 2px solid ${accent}; border-radius: 0; background-color: transparent;`;
        if (this._border.get_style() !== style)
            this._border.set_style(style);
    }
}
