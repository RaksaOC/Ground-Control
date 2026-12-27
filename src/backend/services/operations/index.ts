/* Every single thing the window may ask for. The window can't send commands of its own: it names one of these and passes values,
   and each value is checked (core/checks.ts) before it goes into a command. `change` marks what alters the server (it goes in the activity log). */
import type { OpName } from "../../../models/ops.js";
import type { OperationsOf } from "./types.js";
import { apps } from "./apps.js";
import { containers } from "./containers.js";
import { databases } from "./databases.js";
import { files } from "./files.js";
import { github } from "./github.js";
import { history } from "./history.js";
import { machine } from "./machine.js";
import { security } from "./security.js";
import { services } from "./services.js";
import { storage } from "./storage.js";

export const ops = {
  ...containers,
  ...apps,
  ...history,
  ...files,
  ...databases,
  ...services,
  ...storage,
  ...security,
  ...machine,
  ...github,
} satisfies OperationsOf<OpName>;
export { jobs, follows } from "./jobs.js";
export { fetches, upload, download } from "./transfer.js";
export type { AnyOperation, AppContext, ServerArgs } from "./types.js";
