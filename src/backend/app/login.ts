import { app } from "electron";
import fs from "node:fs";
import path from "node:path";

/* Opening with the computer. Linux has no call for it, only a small file. */
export function atLogin(on: boolean) {
  if (process.platform !== "linux") return app.setLoginItemSettings({ openAtLogin: on }); const f = path.join(app.getPath("appData"), "autostart", "ground-control.desktop");
  if (!on) return fs.rmSync(f, { force: true }); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, `[Desktop Entry]\nType=Application\nName=Ground Control\nExec="${process.env.APPIMAGE || process.execPath}"\nX-GNOME-Autostart-enabled=true\n`);
}
