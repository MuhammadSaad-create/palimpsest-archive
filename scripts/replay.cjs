const { opening, view, decide } = require("../dist/folio"),
  { frozen } = require("../dist/evidence");
const events = JSON.parse(require("fs").readFileSync(process.argv[2]));
const at = Number(process.argv[3] ?? events.length);
if (!Number.isInteger(at) || at < 0 || at > events.length)
  throw Error("Unknown decision");
const archive = events[0]?.snapshot?.archive;
frozen(archive, () => {
  let s = opening();
  for (const e of events.slice(0, at)) {
    if (e.version !== s.version + 1 || e.key !== e.command.key)
      throw Error("Unexpected sequence at " + (s.version + 1));
    s = decide(s, e.command, e.actor);
    if (!require("util").isDeepStrictEqual(s, e.snapshot))
      throw Error("First divergence at " + e.version);
  }
  console.log(JSON.stringify(view(s), null, 2));
});
