const { test } = require("node:test"),
  assert = require("node:assert/strict");
const E = require("../dist/evidence"),
  F = require("../dist/folio"),
  O = require("../scripts/oracle.cjs");
const c = E.collection,
  eq = assert.deepEqual;
function apply(
  s,
  action,
  extra = {},
  actor = ["record", "revise"].includes(action)
    ? "examiner"
    : action === "publish"
      ? "historian"
      : "curator",
) {
  return F.decide(
    s,
    { version: s.version, key: "k" + s.version, action, ...extra },
    actor,
  );
}
const study = apply(F.opening(), "open"),
  pend = apply(study, "authorise", { test: "T4" }),
  read = (answer) => apply(pend, "record", { test: "T4", answer }),
  blank = read("blank"),
  yes = read("yes"),
  rev = { test: "T4", answer: "no", reason: "image" };
function rejects(name, f) {
  test(name, () => assert.throws(f));
}
test("outer left cannot wildcard", () => eq(E.join("?", "^"), false));
test("outer right cannot join itself", () => eq(E.join("$", "$"), false));
test("before excludes other row", () =>
  eq(
    E.holds([[{ id: "A" }], [{ id: "B" }]], { kind: "before", a: "A", b: "B" }),
    false,
  ));
test("oracle opening", () => {
  const a = O.enumerate(c);
  eq(a.length, 32);
  eq(E.analyse([]).total, a.length);
  for (const x of a) eq(E.inspect(x.key, []).denied, x.denied);
});
test("transcriptions", () => eq(E.analyse([]).transcriptions, 4));
test("opposing pairs", () => eq(E.analyse([]).pairs, 256));
test("independent budget two", () => {
  const ref = O.tree(c, O.enumerate(c), 2).choices,
    result = E.recommend({ budget: 2, readings: [] }).choices;
  eq(result.length, ref.length);
  ref.forEach(([id, w, m, k], i) => {
    const r = result[i];
    eq([r.id, r.worst], [id, w]);
    assert.ok(Math.abs(r.mean - m) < 1e-9 && Math.abs(r.cost - k) < 1e-9);
  });
});
test("full decision", () => eq(E.recommend(study).choices[0].id, "T6"));
test("zero credits", () =>
  eq(E.recommend({ ...study, budget: 0 }).choices[0].id, "STOP"));
test("pending charged", () => eq(pend.budget, 3));
test("blank preserves all", () => eq(E.analyse(blank.readings).total, 32));
test("blank consumes shared patch", () =>
  eq(
    E.remaining(blank).some((t) => t.id === "T2"),
    false,
  ));
test("no blank branch after blank", () =>
  eq(
    E.recommend(blank).choices.some((t) =>
      t.branches.some((b) => b.answer === "blank"),
    ),
    false,
  ));
rejects("second blank", () =>
  apply(apply(blank, "authorise", { test: "T5" }), "record", {
    test: "T5",
    answer: "blank",
  }),
);
rejects("wrong pending test", () =>
  apply(pend, "record", { test: "T5", answer: "yes" }),
);
rejects("blank revision", () => apply(blank, "revise", rev));
rejects("same answer", () => apply(yes, "revise", { ...rev, answer: "yes" }));
rejects("empty reason", () => apply(yes, "revise", { ...rev, reason: " " }));
rejects("wrong desk", () => apply(yes, "submit", {}, "historian"));
rejects("stale", () => apply(yes, "submit", { version: 1 }));
rejects("extra answer", () => apply(yes, "submit", { answer: "no" }));
rejects("double open", () => apply(study, "open"));
rejects("publish out of order", () => apply(yes, "publish"));
rejects("published frozen", () =>
  apply(apply(apply(yes, "submit"), "publish"), "revise", rev),
);
test("revision no cost", () => {
  const s = apply(yes, "revise", rev);
  eq([s.budget, s.readings[0].revision, yes.readings[0].answer], [3, 2, "yes"]);
});
test("minimal decisive pair", () =>
  eq(
    E.analyse([...yes.readings, { test: "T5", answer: "no" }]).proof.minimum
      .tests,
    ["T4", "T5"],
  ));
test("ash conflict and repair", () =>
  E.frozen({ collection: require("../data/ash.json"), model: E.model }, () => {
    const rs = ["yes", "yes", "no"].map((answer, i) => ({
        test: "L" + (i + 1),
        answer,
      })),
      f = E.analyse(rs);
    eq(f.verdict, "Conflict");
    eq(f.confidence, null);
    eq(f.proof.minimum.tests, ["L1", "L2", "L3"]);
    eq(f.proof.withdraw.tests, ["L1"]);
    rs[2].answer = "yes";
    eq(E.analyse(rs).verdict, "Affirmed");
  }));
for (const [field, value] of [
  ["length", 8],
  ["budget", 7],
  ["allowance", -1],
])
  rejects("invalid " + field, () => E.validate({ ...c, [field]: value }));
let seed = 9377;
for (let i = 0; i < 4; i++)
  test("generated small folio " + i, () => {
    const cc = structuredClone(c);
    cc.length = 4;
    cc.cards = [];
    cc.tests = [];
    cc.fragments = "ABQWNGHI".split("").map((id, j) => ({
      ...c.fragments[j],
      id,
      slots: [j >> 1],
      marks:
        j < 2
          ? "^x"
          : j > 5
            ? "x$"
            : (seed = (seed * 16807) % 2147483647) % 2
              ? "xx"
              : "x?",
      turn: j === 2 || j === 3,
    }));
    E.frozen({ collection: cc, model: E.model }, () =>
      eq(E.analyse([]).total, O.enumerate(cc).length),
    );
  });
