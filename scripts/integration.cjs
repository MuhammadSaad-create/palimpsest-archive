const assert = require("node:assert/strict"),
  { login } = require("./rehearsal.cjs");
const base = process.env.BASE_URL || "http://127.0.0.1:3000",
  west = process.env.WEST_URL || base;
(async () => {
  const c = await login("curator"),
    e = await login("examiner");
  const path = "/api/folio/check-" + Date.now();
  async function call(status, body, token = c, suffix = "", url = base) {
    const r = await fetch(url + path + suffix, {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: body && JSON.stringify(body),
    });
    const v = await r.json();
    if (status) assert.equal(r.status, status, JSON.stringify(v).slice(0, 150));
    return [r.status, v, r.headers.get("x-node")];
  }
  const open = { action: "open", version: 0, key: "start" };
  await call(401, null, "invalid");
  await call(403, open, e);
  await call(400, { ...open, answer: "no" });
  await call(400, { ...open, extra: 1 });
  const race = await Promise.all([
    call(0, open),
    call(0, { ...open, key: "other" }, c, "", west),
  ]);
  assert.deepEqual(race.map((x) => x[0]).sort(), [201, 409]);
  const key = race[0][0] === 201 ? "start" : "other";
  await call(201, { version: 1, key: "a", action: "authorise", test: "T4" });
  const record = {
    version: 2,
    key: "r",
    action: "record",
    test: "T4",
    answer: "yes",
  };
  await call(201, record, e);
  await call(409, { ...record, answer: "no" }, e);
  assert.equal((await call(201, { ...open, key }))[1].version, 1);
  for (const n of [0, 1, 3, 2, 3])
    assert.equal((await call(200, null, c, "?at=" + n, west))[1].version, n);
  await call(400, null, c, "?at=4");
  assert.equal((await call(200, null, c, "/events"))[1].length, 3);
  console.log(
    "PASS auth, payload, two-writer race, complete retry, frozen cache, event count",
    path,
  );
})();
