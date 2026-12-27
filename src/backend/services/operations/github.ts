/* GitHub through gh on this computer: commits, builds, what changed, and the build file for a new app. */
import { run } from "../../core/tools.js";
import type { BuildState, Repo } from "../../../models/ops.js";
import type { OperationsOf } from "./types.js";
/* The parts of GitHub's answers that are read here. */
interface GitCommit {
  sha: string;
  html_url: string;
  commit: { message: string; author?: { name?: string; date?: string } };
}
interface GitRun {
  status: string;
  conclusion: string;
  head_sha: string;
  html_url: string;
}
interface GitFile {
  name: string;
  content?: string;
}
interface GitCompare {
  ahead_by: number;
  behind_by: number;
  html_url: string;
  commits: GitCommit[];
  files?: { filename: string; additions: number; deletions: number; status: string; patch?: string }[];
}
const REPO = /^[A-Za-z0-9][\w.-]{0,99}\/[A-Za-z0-9_.][\w.-]{0,99}$/,
  SHA = /^[0-9a-f]{7,40}$/,
  NAME = /^[a-z][a-z0-9-]{1,40}$/,
  FILE = ".github/workflows/ground-control.yml";
const ck = (re: RegExp, v: string, w: string): string =>
  typeof v === "string" && re.test(v) && !v.includes("..")
    ? v
    : (() => {
        throw new Error(`That ${w} doesn't look right.`);
      })();
const api = async <T>(p: string, ...a: string[]): Promise<T> => JSON.parse((await run("gh", ["api", p, ...a])) || "null"),
  maybe = async <T>(p: string) => {
    try {
      return await api<T>(p);
    } catch (e) {
      if (/404|Not Found/.test((e as Error).message)) return null;
      throw e;
    }
  };
const text = (f?: GitFile) => Buffer.from(f?.content || "", "base64").toString("utf8");
const build = (
  name: string,
  dockerfile: string,
) => `# Added by Ground Control. Builds this repo's Docker image on every push and keeps it in ghcr.io.
name: Build image
on:
  push:
    branches: ["**"]
  workflow_dispatch:
permissions:
  contents: read
  packages: write
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: echo "IMAGE=ghcr.io/\${GITHUB_REPOSITORY,,}/${name}" >> "$GITHUB_ENV"
      - uses: docker/setup-buildx-action@v3
      - uses: docker/login-action@v3
        with:
          registry: ghcr.io
          username: \${{ github.actor }}
          password: \${{ secrets.GITHUB_TOKEN }}
      - uses: docker/build-push-action@v6
        with:
          context: .
          file: ${dockerfile}
          platforms: linux/amd64
          push: true
          provenance: false
          tags: \${{ env.IMAGE }}:\${{ github.sha }}
          cache-from: type=gha
          cache-to: type=gha,mode=max
`;
export { build };
/** What can be asked of GitHub. */
export const github = {
  "gh.repos": {
    local: true,
    run: async () =>
      JSON.parse(await run("gh", ["repo", "list", "--limit", "80", "--no-archived", "--json", "nameWithOwner,description,pushedAt"])).sort(
        (a: Repo, b: Repo) => (a.pushedAt < b.pushedAt ? 1 : -1),
      ),
  },
  /* Commits with how their build went. */
  "gh.commits": {
    local: true,
    run: async (_, { repo }) => {
      ck(REPO, repo, "repo");
      const [c, r] = await Promise.all([
          api<GitCommit[]>(`repos/${repo}/commits?per_page=30`),
          api<{ workflow_runs: GitRun[] }>(`repos/${repo}/actions/runs?per_page=60`).catch(() => ({ workflow_runs: [] as GitRun[] })),
        ]),
        by: Record<string, { s: BuildState; url: string }> = {};
      for (const x of r.workflow_runs) {
        const s: BuildState =
            x.status !== "completed"
              ? "run"
              : x.conclusion === "success"
                ? "ok"
                : ["skipped", "neutral"].includes(x.conclusion)
                  ? ""
                  : "bad",
          o = by[x.head_sha];
        if (!o || (o.s !== "bad" && s === "bad") || (o.s === "ok" && s === "run")) by[x.head_sha] = { s, url: x.html_url };
      }
      return c.map((x) => ({
        sha: x.sha,
        msg: x.commit.message.split("\n")[0].slice(0, 200),
        by: x.commit.author?.name || "",
        at: Date.parse((x.commit.author?.date || 0) as string),
        build: by[x.sha]?.s || "",
        url: by[x.sha]?.url || x.html_url,
      }));
    },
  },
  "gh.compare": {
    local: true,
    run: async (_, { repo, base, head }) => {
      const r = await api<GitCompare>(`repos/${ck(REPO, repo, "repo")}/compare/${ck(SHA, base, "version")}...${ck(SHA, head, "version")}`);
      return {
        ahead: r.ahead_by,
        behind: r.behind_by,
        url: r.html_url,
        commits: r.commits.map((c): [string, string] => [c.sha.slice(0, 7), c.commit.message.split("\n")[0].slice(0, 160)]).reverse(),
        files: (r.files || []).map((f) => ({
          n: f.filename,
          a: f.additions,
          d: f.deletions,
          s: f.status,
          p: (f.patch || "").slice(0, 20000),
        })),
      };
    },
  },
  /* What a repo has already: a Dockerfile, the port it opens, a build that makes images. */
  "gh.look": {
    local: true,
    run: async (_, { repo }) => {
      ck(REPO, repo, "repo");
      const r = await api<{ default_branch: string; private: boolean }>("repos/" + repo),
        root = (await maybe<GitFile[]>(`repos/${repo}/contents/`)) || [],
        df = root.find((f) => /^dockerfile$/i.test(f.name)),
        wf = (await maybe<GitFile[]>(`repos/${repo}/contents/.github/workflows`)) || [];
      let builds = false,
        port = 3000;
      if (df) port = +(/^\s*EXPOSE\s+(\d+)/im.exec(text(await api<GitFile>(`repos/${repo}/contents/${df.name}`)))?.[1] || 3000);
      for (const f of wf.slice(0, 6))
        if (
          /\.ya?ml$/.test(f.name) &&
          /ghcr\.io/.test(text(await api<GitFile>(`repos/${repo}/contents/.github/workflows/${encodeURIComponent(f.name)}`)))
        )
          builds = true;
      return { branch: r.default_branch, dockerfile: df?.name || "", port, builds, private: r.private };
    },
  },
  "gh.addBuild": {
    local: true,
    change: true,
    run: async (_, { repo, name, dockerfile }) => {
      ck(REPO, repo, "repo");
      ck(NAME, name, "name");
      ck(/^dockerfile$/i, dockerfile, "Dockerfile");
      if (await maybe(`repos/${repo}/contents/${FILE}`)) return { had: true };
      const r = await api<{ commit: GitCommit }>(
        `repos/${repo}/contents/${FILE}`,
        "-X",
        "PUT",
        "-f",
        "message=Build image with GitHub Actions",
        "-f",
        "content=" + Buffer.from(build(name, dockerfile)).toString("base64"),
      );
      return { sha: r.commit.sha };
    },
  },
  "gh.head": {
    local: true,
    run: async (_, { repo }) => (await api<GitCommit[]>(`repos/${ck(REPO, repo, "repo")}/commits?per_page=1`))[0].sha,
  },
} satisfies OperationsOf<`gh.${string}`>;
