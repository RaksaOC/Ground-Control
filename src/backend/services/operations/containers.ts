import type { ContainerDetails } from "../../../models/ops.js";
import { V } from "../../core/checks.js";
import { json } from "../../core/shell.js";
import type { OperationsOf } from "./types.js";

export const containers = {
  /* ---------- containers ---------- */
  "container.act": {
    change: true,
    run: (s, { id, act }) =>
      s.need(`docker ${V.one(act, ["start", "stop", "restart", "pause", "unpause", "kill", "rm"])} ${V.id(id)}`, { timeout: 90000 }),
  },
  "container.inspect": { run: async (s, { id }) => (await json<ContainerDetails[]>(s, `docker inspect --type container ${V.id(id)}`))[0] },
} satisfies OperationsOf<`container.${string}`>;
