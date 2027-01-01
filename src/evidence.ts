import { readFileSync } from "node:fs";
type Strip = {
  id: string;
  words: string;
  slots: number[];
  marks: string;
  ink: number;
  fibres: number;
  level: number;
  turn: boolean;
};
type Fact = { kind: string; a: string; b: string };
type Probe = Fact & { id: string; cost: number; patches: string[] };
type Collection = {
  name: string;
  length: number;
  budget: number;
  allowance: number;
  fragments: Strip[];
  cards: (Fact & { box: string; yes: boolean })[];
  tests: Probe[];
};
export type Reading = { test: string; answer: string; revision: number };
export type Position = { budget: number; readings: Reading[] };
const load = (name: string) =>
  JSON.parse(readFileSync("data/" + name + ".json", "utf8"));
export let collection: Collection = load(
  process.env.COLLECTION === "ash" ? "ash" : "flood",
);
export let model = load("model");
export function probability(s: { ink: number; fibres: number; gap: number }) {
  const z = [1, s.ink / 100, s.fibres / 100, s.gap / 25].reduce(
    (n, x, i) => n + x * model.w[i],
    0,
  );
  return Math.max(1e-9, Math.min(1 - 1e-9, 1 / (1 + Math.exp(-z))));
}
type Tile = Strip & { reverse: boolean; left: string; right: string };
type Rows = Tile[][];
export function holds(rows: Rows, rule: Fact) {
  const a = rows.findIndex((row) => row.some((t) => t.id === rule.a));
  const b = rows.findIndex((row) => row.some((t) => t.id === rule.b));
  switch (rule.kind) {
    case "upper":
      return a === 0;
    case "same":
      return a === b;
    case "turned":
      return rows[a].some((t) => t.id === rule.a && t.reverse);
    case "before":
      return (
        a === b &&
        rows.flat().findIndex((t) => t.id === rule.a) <
          rows.flat().findIndex((t) => t.id === rule.b)
      );
    default:
      return false;
  }
}
export const join = (left: string, right: string) =>
  !/[$^]/.test(left + right) &&
  (left === "?" || right === "?" || left === right);
