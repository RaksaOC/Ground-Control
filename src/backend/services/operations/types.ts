import type { OpArgs, OpName, OpResult } from "../../../models/ops.js";
import type { ProxyInfo } from "../../../models/server.js";
import type { Server } from "../../core/ssh.js";

/** Where the apps are and how they get on the web. The app adds this to every request about apps. */
export interface AppContext {
  stacks: string;
  script: string;
  log: string;
  proxy: ProxyInfo | null;
}
/** What an operation gets: what the window sent and, for apps, where they are. */
export type ServerArgs<K extends OpName> = K extends `app.${string}` ? OpArgs<K> & AppContext : OpArgs<K>;
/** `local` ones don't need the server; `change` marks what alters something and goes in the activity log. */
type Operation<K extends OpName> =
  | { local?: undefined; change?: true; run(server: Server, args: ServerArgs<K>): Promise<OpResult<K>> }
  | { local: true; change?: true; run(server: null, args: ServerArgs<K>): OpResult<K> | Promise<OpResult<K>> };
/** Any of them, when only its name is known. */
export interface AnyOperation {
  local?: boolean;
  change?: boolean;
  run(server: Server | null, args: object): unknown;
}
/** The operations whose names start the same way. */
export type OperationsOf<Name extends string> = { [K in Extract<OpName, Name>]: Operation<K> };
