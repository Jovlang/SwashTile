import Gio from 'gi://Gio';
import GObject from 'gi://GObject';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {FocusBorder} from './focusBorder.js';
import {WorkspaceTiler} from './workspace.js';

const ACTIONS = {
    'focus-next': (tiler) => tiler.focus(1),
    'focus-previous': (tiler) => tiler.focus(-1),
    'shrink-master': (tiler) => tiler.adjustMaster(-1),
    'grow-master': (tiler) => tiler.adjustMaster(1),
    'promote-to-master': (tiler) => tiler.promote(),
    'toggle-monocle': (tiler, border) => {
        tiler.toggleMonocle();
        border.update();
    },
    'toggle-gaps': (tiler) => tiler.toggleGaps(),
    'toggle-floating': (tiler) => tiler.toggleFloating(),
};

const GNOME_BINDINGS = {
    'org.gnome.desktop.wm.keybindings': ['toggle-maximized', 'switch-input-source-backward'],
    'org.gnome.shell.keybindings': ['toggle-message-tray', 'focus-active-notification'],
    'org.gnome.settings-daemon.plugins.media-keys': ['screensaver'],
};

function normalizeShortcut(shortcut) {
    const parts = shortcut.toLowerCase().split('>');
    const key = parts.pop();
    return [...parts.sort(), key].join('>');
}

export default class SwashTileExtension extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._tiler = new WorkspaceTiler();
        this._focusBorder = new FocusBorder(this._tiler);
        this._overrides = [];
        this._workspaceBindings = [];

        this._addBinding('toggle-tiling', () => {
            this._tiler.toggle();
            this._focusBorder.update();
            this._syncBindings();
        });
        this._workspaceSignal = global.workspace_manager.connect('active-workspace-changed', () => {
            this._focusBorder.update();
            this._syncBindings();
        });
        this._settingsSignal = this._settings.connect('changed', (_settings, key) => {
            if (Object.hasOwn(ACTIONS, key) && this._tiler.active) {
                this._removeWorkspaceBindings();
                this._syncBindings();
            }
        });

        // Emission hooks run before Shell's map and destroy handlers choose the effect.
        this._windowEffectHooks = ['map', 'destroy'].map(name => {
            const signal = GObject.signal_lookup(name, Shell.WM.$gtype);
            const hook = GObject.signal_add_emission_hook(signal, 0, (_hint, [, actor]) => {
                if (this._tiler.shouldSkipWindowEffect(actor.meta_window))
                    Main.wm.skipNextEffect(actor);
                return true;
            });
            return [signal, hook];
        });
    }

    disable() {
        for (const [signal, hook] of this._windowEffectHooks)
            GObject.signal_remove_emission_hook(signal, hook);
        this._windowEffectHooks = [];
        global.workspace_manager.disconnect(this._workspaceSignal);
        this._settings.disconnect(this._settingsSignal);
        Main.wm.removeKeybinding('toggle-tiling');
        this._removeWorkspaceBindings();
        this._focusBorder.destroy();
        this._focusBorder = null;
        this._tiler.destroy();
        this._tiler = null;
        this._settings = null;
    }

    _addBinding(name, action) {
        const flags = ['focus-next', 'focus-previous', 'shrink-master', 'grow-master'].includes(name)
            ? Meta.KeyBindingFlags.NONE
            : Meta.KeyBindingFlags.IGNORE_AUTOREPEAT;
        Main.wm.addKeybinding(name, this._settings, flags, Shell.ActionMode.NORMAL, action);
    }

    _syncBindings() {
        if (!this._tiler.active) {
            this._removeWorkspaceBindings();
            return;
        }
        if (this._workspaceBindings.length)
            return;

        this._releaseConflictingShortcuts();
        for (const [name, action] of Object.entries(ACTIONS)) {
            this._addBinding(name, () => {
                if (this._tiler.active)
                    action(this._tiler, this._focusBorder);
            });
            this._workspaceBindings.push(name);
        }
    }

    _releaseConflictingShortcuts() {
        const shortcuts = new Set(Object.keys(ACTIONS).flatMap(name =>
            this._settings.get_strv(name).map(normalizeShortcut)));
        const source = Gio.SettingsSchemaSource.get_default();
        for (const [id, keys] of Object.entries(GNOME_BINDINGS)) {
            const schema = source.lookup(id, true);
            if (!schema)
                continue;
            const settings = new Gio.Settings({settings_schema: schema});
            for (const key of keys) {
                const current = settings.get_strv(key);
                const remaining = current.filter(shortcut => !shortcuts.has(normalizeShortcut(shortcut)));
                if (remaining.length === current.length)
                    continue;
                const original = settings.get_user_value(key);
                if (settings.set_strv(key, remaining))
                    this._overrides.push({settings, key, original, temporary: settings.get_value(key)});
            }
        }
    }

    _removeWorkspaceBindings() {
        for (const name of this._workspaceBindings)
            Main.wm.removeKeybinding(name);
        this._workspaceBindings.length = 0;
        for (const {settings, key, original, temporary} of this._overrides) {
            if (!settings.get_value(key).equal(temporary))
                continue;
            if (original)
                settings.set_value(key, original);
            else
                settings.reset(key);
        }
        this._overrides.length = 0;
    }
}