function edge(a: Tile, b: Tile) {
  const x = {
    ink: 100 - Math.abs(a.ink - b.ink),
    fibres: 100 - Math.abs(a.fibres - b.fibres),
    gap: Math.abs(a.level - b.level),
  };
  return { from: a.id, to: b.id, ...x, p: probability(x) };
}
function describe(rows: Rows) {
  const disagreements = collection.cards.filter(
    (c) => holds(rows, c) !== c.yes,
  );
  const rejected = [...new Set(disagreements.map((c) => c.box))];
  const seams = rows.flatMap((row) =>
    row.slice(1).map((b, i) => edge(row[i], b)),
  );
  const names = rows.map((row) =>
    row.map((t) => t.id + (t.reverse ? "-" : "+")),
  );
  const key = names.map((row) => row.join(".")).join("/");
  const score = seams.reduce((n, e) => n + Math.log(Math.max(e.p, 1e-9)), 0);
  const denied = holds(rows, { kind: "same", a: "Q", b: "N" });
  return {
    key,
    names,
    denied,
    rejected,
    boxes: Object.fromEntries(
      rejected.map((b) => [b, disagreements.filter((c) => c.box === b)]),
    ),
    score,
    seams,
    lines: rows.map((r) => r.map((t) => t.words).join(" ")),
    answers: Object.fromEntries(
      collection.tests.map((t) => [t.id, holds(rows, t) ? "yes" : "no"]),
    ),
  };
}
type World = ReturnType<typeof describe>;
function enumerate(limit = collection.allowance) {
  const out: World[] = [];
  const size = collection.length;
  const used = new Set<string>(),
    rows: Rows = [[], []];
  function visit(n: number) {
    if (n === 2 * size) {
      const w = describe(rows);
      if (w.rejected.length <= limit) out.push(w);
      return;
    }
    const col = n % size,
      r = Math.floor(n / size),
      line = rows[r];
    for (const s of collection.fragments) {
      if (
        used.has(s.id) ||
        !s.slots.includes(col) ||
        (col === 0 && s.id !== (r === 0 ? "A" : "B"))
      )
        continue;
      for (const reverse of s.turn ? [false, true] : [false]) {
        const left = s.marks[reverse ? 1 : 0],
          right = s.marks[reverse ? 0 : 1];
        if (col && !join(line[col - 1].right, left)) continue;
        if ((!col && left !== "^") || (col === size - 1 && right !== "$"))
          continue;
        line.push({ ...s, reverse, left, right });
        used.add(s.id);
        visit(n + 1);
        used.delete(s.id);
        line.pop();
      }
    }
  }
  visit(0);
  return out.sort((a, b) => b.score - a.score || ascii(a.key, b.key));
}
const ascii = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
export function validate(c: Collection) {
  const ids = new Set(c.fragments.map((f) => f.id)),
    int = (x: number, max: number) => Number.isInteger(x) && x >= 0 && x <= max;
  if (
    !int(c.length, 7) ||
    c.length < 4 ||
    !int(c.budget, 6) ||
    !int(c.allowance, 12) ||
    ids.size !== 2 * c.length ||
    ids.size !== c.fragments.length ||
    !["A", "B", "Q", "N", "W"].every((x) => ids.has(x)) ||
    c.cards.length > 12 ||
    c.tests.length > 10 ||
    new Set(c.tests.map((t) => t.id)).size !== c.tests.length ||
    c.fragments.some(
      (f) =>
        !f.words?.trim() ||
        !f.id ||
        /[.+/-]/.test(f.id) ||
        !f.slots.length ||
        !f.slots.every((x) => int(x, c.length - 1)) ||
        f.marks.length !== 2 ||
        typeof f.turn !== "boolean" ||
        ![f.ink, f.fibres, f.level].every(Number.isFinite) ||
        Math.min(f.ink, f.fibres, f.level) < 0 ||
        Math.max(f.ink, f.fibres) > 100 ||
        f.level > 25,
    ) ||
    c.cards.some((x) => !x.box || typeof x.yes !== "boolean") ||
    c.tests.some(
      (t) =>
        !t.id ||
        t.id === "STOP" ||
        !Number.isInteger(t.cost) ||
        t.cost < 1 ||
        !t.patches.length ||
        t.patches.some((x) => !x),
    ) ||
    [...c.tests, ...c.cards].some(
      (t) =>
        !ids.has(t.a) ||
        !["upper", "turned", "same", "before"].includes(t.kind) ||
        (["same", "before"].includes(t.kind) && !ids.has(t.b)),
    )
  )
    throw Error("Invalid catalogue");
}
validate(collection);
let worlds = enumerate();
function survivors(readings: Reading[], all = worlds) {
  return all.filter((w) =>
    readings.every(
      (r) => r.answer === "blank" || w.answers[r.test] === r.answer,
    ),
  );
}
export function inspect(key: string, readings: Reading[]) {
  return survivors(readings).find((w) => w.key === key) ?? null;
}
function counts(pool: World[]) {
  const negative = pool.filter((w) => w.denied).length;
  return {
    negative,
    positive: pool.length - negative,
    pairs: negative * (pool.length - negative),
  };
}
export function analyse(readings: Reading[], limit = collection.allowance) {
  const all = limit === collection.allowance ? worlds : enumerate(limit),
    pool = survivors(readings, all);
  const { negative, positive, pairs } = counts(pool);
  const verdict = !pool.length
    ? "Conflict"
    : !negative
      ? "Affirmed"
      : !positive
        ? "Denied"
        : "Disputed";
  const sample = pool.slice(0, 12);
  const weights = pool.map((w) => Math.exp(w.score - (pool[0]?.score || 0)));
  const mass = weights.reduce((a, b) => a + b, 0);
  return {
    verdict,
    transcriptions: new Set(pool.map((w) => JSON.stringify(w.lines))).size,
    proof: explain(readings, all, verdict),
    constant: {
      denial: pool.length ? negative / pool.length : null,
      first: pool
        .map((w) => w.key)
        .sort()
        .slice(0, 5),
    },
    witnesses: [pool.find((w) => w.denied), pool.find((w) => !w.denied)].filter(
      Boolean,
    ),

    negative,
    positive,
    pairs,
    total: pool.length,
    confidence: mass
      ? weights.filter((_, i) => pool[i].denied).reduce((a, b) => a + b, 0) /
        mass
      : null,
    candidates: sample.map(({ key, score, denied, lines }) => ({
      key,
      score,
      denied,
      lines,
    })),
    contrast: pool.find((w) => w.denied !== pool[0].denied)?.key,
  };
}
export function remaining(s: Position) {
  const used = collection.tests.filter((t) =>
    s.readings.some((r) => r.test === t.id),
  );
  const patches = used.flatMap((t) => t.patches);
  return collection.tests.filter(
    (t) =>
      t.cost <= s.budget &&
      !s.readings.some((r) => r.test === t.id) &&
      !t.patches.some((p) => patches.includes(p)),
  );
}
function explain(rs: Reading[], all: World[], target: string) {
  if (target === "Disputed") return null;
  const xs = rs
    .filter((r) => r.answer !== "blank")
    .sort((a, b) => ascii(a.test, b.test));
  const sets = Array.from({ length: 2 ** xs.length }, (_, i) =>
    xs.filter((_, j) => i & (1 << j)),
  ).sort(
    (a, b) =>
      a.length - b.length ||
      ascii(
        JSON.stringify(a.map((x) => x.test)),
        JSON.stringify(b.map((x) => x.test)),
      ),
  );
  function find(drop: boolean) {
    const checked: number[] = [];
    for (const set of sets) {
      const p = survivors(drop ? xs.filter((x) => !set.includes(x)) : set, all);
      const n = p.filter((w) => w.denied).length;
      checked[set.length] = (checked[set.length] || 0) + 1;
      if (
        drop
          ? p.length
          : target === "Conflict"
            ? !p.length
            : p.length && (target === "Denied" ? n === p.length : n === 0)
      )
        return {
          tests: set.map((x) => x.test),
          checked,
          total: p.length,
          denials: n,
        };
    }
    return null;
  }
  return {
    minimum: find(false),
    withdraw: target === "Conflict" ? find(true) : undefined,
  };
}
type Choice = {
  id: string;
  worst: number;
  mean: number;
  cost: number;
  branches: any[];
};
const diff = (a: number, b: number) => (Math.abs(a - b) <= 1e-9 ? 0 : a - b);
export function recommend(s: Position, cheap = false) {
  const start = performance.now(),
    memo = new Map<string, Choice[]>();
  function solve(
    pool: World[],
    tests: Probe[],
    budget: number,
    blank: boolean,
  ): Choice[] {
    const key = JSON.stringify([
      pool.map((w) => w.key),
      tests.map((t) => t.id),
      budget,
      blank,
    ]);
    if (memo.has(key)) return memo.get(key)!;
    const { pairs } = counts(pool);
    const out: Choice[] = [
      { id: "STOP", worst: pairs, mean: pairs, cost: 0, branches: [] },
    ];
    memo.set(key, out);
    if (!pairs) return out;
    for (const t of tests) {
      if (t.cost > budget) continue;
      const rest = tests.filter(
        (u) => u !== t && !u.patches.some((x) => t.patches.includes(x)),
      );
      const q: Choice = {
        id: t.id,
        worst: 0,
        mean: 0,
        cost: t.cost,
        branches: [],
      };
      for (const answer of blank ? ["yes", "no", "blank"] : ["yes", "no"]) {
        const next =
          answer === "blank"
            ? pool
            : pool.filter((w) => w.answers[t.id] === answer);
        if (!next.length) continue;
        const p =
          answer === "blank"
            ? 0.2
            : ((blank ? 0.8 : 1) * next.length) / pool.length;
        const best = solve(
          next,
          rest,
          budget - t.cost,
          blank && answer !== "blank",
        )[0];
        q.worst = Math.max(q.worst, best.worst);
        q.mean += p * best.mean;
        q.cost += p * best.cost;
        q.branches.push({
          answer,
          p,
          size: next.length,
          budget: budget - t.cost,
          pairs: best.worst,
          next: best.id,
          children: best.branches,
        });
      }
      out.push(q);
    }
    const price = (x: Choice) =>
      tests.find((t) => t.id === x.id)?.cost ?? Infinity;
    return out.sort((a, b) =>
      cheap
        ? price(a) - price(b) || ascii(a.id, b.id)
        : a.worst - b.worst ||
          diff(a.mean, b.mean) ||
          diff(a.cost, b.cost) ||
          (a.id === "STOP" ? -1 : b.id === "STOP" ? 1 : ascii(a.id, b.id)),
    );
  }
  const pool = survivors(s.readings);
  const choices = pool.length
    ? solve(
        pool,
        remaining(s),
        s.budget,
        !s.readings.some((r) => r.answer === "blank"),
      )
    : [];
  return {
    choices: choices.map((x) => ({
      ...x,
      branches: x.branches.map((b) => ({
        ...b,
        children: b.children.map(({ children, ...y }: any) => y),
      })),
    })),
    states: memo.size,
    ms: performance.now() - start,
  };
}

export type Archive = { collection: Collection; model: typeof model };
export function frozen<T>(a: Archive | undefined, fn: () => T): T {
  if (!a || JSON.stringify(a) === JSON.stringify({ collection, model }))
    return fn();
  const previous = { collection, model, worlds };
  try {
    collection = a.collection;
    model = a.model;
    validate(collection);
    worlds = enumerate();
    return fn();
  } finally {
    ({ collection, model, worlds } = previous);
  }
}
