const { Client } = require("pg"),
  fs = require("fs"),
  assert = require("node:assert/strict"),
  { execFileSync } = require("child_process");
const url = new URL(process.env.DATABASE_URL),
  a = new Client({ connectionString: url.href });
const db = "restore_" + Date.now();
(async () => {
  await a.connect();
  await a.query("CREATE DATABASE " + db);
  url.pathname = "/" + db;
  const b = new Client({ connectionString: url.href });
  await b.connect();
  try {
    const id = require("../evidence/journal.json")[0].folio;
    await a.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const snapshot = {};
    for (const table of ["folio", "decision"])
      snapshot[table] = (
        await a.query(
          "select * from " +
            table +
            " where " +
            (table === "folio" ? "id" : "folio") +
            "=$1",
          [id],
        )
      ).rows;
    await a.query("COMMIT");
    fs.mkdirSync("exports", { recursive: true });
    fs.writeFileSync("exports/backup.json", JSON.stringify(snapshot));
    const backup = JSON.parse(fs.readFileSync("exports/backup.json"));
    await b.query(fs.readFileSync("ops/schema.sql", "utf8"));
    for (const table of ["folio", "decision"])
      await b.query(
        "insert into " +
          table +
          " select * from json_populate_recordset(null::" +
          table +
          ",$1)",
        [JSON.stringify(backup[table])],
      );
    await b.query(
      "SELECT setval(pg_get_serial_sequence('decision','seq'),max(seq)) FROM decision",
    );
    await b.query(fs.readFileSync("ops/002.sql", "utf8"));
    const rows = (
      await b.query("SELECT * FROM decision ORDER BY version")
    ).rows.map((x) => ({
      ...x,
      command: JSON.parse(x.command),
      snapshot: JSON.parse(x.snapshot),
    }));
    fs.writeFileSync("exports/restored.json", JSON.stringify(rows));
    const output = JSON.parse(
      execFileSync(process.execPath, [
        "scripts/replay.cjs",
        "exports/restored.json",
      ]),
    );
    assert.deepEqual(output, require("../evidence/replayed.json"));
    assert.deepEqual(
      JSON.parse((await b.query("SELECT state FROM folio")).rows[0].state),
      rows.at(-1).snapshot,
    );
    console.log(
      "PASS separate database logical folio restore, migration 002, replay and state equality",
      id,
      output.version,
      output.phase,
    );
  } finally {
    await b.end();
    await a.query("DROP DATABASE " + db);
    await a.end();
  }
})();
