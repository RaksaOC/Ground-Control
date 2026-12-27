import type { DockerImage, OpResult } from "../../../models/ops.js";
import { V } from "../../core/checks.js";
import { lines } from "../../core/shell.js";
import { q } from "../../core/ssh.js";
import type { OperationsOf } from "./types.js";

export const storage = {
  /* ---------- storage ---------- */
  "store.docker": {
    run: async (s) => {
      const o = await s.need(
        `docker images --no-trunc --format '{{.ID}}\t{{.Repository}}:{{.Tag}}\t{{.Size}}\t{{.CreatedSince}}'; echo ===; docker ps -aq | xargs -r docker inspect -f '{{.Image}}\t{{.Name}}\t{{.State.Running}}'; echo ===; docker volume ls --format '{{.Name}}'; echo ===; docker ps -aq | xargs -r docker inspect -f '{{$n := .Name}}{{range .Mounts}}{{if eq .Type "volume"}}{{.Name}}\t{{$n}}{{println}}{{end}}{{end}}'; echo ===; docker builder du 2>/dev/null | grep -i '^Total' || true`,
        { timeout: 90000 },
      );
      const [im, ct, vo, mo, bc] = o.split("===\n").map(lines),
        used: Record<string, DockerImage["used"]> = {},
        vol: Record<string, string[]> = {};
      for (const l of ct) {
        const [i, n, r] = l.split("\t");
        (used[i] ||= []).push({ name: n.slice(1), running: r === "true" });
      }
      for (const l of mo) {
        const [v, n] = l.split("\t");
        (vol[v] ||= []).push(n.slice(1));
      }
      return {
        images: im.map((l) => {
          const [id, name, size, age] = l.split("\t");
          return { id, name, size, age, used: used[id] || [] };
        }),
        volumes: vo.map((n) => ({ name: n, used: vol[n] || [] })),
        cache: bc[0] || "",
      };
    },
  },
  "store.kinds": {
    run: async (s) => {
      const u: Record<string, number> = { "": 1, k: 1e3, K: 1e3, M: 1e6, G: 1e9, T: 1e12 },
        N: Record<string, string> = {
          Images: "Docker images",
          Containers: "container files",
          "Local Volumes": "database and app data",
          "Build Cache": "build cache",
        };
      return Object.fromEntries(
        (await s.need("nice -n 19 docker system df --format '{{.Type}}\t{{.Size}}'", { timeout: 180000 }))
          .trim()
          .split("\n")
          .map((l) => {
            const [n, z] = l.split("\t"),
              m = /([\d.]+)\s*([kKMGT]?)B/.exec(z || "");
            return [N[n] || n, m ? Math.round(+m[1] * u[m[2]]) : 0];
          }),
      );
    },
  },
  "store.sizes": {
    run: async (s) =>
      lines(
        await s.need(`docker system df -v --format '{{range .Volumes}}{{.Name}}\t{{.Size}}{{println}}{{end}}'`, { timeout: 240000 }),
      ).map((l) => l.split("\t")),
  },
  "store.df": {
    run: async (s) =>
      lines(
        await s.need("df -B1 --output=source,fstype,size,used,avail,target -x tmpfs -x devtmpfs -x overlay -x efivarfs | tail -n +2"),
      ).map((l) => l.trim().split(/\s+/)) as OpResult<"store.df">,
  },
  "store.du": {
    run: async (s, { path: p }) =>
      lines(
        (
          await s.run(
            `sudo -n timeout 100 nice -n 19 ionice -c3 du -xB1 --max-depth=1 -- ${q(V.path(p))} 2>/dev/null | sort -rn | head -n 60`,
            { timeout: 120000 },
          )
        ).out,
      ).map((l) => {
        const i = l.indexOf("\t");
        return [+l.slice(0, i), l.slice(i + 1)];
      }),
  },
  "store.junk": {
    run: async (s) =>
      (
        await s.need(
          `j=$(sudo -n du -sB1 /var/log/journal 2>/dev/null | cut -f1); a=$(du -sB1 /var/cache/apt 2>/dev/null | cut -f1); p=0; for d in ~/.local/share/pnpm/store ~/.npm/_cacache ~/.cache; do [ -d "$d" ] && p=$((p + $(du -sB1 "$d" | cut -f1))); done; echo "\${j:-0} \${a:-0} $p"`,
          { timeout: 90000 },
        )
      )
        .trim()
        .split(" ")
        .map(Number),
  },
  "image.rm": { change: true, run: (s, { image }) => s.need(`docker rmi -- ${q(V.image(image))}`, { timeout: 120000 }) },
  "volume.rm": { change: true, run: (s, { name }) => s.need(`docker volume rm -- ${V.id(name)}`) },
} satisfies OperationsOf<`store.${string}` | `image.${string}` | `volume.${string}`>;
