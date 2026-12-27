// node-pty's small helper program can arrive without its "may run" flag, and then no terminal opens.
import { chmodSync, existsSync, globSync } from "node:fs";
for (const f of globSync("node_modules/node-pty/prebuilds/darwin-*/spawn-helper")) if (existsSync(f)) chmodSync(f, 0o755);
