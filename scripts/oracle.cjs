// Independent column-major search, no application imports.
function enumerate(c) {
  const out = [],
    n = c.length,
    grid = [[], []],
    pos = new Map();
  function pred(x) {
    const a = pos.get(x.a),
      b = pos.get(x.b);
    switch (x.kind) {
      case "turned":
        return a.flip;
      case "upper":
        return !a.row;
      case "same":
        return a.row === b.row;
      case "before":
        return a.row === b.row && a.col < b.col;
      default:
        throw Error("bad fact");
    }
  }
  function step(k) {
    if (k === 2 * n) {
      const bad = new Set(
        c.cards.filter((x) => pred(x) !== x.yes).map((x) => x.box),
      );
      if (bad.size > c.allowance) return;
      out.push({
        key: grid
          .map((row) => row.map((x) => x.id + (x.flip ? "-" : "+")).join("."))
          .join("/"),
        denied: pos.get("N").row === pos.get("Q").row,
        yes: c.tests.filter(pred).map((t) => t.id),
      });
      return;
    }
    const row = k % 2,
      col = k >> 1;
    for (const x of c.fragments) {
      if (
        pos.has(x.id) ||
        !x.slots.includes(col) ||
        (!col && x.id !== (row ? "B" : "A"))
      )
        continue;
      for (const flip of x.turn ? [true, false] : [false]) {
        const [l, r] = flip ? [...x.marks].reverse() : x.marks;
        if (col === 0 ? l !== "^" : "^$".includes(l)) continue;
        if (col === n - 1 ? r !== "$" : "^$".includes(r)) continue;
        if (col) {
          const prev = grid[row][col - 1].r;
          if (l !== prev && prev !== "?" && l !== "?") continue;
        }
        grid[row][col] = { id: x.id, r, flip };
        pos.set(x.id, { row, col, flip });
        step(k + 1);
        pos.delete(x.id);
      }
    }
  }
  step(0);
  return out;
}
function tree(c, all, budget) {
  let nodes = 0;
  function walk(pool, left, credit, blank) {
    nodes++;
    const d = pool.filter((x) => x.denied).length,
      pairs = d * (pool.length - d),
      result = [["STOP", pairs, pairs, 0]];
    if (pairs)
      for (const t of left.filter((x) => x.cost <= credit)) {
        const other = left.filter(
          (x) => !x.patches.some((a) => t.patches.includes(a)),
        );
        let worst = 0,
          mean = 0,
          cost = t.cost;
        for (const y of blank ? [1, 0, 2] : [1, 0]) {
          const sub =
            y === 2 ? pool : pool.filter((w) => +w.yes.includes(t.id) === y);
          if (!sub.length) continue;
          const p =
            y === 2 ? 0.2 : (sub.length / pool.length) * (blank ? 0.8 : 1);
          const [, w, m, k] = walk(
            sub,
            other,
            credit - t.cost,
            blank && y !== 2,
          )[0];
          worst = Math.max(worst, w);
          mean += p * m;
          cost += p * k;
        }
        result.push([t.id, worst, mean, cost]);
      }
    return result.sort((a, b) => {
      for (let i = 1; i <= 3; i++)
        if (Math.abs(a[i] - b[i]) > 1e-9) return a[i] - b[i];
      return a[0] === "STOP" ? -1 : b[0] === "STOP" ? 1 : a[0] < b[0] ? -1 : 1;
    });
  }
  const start = performance.now(),
    choices = walk(all, c.tests, budget, true);
  return { choices, nodes, ms: performance.now() - start };
}
module.exports = { enumerate, tree };
if (require.main === module) {
  const fs = require("fs"),
    read = (f) => JSON.parse(fs.readFileSync(f)),
    c = read(process.argv[2] || "data/flood.json"),
    all = enumerate(c);
  const rs = new Map(),
    events = process.argv[3] ? read(process.argv[3]) : [];
  for (const x of events.slice(0, Number(process.argv[4] ?? events.length))) {
    const a = x.command || x;
    if (["record", "revise"].includes(a.action)) rs.set(a.test, a.answer);
  }
  const legal = all.filter((w) =>
    [...rs].every(
      ([id, a]) => a === "blank" || w.yes.includes(id) === (a === "yes"),
    ),
  );
  console.log(
    JSON.stringify(
      {
        total: legal.length,
        denied: legal.filter((w) => w.denied).length,
        affirmed: legal.filter((w) => !w.denied).length,
        keys: legal.map((w) => w.key),
        budgetTwo: tree(c, all, 2),
      },
      null,
      2,
    ),
  );
}
