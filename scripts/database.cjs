const { Client } = require("pg"),
  fs = require("fs");
const a = new Client({ connectionString: process.env.DATABASE_URL }),
  b = new Client({ connectionString: process.env.DATABASE_URL });
(async () => {
  await a.connect();
  await b.connect();
  try {
    await a.query("BEGIN");
    await b.query("BEGIN");
    await a.query("select pg_advisory_xact_lock(hashtext('lock-example'))");
    const other = await b.query(
      "select pg_try_advisory_xact_lock(hashtext('unrelated')) as ok",
    );
    await b.query("SET LOCAL lock_timeout='350ms'");
    const start = performance.now();
    let blocked = false;
    try {
      await b.query("select pg_advisory_xact_lock(hashtext('lock-example'))");
    } catch (e) {
      if (e.code !== "55P03") throw e;
      blocked = true;
    }
    if (!blocked || !other.rows[0].ok) throw Error("Lock isolation failed");
    const wait = performance.now() - start;
    await b.query("ROLLBACK");
    await a.query("ROLLBACK");
    await a.query("BEGIN");
    await a.query("insert into folio values ('synthetic-plan-9377','{}')");
    await a.query(
      "insert into decision(folio,version,actor,key,command,snapshot,\"at\") select 'synthetic-plan-9377',n,'curator',n::text,'{}','{}',now()::text from generate_series(1,50000)n",
    );
    await a.query("ANALYZE decision");
    const plan = await a.query(
      "EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) SELECT actor,version,\"at\" FROM decision WHERE folio='synthetic-plan-9377' AND version<=45123 ORDER BY version DESC LIMIT 10",
    );
    console.log(
      JSON.stringify(
        { wait, blocked, unrelated: true, plan: plan.rows },
        null,
        2,
      ),
    );
  } finally {
    await a.query("ROLLBACK");
    await a.end();
    await b.end();
  }
})();
