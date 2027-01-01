import { frozen } from "./evidence";
import { isDeepStrictEqual } from "node:util";
import {
  DataSource,
  Entity,
  Column,
  PrimaryColumn,
  PrimaryGeneratedColumn,
  Index,
} from "typeorm";
import {
  Injectable,
  ConflictException,
  BadRequestException,
} from "@nestjs/common";
import { createClient } from "redis";
import { Command, State, decide, opening, view } from "./folio";
import { Counter } from "prom-client";
@Entity()
export class Folio {
  @PrimaryColumn() id!: string;
  @Column("simple-json") state!: State;
}
@Entity()
@Index(["folio", "version"], { unique: true })
@Index(["folio", "key"], { unique: true })
export class Decision {
  @PrimaryGeneratedColumn() seq!: number;
  @Column() folio!: string;
  @Column() version!: number;
  @Column() actor!: string;
  @Column() key!: string;
  @Column("simple-json") command!: Command;
  @Column("simple-json") snapshot!: State;
  @Column() at!: string;
}
const url = process.env.DATABASE_URL;
const common = { entities: [Folio, Decision], synchronize: !url };
export const db = new DataSource(
  url
    ? { type: "postgres", url, ...common }
    : {
        type: "sqljs",
        location: process.env.DB_FILE || "palimpsest.sqlite",
        autoSave: true,
        ...common,
      },
);
const hits = new Counter({
  name: "palimpsest_cache_reads_total",
  help: "Read paths",
  labelNames: ["result"],
});
const commits = new Counter({
  name: "palimpsest_decisions_total",
  help: "Decisions",
  labelNames: ["action"],
});
const cache = process.env.REDIS_URL
  ? createClient({ url: process.env.REDIS_URL, disableOfflineQueue: true })
  : null;
cache?.on("error", () => console.warn("Cache offline"));
export async function init() {
  await db.initialize();
  if (cache)
    void cache.connect().catch(() => console.warn("Cache unavailable"));
}
@Injectable()
export class Ledger {
  private tail = Promise.resolve();
  async events(id: string) {
    return db
      .getRepository(Decision)
      .find({ where: { folio: id }, order: { version: "ASC" } });
  }
  async read(id: string, cut?: number) {
    const live =
      (await db.getRepository(Folio).findOneBy({ id }))?.state ?? opening();
    const v = cut ?? live.version;
    if (!Number.isSafeInteger(v) || v < 0 || v > live.version)
      throw new BadRequestException("Unknown version");
    const k = "pal:v2:" + id + ":" + v + ":" + live.version;
    const cached = cache?.isReady ? await cache.get(k).catch(() => null) : null;
    if (cached) {
      hits.inc({ result: "hit" });
      return JSON.parse(cached);
    }
    hits.inc({ result: cache && !cache.isReady ? "offline" : "miss" });
    const state =
      v === live.version
        ? live
        : v
          ? (
              await db
                .getRepository(Decision)
                .findOneByOrFail({ folio: id, version: v })
            ).snapshot
          : frozen(live.archive, opening);
    const data = frozen(state.archive, () => ({ ...view(state), id }));
    if (cache?.isReady)
      await cache.set(k, JSON.stringify(data), { EX: 20 }).catch(() => null);
    return data;
  }
  async apply(id: string, c: Command, actor: string) {
    let inserted = false;
    const run = () =>
      db.transaction(async (manager) => {
        const repo = manager.getRepository(Folio);
        if (url) await manager.query("SET LOCAL lock_timeout = '4s'");
        if (url)
          await manager.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
            id,
          ]);
        let folio = await repo.findOne({
          where: { id },
          ...(url ? { lock: { mode: "pessimistic_write" as const } } : {}),
        });
        if (!folio) folio = repo.create({ id, state: opening() });
        const journal = manager.getRepository(Decision);
        const prev = await journal.findOneBy({ folio: id, key: c.key });
        if (prev) {
          if (
            prev.actor !== actor ||
            !isDeepStrictEqual(
              { ...prev.command },
              JSON.parse(JSON.stringify(c)),
            )
          )
            throw new ConflictException("Key taken");
          return frozen(prev.snapshot.archive, () => ({
            ...view(prev.snapshot),
            id,
          }));
        }
        const before = folio.state;
        folio.state = frozen(before.archive, () => decide(before, c, actor));
        inserted = true;
        await repo.save(folio);
        await journal.insert({
          folio: id,
          version: folio.state.version,
          key: c.key,
          actor,
          command: c,
          snapshot: folio.state,
          at: new Date().toISOString(),
        });
        const result = folio.state;
        return frozen(result.archive, () => ({ ...view(result), id }));
      });
    const op = url ? run() : this.tail.then(run);
    if (!url)
      this.tail = op.then(
        () => {},
        () => {},
      );
    const state = await op;
    if (inserted) commits.inc({ action: c.action });

    return state;
  }
}
