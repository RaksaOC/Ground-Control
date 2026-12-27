/** A server as it is saved in the settings, and what the app found out about it. */

/** What is needed to reach a server with ssh. */
export interface ServerAddress {
  host: string;
  port?: number | string;
  key?: string;
}

/** Where the user's things are on the server. */
export interface ServerPaths {
  stacks: string;
  script: string;
  log: string;
}

/** The reverse proxy (Traefik) new apps get their web address from. */
export interface ProxyInfo {
  name: string;
  net: string;
  web: string;
  secure: string;
  resolver: string;
  label?: string;
  own?: boolean;
}

/** What a look at the server found: its programs, its rights and folders with compose files. "1" means yes. */
export interface ServerAbilities {
  at: number;
  talk: string;
  sudo: string;
  proxy?: ProxyInfo | null;
  folders?: { n: number; dir: string }[];
  os?: string;
  user?: string;
  root?: string;
  arch?: string;
  kernel?: string;
  python?: string;
  docker?: string;
  compose?: string;
  systemd?: string;
  ufw?: string;
  apt?: string;
  cron?: string;
  fail2ban?: string;
  home?: string;
}

export interface ServerConfig extends ServerAddress {
  id: string;
  name: string;
  demo?: boolean;
  paths?: Partial<ServerPaths>;
  proxy?: ProxyInfo | null;
  can?: ServerAbilities;
}

/** How a first connection went. */
export type TestState = "ok" | "nossh" | "changed" | "unknown" | "failed" | "denied" | "name" | "refused" | "silent";
export interface TestResult {
  state: TestState;
  type?: string;
  print?: string;
  why?: string;
  password?: boolean;
  key?: string;
  locked?: boolean;
}
