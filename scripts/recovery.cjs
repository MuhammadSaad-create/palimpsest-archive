// Run from the project root. Only read the live database. The disposable lab owns its own network, storage and credentials.
const fs = require("node:fs"),
  { execFileSync } = require("node:child_process"),
  assert = require("node:assert/strict"),
  crypto = require("node:crypto");
const id = "palcheck-" + crypto.randomBytes(6).toString("hex");
const pg = id + "-db",
  api = id + "-api",
  bad = id + "-broken",
  brokenTag = id + ":broken";
const execute = (args, input) =>
  execFileSync("docker", args, {
    input,
    maxBuffer: 128 * 1024 * 1024,
    timeout: 120000,
    stdio: ["pipe", "pipe", "pipe"],
  });
const docker = (...a) => execute(a).toString().trim();
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const read = (p) =>
  JSON.parse(fs.readFileSync("evidence/" + p + ".json", "utf8"));
const result = { at: new Date().toISOString(), checks: [] };
const save = () =>
  fs.writeFileSync(
    "evidence/recovery-check.json",
    JSON.stringify(result, null, 2),
  );
function pass(message) {
  console.log("PASS", message);
  result.checks.push(message);
  save();
}
const psql = [
  "psql",
  "-X",
  "-v",
  "ON_ERROR_STOP=1",
  "-U",
  "evidence",
  "-d",
  "evidence",
  "-Atc",
];
const live = (sql) => docker("compose", "exec", "-T", "db", ...psql, sql);
const restored = (sql) => docker("exec", pg, ...psql, sql);
async function waitFor(fn) {
  for (let i = 0; i < 40; i++) {
    try {
      const found = fn();
      if (found) return found;
    } catch {}
    await pause(500);
  }
  throw Error("Isolated service readiness timed out");
}
function checkRuns() {
  for (const name of ["healthy", "interrupted"]) {
    const { summary, samples } = read(name);
    assert.match(summary.run, /^load-[0-9]+$/);
    const counts = JSON.parse(
      live(
        "select coalesce(json_agg(t),'[]') from (select folio,key,count(*)::int as n from decision where folio like '" +
          summary.run +
          "-%' group by folio,key)t",
      ),
    );
    const keys = samples
      .filter((s) => s.key)
      .map((s) => ({
        folio: s.id,
        key: s.key,
        ack: !s.error,
        accepted:
          counts.find((c) => c.folio === s.id && c.key === s.key)?.n || 0,
      }));
    assert.equal(keys.length, 100);
    result[name] = {
      summary,
      accepted: keys.filter((k) => k.accepted === 1).length,
      exceptions: keys.filter((k) => !k.ack || k.accepted !== 1),
      keys,
    };
    console.log(
      name,
      result[name].accepted,
      "keys committed once",
      result[name].exceptions,
    );
    save();
    assert.ok(
      keys.every((k) => k.accepted <= 1 && (!k.ack || k.accepted === 1)),
      "An acknowledged command is missing or duplicated",
    );
  }
  pass("Compared all 200 operation keys with the live journal");
}
async function run() {
  const rows = read("lab-journal"),
    folio = rows[0].folio;
  assert.match(folio, /^[a-z0-9-]{1,40}$/);
  assert.equal(rows.at(-1).snapshot.phase, "Published");
  result.folio = folio;
  result.source = execFileSync("git", ["rev-parse", "HEAD"], {
    encoding: "utf8",
  }).trim();
  const image = docker(
    "inspect",
    "--format",
    "{{.Image}}",
    docker("compose", "ps", "-q", "east"),
  );
  assert.match(image, /^sha256:[a-f0-9]{64}$/);
  result.localImage = image;
  checkRuns();
  const backup = execute([
    "compose",
    "exec",
    "-T",
    "db",
    "pg_dump",
    "-U",
    "evidence",
    "-Fc",
    "--no-owner",
    "evidence",
  ]);
  assert.equal(backup.subarray(0, 5).toString(), "PGDMP");
  result.backupBytes = backup.length;
  docker("network", "create", "--internal", id);
  const secret = () => crypto.randomBytes(32).toString("hex");
  const vars = {
    POSTGRES_PASSWORD: secret(),
    CURATOR_PASSWORD: secret(),
    HISTORIAN_PASSWORD: secret(),
    EXAMINER_PASSWORD: secret(),
    JWT_SECRET: secret(),
  };
  vars.DATABASE_URL =
    "postgres://evidence:" +
    vars.POSTGRES_PASSWORD +
    "@" +
    pg +
    ":5432/evidence";
  Object.assign(process.env, vars);
  docker(
    "run",
    "-d",
    "--network",
    id,
    "--name",
    pg,
    "-e",
    "POSTGRES_USER=evidence",
    "-e",
    "POSTGRES_PASSWORD",
    "postgres:17-alpine",
  );
  await waitFor(() =>
    docker(
      "exec",
      pg,
      "pg_isready",
      "-h",
      "127.0.0.1",
      "-U",
      "evidence",
    ).includes("accepting connections"),
  );
  execute(
    [
      "exec",
      "-i",
      pg,
      "pg_restore",
      "--exit-on-error",
      "--no-owner",
      "-U",
      "evidence",
      "-d",
      "evidence",
    ],
    backup,
  );
  const restoredRows = JSON.parse(
    restored(
      "select json_agg(row_to_json(d) order by version) from (select version,key,actor,command::json as command,snapshot::json as snapshot from decision where folio='" +
        folio +
        "') d",
    ),
  );
  fs.mkdirSync("exports", { recursive: true });
  const file = "exports/" + id + ".json";
  fs.writeFileSync(file, JSON.stringify(restoredRows));
  const replay = (p) =>
    JSON.parse(
      execFileSync(process.execPath, ["scripts/replay.cjs", p], {
        encoding: "utf8",
      }),
    );
  const expected = replay("evidence/lab-journal.json");
  assert.deepEqual(replay(file), expected);
  assert.deepEqual(
    JSON.parse(restored("select state from folio where id='" + folio + "'")),
    rows.at(-1).snapshot,
  );
  result.version = expected.version;
  result.finding = expected.finding.verdict;
  pass(
    "Restored PostgreSQL dump to a separate instance and reproduced publication",
  );
  const start = () =>
    docker(
      "run",
      "-d",
      "--network",
      id,
      "--name",
      api,
      ...Object.keys(vars)
        .filter((x) => x !== "POSTGRES_PASSWORD")
        .flatMap((x) => ["-e", x]),
      "-e",
      "RELEASE_ID=rollback-check",
      image,
    );
  async function verify() {
    const js = `(async()=>{const base='http://127.0.0.1:3000';const h=await(await fetch(base+'/health')).json();if(!h.ok||h.release!=='rollback-check')throw Error();const r=await fetch(base+'/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'historian',password:process.env.HISTORIAN_PASSWORD})});const token=(await r.json()).token;const s=await(await fetch(base+'/api/folio/${folio}',{headers:{Authorization:'Bearer '+token}})).json();console.log(JSON.stringify({phase:s.phase,version:s.version,finding:s.finding.verdict,node:h.node}))})()`;
    const v = await waitFor(() =>
      JSON.parse(docker("exec", api, "node", "-e", js)),
    );
    assert.equal(v.phase, "Published");
    assert.equal(v.version, expected.version);
    assert.equal(v.finding, expected.finding.verdict);
    return v;
  }
  start();
  result.before = await verify();
  pass("Authenticated isolated application reads the restored publication");
  const goodTag = id + ":previous";
  docker("tag", image, goodTag);
  execute(
    ["build", "--pull=false", "-t", brokenTag, "-"],
    Buffer.from("FROM " + goodTag + '\nCMD ["node","-e","process.exit(42)"]\n'),
  );
  result.failedImage = docker(
    "image",
    "inspect",
    "--format",
    "{{.Id}}",
    brokenTag,
  );
  docker("rm", "-f", api);
  docker("run", "-d", "--name", bad, "--network", id, brokenTag);
  result.failureExit = Number(docker("wait", bad));
  assert.equal(result.failureExit, 42);
  pass("Isolated deliberately broken candidate exited 42");
  start();
  result.after = await verify();
  assert.equal(docker("inspect", "--format", "{{.Image}}", api), image);
  pass("Previous image restored with original publication intact");
}
run()
  .catch((e) => {
    result.failed = true;
    save();
    console.error("Check stopped:", e.message.split("\n")[0]);
    process.exitCode = 1;
  })
  .finally(() => {
    for (const x of [api, bad, pg])
      try {
        docker("rm", "-fv", x);
      } catch {}
    for (const x of [brokenTag, id + ":previous"])
      try {
        docker("image", "rm", x);
      } catch {}
    try {
      docker("network", "rm", id);
    } catch {}
  });
