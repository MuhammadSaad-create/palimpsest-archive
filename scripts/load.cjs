const { login, request } = require("./rehearsal.cjs"),
  os = require("os"),
  fs = require("fs"),
  { execFileSync } = require("child_process");
const base = process.env.BASE_URL || "http://127.0.0.1:3000";
const interrupted = process.argv.includes("--interrupt");
const compose = (...args) =>
  execFileSync("docker", ["compose", ...args], { stdio: "inherit" });
async function main() {
  const token = await login("curator"),
    run = "load-" + Date.now(),
    samples = [],
    events = [];
  const headers = {
    Authorization: "Bearer " + token,
    "Content-Type": "application/json",
  };
  const stamp = (name) => events.push({ name, at: new Date() });
  let down = false;
  async function one(i, warm = false) {
    const write = !warm && i % 10 === 0,
      id = write ? run + "-" + i : run + "-read-" + (i % 10),
      key = write ? "op-" + i : undefined;
    const at = new Date(),
      start = performance.now();
    let status = 0,
      node,
      requestId,
      error;
    try {
      const r = await fetch(base + "/api/folio/" + id, {
        method: write ? "POST" : "GET",
        headers,
        body: write
          ? JSON.stringify({ version: 0, key, action: "open" })
          : undefined,
        signal: AbortSignal.timeout(10000),
      });
      node = r.headers.get("x-node");
      requestId = r.headers.get("x-request-id");
      const text = await r.text();
      status = r.status;
      if (!r.ok || JSON.parse(text).version !== (write ? 1 : 0))
        error = "unexpected";
    } catch (e) {
      error = e.name;
    }
    if (!warm)
      samples.push({
        i,
        id,
        key,
        at,
        status,
        node,
        requestId,
        error,
        ms: performance.now() - start,
      });
  }
  for (let j = 0; j < 100; j++) await one(j, true);
  const start = performance.now();
  try {
    for (let j = 0; j < 1000; j += 20) {
      if (interrupted && j === 200) {
        stamp("stopping west");
        down = true;
        compose("stop", "west");
        stamp("west stopped");
        await new Promise((r) => setTimeout(r, 22000));
        try {
          fs.writeFileSync(
            "evidence/alerts.json",
            await (await fetch("http://127.0.0.1:9090/api/v1/alerts")).text(),
          );
        } catch {}
      }
      if (interrupted && j === 720) {
        compose("start", "west");
        compose("up", "--no-build", "--wait", "-d", "west");
        compose("exec", "-T", "edge", "nginx", "-s", "reload");
        down = false;
        stamp("west restored");
      }
      await Promise.all(Array.from({ length: 20 }, (_, i) => one(j + i)));
    }
  } finally {
    if (down) compose("start", "west");
  }
  const seconds = (performance.now() - start) / 1000;
  const reads = samples
    .filter((x) => !x.key && !x.error)
    .map((x) => x.ms)
    .sort((a, b) => a - b);
  const quant = (p) => reads[Math.ceil(p * reads.length) - 1];
  const journal = [];
  for (const x of samples.filter((x) => x.key)) {
    try {
      const rows = await request("api/folio/" + x.id + "/events", token);
      journal.push({
        key: x.key,
        ack: !x.error,
        accepted: rows.filter((y) => y.key === x.key).length,
      });
    } catch {
      journal.push({ key: x.key, unknown: true });
    }
  }
  const summary = {
    run,
    seed: "every tenth operation",
    cpu: os.cpus()[0].model,
    cores: os.cpus().length,
    bytes: os.totalmem(),
    seconds,
    throughput: 1000 / seconds,
    reads: reads.length,
    p50: quant(0.5),
    p95: quant(0.95),
    errors: samples.filter((x) => x.error).length,
    timeouts: samples.filter((x) => x.error === "TimeoutError").length,
    conflicts: samples.filter((x) => x.status === 409).length,
    accepted: journal.filter((x) => x.accepted === 1).length,
    replicas: samples.reduce((m, x) => {
      m[x.node] = (m[x.node] || 0) + 1;
      return m;
    }, {}),
    events,
  };
  fs.mkdirSync("evidence", { recursive: true });
  fs.writeFileSync(
    "evidence/" + (interrupted ? "interrupted" : "healthy") + ".json",
    JSON.stringify({ summary, journal, samples }, null, 2),
  );
  console.log(summary);
  if (
    !interrupted &&
    (summary.errors >= 10 ||
      summary.accepted !== 100 ||
      !reads.length ||
      summary.p95 >= 500)
  )
    process.exitCode = 1;
}
main();
