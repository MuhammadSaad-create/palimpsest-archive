const rows = require("../data/archive.json");
const { probability } = require("../dist/evidence");
const train = rows.filter((r) => r.batch <= 75),
  test = rows.filter((r) => r.batch > 90);
const mean = (a) => a.reduce((n, v) => n + v, 0) / a.length;
const constant = mean(train.map((s) => s.joined));
function summary(predict, testRows = test) {
  const bins = Array.from({ length: 5 }, () => []);
  const obs = testRows.map((row) => {
    const p = predict(row);
    bins[Math.min(4, Math.floor(p * 5))].push({ p, y: row.joined });
    return (p - row.joined) ** 2;
  });
  return {
    n: obs.length,
    brier: mean(obs),
    bands: bins.map((b, i) => ({
      lower: i / 5,
      n: b.length,
      predicted: mean(b.map((s) => s.p)),
      observed: mean(b.map((s) => s.y)),
    })),
  };
}
function neighbours(r) {
  const near = train
    .map((x) => [
      Math.pow((x.ink - r.ink) / 100, 2) +
        Math.pow((x.fibres - r.fibres) / 100, 2) +
        Math.pow((x.gap - r.gap) / 25, 2),
      x.joined,
    ])
    .sort((a, b) => a[0] - b[0])
    .slice(0, 31);
  return mean(near.map((x) => x[1]));
}
const methods = {
  constant: () => constant,
  logit: probability,
  knn31: neighbours,
};
const compare = (set) =>
  Object.fromEntries(
    Object.entries(methods).map(([name, f]) => [name, summary(f, set)]),
  );
console.log(
  JSON.stringify(
    {
      development: compare(rows.filter((x) => x.batch > 75 && x.batch <= 90)),
      final: compare(test),
    },
    null,
    2,
  ),
);
