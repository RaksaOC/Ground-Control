/* The menu bar on a Mac. */
import { app, Menu } from "electron";
import type { MenuItemConstructorOptions } from "electron";
import type { Listener } from "../../models/bridge.js";

interface MenuContext { mac: boolean; windows: boolean; emit: Listener; outside(url: string): void }
export function applyMenu({ mac, windows, emit, outside }: MenuContext) {
  const cmd = (label: string, accelerator: string | undefined, go: string): MenuItemConstructorOptions => ({ label, accelerator, click: () => emit("menu", go) });
  /* Windows and Linux have no menu bar of their own up there; the window handles the shortcuts itself (keys.js). */
  if (windows) app.setAppUserModelId("com.chanraksa.groundcontrol");
  Menu.setApplicationMenu(!mac ? null : Menu.buildFromTemplate([
    { label: "Ground Control", submenu: [{ role: "about" }, { type: "separator" }, cmd("Settings…", "Cmd+,", "settings"), { type: "separator" }, { role: "hide" }, { role: "hideOthers" }, { type: "separator" }, { role: "quit" }] },
    { label: "File", submenu: [cmd("New Window", "Cmd+N", "new"), cmd("New Terminal", "Cmd+T", "terminal"), { type: "separator" }, cmd("Find", "Cmd+F", "find"), cmd("Refresh", "Cmd+R", "refresh"), { type: "separator" }, cmd("Close Window", "Cmd+W", "close")] },
    { role: "editMenu" },
    { label: "Go", submenu: [cmd("Search…", "Cmd+K", "search"), cmd("Ask…", "Cmd+Shift+A", "ask"), cmd("Look Back in Time", "Cmd+Shift+T", "past"), cmd("Reconnect", "Cmd+Shift+R", "retry")] },
    { label: "Window", submenu: [cmd("Minimise", "Cmd+M", "min"), cmd("Zoom", "Ctrl+Cmd+M", "max"), cmd("Close All", "Alt+Cmd+W", "closeAll"), cmd("Minimise All", "Alt+Cmd+M", "minAll"), { type: "separator" }, cmd("Next Window", "Cmd+`", "next"), cmd("Left Half", "Ctrl+Alt+Left", "left"), cmd("Right Half", "Ctrl+Alt+Right", "right"), cmd("Fill the Desktop", "Ctrl+Alt+Up", "fill"), cmd("Put Back", "Ctrl+Alt+Down", "back"), cmd("Show Desktop", "F11", "desktop"), { type: "separator" }, { role: "togglefullscreen" }, ...(app.isPackaged ? [] : [{ role: "toggleDevTools" as const }])] },
    { label: "Help", role: "help", submenu: [cmd("Keyboard Shortcuts", "Cmd+/", "help"), cmd("Welcome Tour", undefined, "tour"), { type: "separator" }, { label: "Ground Control on GitHub", click: () => outside("https://github.com/RaksaOC/Ground-Control") }] },
  ]));
}
