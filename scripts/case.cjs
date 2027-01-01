const e = require("../dist/evidence"),
  { opening, view, decide } = require("../dist/folio");
const actions = require(
  process.env.COLLECTION === "ash"
    ? "../data/appeal.json"
    : "../data/hearing.json",
);
let s = opening();
const rows = [];
for (const [i, a] of actions.entries()) {
  const actor = ["record", "revise"].includes(a.action)
    ? "examiner"
    : a.action === "publish"
      ? "historian"
      : "curator";
  s = decide(s, { ...a, version: i, key: "case-" + i }, actor);
  const { finding, freePatches } = view(s);
  const plan = s.phase === "Study" ? e.recommend(s) : null;
  rows.push({
    version: s.version,
    action: a,
    budget: s.budget,
    freePatches,
    finding,
    plan,
    cheap: s.phase === "Study" ? e.recommend(s, true).choices[0] : null,
    blank: s.readings.map((r) => [
      r.test,
      e.analyse(s.readings.filter((x) => x !== r)).verdict,
    ]),
  });
  console.error(
    i + 1,
    finding.total,
    finding.transcriptions,
    finding.negative,
    finding.verdict,
    plan?.choices[0]?.id,
    JSON.stringify(finding.proof),
  );
}
console.log(JSON.stringify(rows, null, 2));
