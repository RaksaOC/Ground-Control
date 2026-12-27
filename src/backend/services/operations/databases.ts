import type { OpResult, QueryResult } from "../../../models/ops.js";
import { V, bad, like } from "../../core/checks.js";
import { csv } from "../../core/csv.js";
import { json, lines } from "../../core/shell.js";
import { q } from "../../core/ssh.js";
import type { Server } from "../../core/ssh.js";
import type { OperationsOf } from "./types.js";

const PSQL = (c: string, db: string, ro?: boolean) =>
  `docker exec -i ${ro ? "-e PGOPTIONS='-c default_transaction_read_only=on -c statement_timeout=20000'" : "-e PGOPTIONS='-c statement_timeout=60000'"} ${V.id(c)} sh -c ${q(`exec psql -X -q -v ON_ERROR_STOP=1 --csv -P null=NULL -U "\${POSTGRES_USER:-postgres}" -d ${db ? q(V.db(db)) : '"${POSTGRES_DB:-${POSTGRES_USER:-postgres}}"'} -f -`)}`;
const MONGO = (c: string, db: string) =>
  `docker exec -i ${V.id(c)} sh -c ${q(`exec mongosh --quiet --norc \${MONGO_INITDB_ROOT_USERNAME:+-u "$MONGO_INITDB_ROOT_USERNAME" -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin} ${q(like(/^[A-Za-z0-9_-]{1,60}$/, "database name")(db))} --file /dev/stdin`)}`;
const REDIS = (c: string, args: string) =>
  `docker exec -i ${V.id(c)} sh -c ${q(`REDISCLI_AUTH="\${REDIS_PASSWORD:-}"; [ -n "$REDISCLI_AUTH" ] && export REDISCLI_AUTH || unset REDISCLI_AUTH; exec redis-cli --no-auth-warning ${args}`)}`;

/* Any Postgres or Mongo program inside a database's own container. Its password never leaves that container. */
export const PG = (c: string, cmd: string) => `docker exec -i ${V.id(c)} sh -c ${q("exec " + cmd)}`;
export const MG = (c: string, prog: string, args: string) =>
  `docker exec -i ${V.id(c)} sh -c ${q(`exec ${prog} \${MONGO_INITDB_ROOT_USERNAME:+-u "$MONGO_INITDB_ROOT_USERNAME" -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin} ${args}`)}`;
export const databases = {
  /* ---------- databases ---------- */
  "pg.dbs": {
    run: async (s, { c }) =>
      csv(
        await s.need(PSQL(c, "postgres", true), {
          input: "select datname, pg_database_size(datname) from pg_database where not datistemplate order by 2 desc;",
        }),
      ).slice(1) as OpResult<"pg.dbs">,
  },
  "pg.tables": {
    run: async (s, { c, db }) =>
      csv(
        await s.need(PSQL(c, db, true), {
          input:
            "select n.nspname, c.relname, pg_total_relation_size(c.oid), greatest(c.reltuples,0)::bigint, c.relkind from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind in ('r','p','v','m') and n.nspname not in ('pg_catalog','information_schema') and n.nspname not like 'pg_toast%' order by 1,2;",
        }),
      ).slice(1) as OpResult<"pg.tables">,
  },
  "pg.columns": {
    run: async (s, { c, db, schema, table }) =>
      csv(
        await s.need(PSQL(c, db, true), {
          input: `select column_name, data_type, is_nullable, coalesce(column_default,'') from information_schema.columns where table_schema='${V.db(schema)}' and table_name='${V.db(table)}' order by ordinal_position;`,
        }),
      ).slice(1),
  },
  "pg.rows": {
    run: async (s, { c, db, schema, table, offset = 0 }) =>
      csv(
        await s.need(PSQL(c, db, true), {
          input: `select * from "${V.db(schema)}"."${V.db(table)}" limit 100 offset ${V.int(offset, 0, 1e9)};`,
        }),
      ),
  },
  "pg.query": { run: async (s, { c, db, sql }) => pgq(s, c, db, sql, true) },
  "pg.write": { change: true, run: async (s, { c, db, sql }) => pgq(s, c, db, sql, false) },
  "mongo.dbs": {
    run: (s, { c }) =>
      json(s, MONGO(c, "admin"), {
        input: "print(JSON.stringify(db.adminCommand({listDatabases:1}).databases.map(d=>[d.name,Number(d.sizeOnDisk)])))\n",
      }),
  },
  "mongo.tables": {
    run: (s, { c, db }) =>
      json(s, MONGO(c, db), {
        input: "print(JSON.stringify(db.getCollectionNames().sort().map(n=>[n,db.getCollection(n).estimatedDocumentCount()])))\n",
      }),
  },
  "mongo.rows": {
    run: (s, { c, db, table, offset = 0, filter = "" }) => {
      let f = {};
      if (filter.trim())
        try {
          f = JSON.parse(filter);
        } catch {
          bad('Write the filter as JSON, like {"name":"Dara"}.');
        }
      if (/"\$(where|function|accumulator)"/.test(JSON.stringify(f))) bad("That filter could run code, so it isn't allowed here.");
      return json(s, MONGO(c, db), {
        input: `print(EJSON.stringify(db.getCollection(${JSON.stringify(V.text(table, 200))}).find(EJSON.parse(${JSON.stringify(JSON.stringify(f))})).skip(${V.int(offset, 0, 1e9)}).limit(50).maxTimeMS(15000).toArray()))\n`,
      });
    },
  },
  "redis.info": { run: async (s, { c }) => s.need(REDIS(c, "INFO")) },
  "redis.keys": {
    run: async (s, { c, match = "*" }) => lines(await s.need(REDIS(c, `--scan --pattern ${q(V.text(match, 200))} | head -n 500`))),
  },
  "redis.get": {
    run: async (s, { c, key }) => {
      const k = q(V.text(key, 1000)),
        type = (await s.need(REDIS(c, "TYPE " + k))).trim();
      const cmd = (
        {
          string: `GET ${k}`,
          hash: `HGETALL ${k}`,
          list: `LRANGE ${k} 0 199`,
          set: `SRANDMEMBER ${k} 200`,
          zset: `ZRANGE ${k} 0 199 WITHSCORES`,
        } as Record<string, string>
      )[type];
      return { type, ttl: (await s.need(REDIS(c, "TTL " + k))).trim(), value: cmd ? (await s.need(REDIS(c, cmd))).slice(0, 200000) : "" };
    },
  },
} satisfies OperationsOf<`pg.${string}` | `mongo.${string}` | `redis.${string}`>;
async function pgq(s: Server, c: string, db: string, sql: string, ro: boolean): Promise<QueryResult> {
  V.text(sql, 200000);
  if (/^\s*\\/m.test(sql)) bad("Commands that start with a backslash only work in the terminal.");
  const t0 = Date.now(),
    rows = csv(await s.need(PSQL(c, db, ro), { input: sql.trim().replace(/;*$/, ";") + "\n", timeout: 70000, max: 8e6 }));
  return { rows: rows.slice(0, 1001), more: rows.length > 1001, ms: Date.now() - t0 };
}
