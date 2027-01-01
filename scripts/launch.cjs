const fs = require("fs"),
  { execFileSync: exec } = require("child_process");
const run = (cmd, ...args) => exec(cmd, args, { stdio: "inherit" });
const docker = (...args) => run("docker", ...args);
const node = (...args) => run(process.execPath, ...args);
const base = "http://127.0.0.1:18080";
async function main() {
  if (!fs.existsSync(".env")) node("scripts/setup.cjs");
  else if (process.argv.includes("--rotate-curator")) {
    const data = fs.readFileSync(".env", "utf8");
    if (!/^CURATOR_PASSWORD=.+/m.test(data))
      throw Error("Check curator environment setting");
    fs.writeFileSync(
      ".env",
      data.replace(
        /^CURATOR_PASSWORD=.*/m,
        "CURATOR_PASSWORD=" + require("crypto").randomBytes(24).toString("hex"),
      ),
    );
  }
  if (!fs.existsSync("node_modules/typescript/bin/tsc"))
    run(
      process.platform === "win32" ? "cmd.exe" : "npm",
      ...(process.platform === "win32" ? ["/c", "npm.cmd", "ci"] : ["ci"]),
    );
  node("node_modules/typescript/bin/tsc");
  process.env.BASE_URL = base;
  process.env.IMAGE = "palimpsest:local";
  process.env.COLLECTION = "flood";
  process.env.RELEASE_ID = "palimpsest-r2";
  docker("compose", "config", "--quiet");
  docker("build", "-t", "palimpsest:local", ".");
  docker("compose", "up", "--no-build", "-d", "--wait", "db", "cache");
  exec(
    "docker",
    [
      "compose",
      "exec",
      "-T",
      "db",
      "psql",
      "-v",
      "ON_ERROR_STOP=1",
      "-U",
      "evidence",
      "-d",
      "evidence",
    ],
    {
      input: fs.readFileSync("ops/002.sql"),
      stdio: ["pipe", "inherit", "inherit"],
    },
  );
  docker(
    "compose",
    "up",
    "--no-build",
    "--force-recreate",
    "-d",
    "--wait",
    "--wait-timeout",
    "150",
  );
  docker("compose", "ps");
  const h = await (await fetch(base + "/health")).json();
  if (!h.ok || h.release !== process.env.RELEASE_ID)
    throw Error("Unexpected release");
  const id = "demo-" + Date.now();
  node("--env-file=.env", "scripts/field.cjs", "data/hearing.json", id);
  const replay = JSON.parse(
    exec(process.execPath, ["scripts/replay.cjs", "exports/" + id + ".json"]),
  );
  if (
    replay.phase !== "Published" ||
    replay.version !== 7 ||
    replay.finding.verdict !== "Affirmed"
  )
    throw Error("Check hearing");
  fs.mkdirSync("evidence", { recursive: true });
  fs.copyFileSync("exports/" + id + ".json", "evidence/lab-journal.json");
  fs.writeFileSync(
    "evidence/lab-release.json",
    JSON.stringify(
      {
        id,
        h,
        version: replay.version,
        verdict: replay.finding.verdict,
        image: exec("docker", [
          "image",
          "inspect",
          "palimpsest:local",
          "--format",
          "{{.Id}}",
        ])
          .toString()
          .trim(),
      },
      null,
      2,
    ),
  );
  console.log("Verified publication at " + base + "/?folio=" + id + "#/ledger");
  console.log("New study at " + base + "/?folio=study-" + Date.now() + "#/lab");
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
