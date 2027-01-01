import React, {
  useState,
  useEffect,
  useMemo,
  createContext,
  useContext,
} from "react";
import { createRoot } from "react-dom/client";
import { HashRouter, Routes, Route, NavLink } from "react-router-dom";
import { Provider, useSelector, useDispatch } from "react-redux";
import { configureStore, createSlice } from "@reduxjs/toolkit";
import "bootstrap/dist/css/bootstrap.min.css";
import "./style.css";
const api = async (path, body) => {
  const r = await fetch("/" + path, {
    method: body ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + sessionStorage.token,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (r.status === 401 && path !== "login") {
    window.dispatchEvent(new Event("expired"));
    throw Error("Session expired");
  }
  if (r.status >= 500)
    throw new TypeError("Service unavailable. Retry this key.");
  const data = await r.text().then((x) => (x ? JSON.parse(x) : null));
  if (!r.ok) throw Error(data.message || r.statusText);
  return data;
};
const selection = createSlice({
  name: "selection",
  initialState: [],
  reducers: {
    toggle: (list, { payload: s }) =>
      list.includes(s) ? list.filter((i) => i !== s) : [...list, s],
    set: (_, a) => a.payload,
  },
});
const store = configureStore({ reducer: selection.reducer });
const Folio = createContext(null);
const pct = (n) => (100 * n).toFixed(1) + "%";
function useFolio(id, at) {
  const [folio, set] = useState(null),
    [error, fail] = useState("");
  const refresh = () =>
    api("api/folio/" + id + (at !== null ? "?at=" + at : ""))
      .then((s) => {
        set(s);
        fail("");
      })
      .catch((e) => fail("Disconnected or unavailable · " + e.message));
  useEffect(() => {
    set(null);
    refresh();
    if (at !== null) return;
    const t = setInterval(refresh, 5000);
    return () => clearInterval(t);
  }, [id, at]);
  return { folio, error, refresh, set };
}
function Login({ enter }) {
  const [name, user] = useState("curator"),
    [password, pass] = useState(""),
    [error, msg] = useState("");
  async function login(e) {
    e.preventDefault();
    try {
      const info = await api("login", { name, password });
      sessionStorage.token = info.token;
      sessionStorage.role = info.role;
      enter(info.role);
    } catch (x) {
      msg(x.message);
    }
  }
  return (
    <main className="container auth">
      <small>ROYAL ARCHIVE / THE TWO DEPOSITIONS</small>
      <h1>Palimpsest</h1>
      <p>One word survives. Which account did it belong to?</p>
      <form onSubmit={login}>
        <label>
          Console
          <select value={name} onChange={(e) => user(e.target.value)}>
            {["curator", "examiner", "historian"].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <label>
          Password
          <input
            required
            type="password"
            value={password}
            onChange={(e) => pass(e.target.value)}
          />
        </label>
        <button>Sign in</button>
        <p role="alert">{error}</p>
      </form>
    </main>
  );
}
const fact = (r) =>
  r.kind === "upper"
    ? r.a + " in Dawn"
    : r.kind === "turned"
      ? r.a + " turned"
      : r.a + (r.kind === "same" ? " with " : " precedes ") + r.b;
function Finding({ f }) {
  return (
    <section className="metrics">
      <div>
        <small>Archive finding</small>
        <strong>{f.verdict}</strong>
      </div>
      <div>
        <small>Reconstructions</small>
        <strong>{f.total}</strong>
      </div>
      <div>
        <small>Denied / affirmed</small>
        <strong>
          {f.negative} / {f.positive}
        </strong>
      </div>
      <div>
        <small>Weight for denial</small>
        <strong>{f.confidence == null ? "—" : pct(f.confidence)}</strong>
      </div>
      <div>
        <small>Texts / opposing pairs</small>
        <strong>
          {f.transcriptions} / {f.pairs}
        </strong>
      </div>
    </section>
  );
}
function Witness({ code }) {
  const { s, path, run } = useContext(Folio);
  const [item, show] = useState(null);
  useEffect(() => {
    if (!code) {
      show(null);
      return;
    }
    run(async () =>
      show(await api(path + "/check?at=" + s.version, { key: code })),
    );
  }, [code, s.version]);
  if (!item) return null;
  return (
    <div className="paper">
      {item.lines.map((text, i) => (
        <div key={i}>
          <small>
            {i ? "Dusk" : "Dawn"} · {item.names[i].join("  ")}
          </small>
          <h3>{text}</h3>
        </div>
      ))}
      {Object.entries(item.boxes).map(([box, cards]) => (
        <p key={box}>
          {box} · {cards.map(fact).join(", ")}
        </p>
      ))}
      <details>
        <summary>Seam record / {item.score.toFixed(4)}</summary>
        <p>Disagrees with {item.rejected.join(", ") || "no boxes"}</p>
        <table>
          <thead>
            <tr>
              <th>Seam</th>
              <th>Ink</th>
              <th>Fibres</th>
              <th>Gap</th>
              <th>Fit</th>
            </tr>
          </thead>
          <tbody>
            {item.seams.map((e) => (
              <tr key={e.from}>
                <td>
                  {e.from} → {e.to}
                </td>
                <td>{e.ink}</td>
                <td>{e.fibres}</td>
                <td>{e.gap}</td>
                <td>{pct(e.p)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
function Table() {
  const { c, s, run, path } = useContext(Folio);
  const f = s.finding,
    pinned = useSelector((v) => v),
    dispatch = useDispatch();
  const [draft, edit] = useState(""),
    [notice, report] = useState("");
  const choices = useMemo(
    () =>
      Array.from(
        new Set(
          [...f.candidates.map((t) => t.key), f.contrast].filter(Boolean),
        ),
      ),
    [f],
  );
  return (
    <>
      <Finding f={f} />
      <Workshop initial={draft || choices[0]} key={draft || choices[0]} />
      <div className="row g-4">
        <section className="col-lg-7">
          <h2>Reading table</h2>
          {choices.length > 0 && (
            <>
              <label>
                Candidate
                <select value={draft} onChange={(e) => edit(e.target.value)}>
                  <option value="">Choose a reconstruction</option>
                  {choices.map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
              <Witness code={draft || choices[0]} />
              <button
                onClick={() =>
                  dispatch(selection.actions.set([draft || choices[0]]))
                }
              >
                Pin reading
              </button>
              {f.contrast && (
                <button onClick={() => edit(f.contrast)}>
                  Opposing reading
                </button>
              )}
              {pinned[0] && (
                <>
                  <h3>Pinned comparison</h3>
                  <Witness code={pinned[0]} />
                </>
              )}
            </>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              run(async () => {
                const data = await api(path + "/check?at=" + s.version, {
                  key: e.target.order.value,
                });
                report(data?.key ? "Admitted" : "Not admitted");
                if (data?.key) edit(data.key);
              });
            }}
          >
            <label>
              Manual order
              <input name="order" placeholder="A+.Q+…/B+.W+…" required />
            </label>
            <button>Check order</button> {notice}
          </form>
        </section>
        <aside className="col-lg-5">
          <h2>Fragment tray</h2>
          <div className="tray">
            {c.fragments.map((t) => (
              <div key={t.id}>
                <small>
                  {t.id} / {t.marks} {t.turn ? "↻" : ""}
                </small>
                <span>{t.words}</span>
              </div>
            ))}
          </div>
          <h3>Archive cards</h3>
          {c.cards.map((r, i) => (
            <p key={i}>
              <b>{r.box}</b> · {fact(r)} / {r.yes ? "yes" : "no"}
            </p>
          ))}
        </aside>
      </div>
    </>
  );
}
function Lab() {
  const { s, c, path, role, send, run } = useContext(Folio);
  const [guide, save] = useState(null);
  useEffect(() => {
    if (s.phase === "Study")
      run(async () => save(await api(path + "/plan?at=" + s.version)));
    else save(null);
  }, [s.version]);
  return (
    <>
      <Finding f={s.finding} />
      <div className="row g-4">
        <section className="col-lg-7">
          <h2>Conservation desk</h2>
          {role === "curator" && s.phase === "Sealed" && (
            <button onClick={() => send({ action: "open" })}>
              Open collection
            </button>
          )}
          {role === "curator" && s.phase === "Study" && (
            <button onClick={() => send({ action: "submit" })}>
              Submit for review
            </button>
          )}
          {role === "historian" && s.phase === "Review" && (
            <button onClick={() => send({ action: "publish" })}>
              Publish finding
            </button>
          )}
          {s.pending && (
            <div className="paper">
              <h3>Pending · {s.pending}</h3>
              {role === "examiner" &&
                ["yes", "no", "blank"]
                  .filter(
                    (x) =>
                      x !== "blank" ||
                      !s.readings.some((r) => r.answer === "blank"),
                  )
                  .map((answer) => (
                    <button
                      key={answer}
                      onClick={() =>
                        send({ action: "record", test: s.pending, answer })
                      }
                    >
                      Record {answer}
                    </button>
                  ))}
            </div>
          )}
          <table>
            <thead>
              <tr>
                <th>Test</th>
                <th>Question</th>
                <th>Sites</th>
                <th>Cost</th>
                <th>Result</th>
              </tr>
            </thead>
            <tbody>
              {c.tests.map((t) => (
                <tr key={t.id}>
                  <td>{t.id}</td>
                  <td>{fact(t)}</td>
                  <td>{t.patches.join(", ")}</td>
                  <td>{t.cost}</td>
                  <td>
                    {s.readings.find((r) => r.test === t.id)?.answer || "—"}
                    {s.phase === "Study" &&
                      role === "curator" &&
                      s.available.includes(t.id) && (
                        <button
                          onClick={() =>
                            send({ action: "authorise", test: t.id })
                          }
                        >
                          Use {t.id}
                        </button>
                      )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {role === "examiner" &&
            s.phase === "Study" &&
            s.readings.some((r) => r.answer !== "blank") && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const d = new FormData(e.target);
                  send({
                    action: "revise",
                    ...Object.fromEntries(d.entries()),
                  });
                }}
              >
                <h3>Transcript revision</h3>
                <select aria-label="Reading" name="test">
                  {s.readings
                    .filter((r) => r.answer !== "blank")
                    .map((r) => (
                      <option key={r.test}>{r.test}</option>
                    ))}
                </select>
                <select aria-label="Answer" name="answer">
                  <option>yes</option>
                  <option>no</option>
                </select>
                <input
                  aria-label="Reason"
                  name="reason"
                  required
                  placeholder="Reason"
                />
                <button>Revise</button>
              </form>
            )}
        </section>
        <aside className="col-lg-5">
          <h2>Inspection study</h2>
          <p>Free patches · {s.freePatches.join(", ") || "none"}</p>
          {guide && (
            <p>
              {guide.states} states · Preferred{" "}
              <b>{guide.choices[0]?.id || "Suspended"}</b>
            </p>
          )}
          {guide?.choices.map((t) => (
            <details key={t.id}>
              <summary>
                {t.id} · worst {t.worst} pairs · mean {t.mean.toFixed(3)} · cost{" "}
                {t.cost.toFixed(3)}
              </summary>
              {t.branches.map((b) => (
                <p key={b.answer}>
                  {b.answer} / {b.size} readings / {b.pairs} terminal pairs ·{" "}
                  {pct(b.p)} · {b.budget} credits → {b.next}
                  {b.children.map((x) => (
                    <span key={x.answer} className="d-block ms-3">
                      {x.answer} · {pct(x.p)} → {x.next} · {x.budget} left
                    </span>
                  ))}
                </p>
              ))}
            </details>
          ))}
        </aside>
      </div>
    </>
  );
}
function Archive() {
  const { s, id, path, run } = useContext(Folio);
  const [past, set] = useState(null),
    [events, list] = useState([]),
    [preview, show] = useState(null);
  useEffect(() => {
    run(async () => list(await api(path + "/events")));
  }, [s.version]);
  const v = past || s;
  return (
    <>
      <h2>Ledger · version {v.version}</h2>
      <button
        onClick={() => {
          location.href = "?folio=" + id + "#/ledger";
        }}
      >
        Return to live
      </button>
      <a
        download={id + ".json"}
        href={
          "data:application/json;charset=utf-8," +
          encodeURIComponent(JSON.stringify(events, null, 2))
        }
      >
        Export journal
      </a>
      <button onClick={() => window.print()}>Print finding</button>
      <Finding f={v.finding} />
      <p>{v.label}</p>
      <a href={"?folio=" + id + "&at=" + v.version + "#/"}>
        Open frozen reading desk
      </a>
      <div className="row g-4">
        <section className="col-md-6">
          <h3>Commands</h3>
          {events.map((e) => (
            <div key={e.seq}>
              <button
                onClick={() =>
                  run(async () => {
                    set(await api(path + "?at=" + e.version));
                    show(null);
                  })
                }
              >
                v{e.version}
              </button>{" "}
              {e.actor} / {e.command.action} {e.command.test} {e.command.answer}{" "}
              {e.command.reason}
            </div>
          ))}
        </section>
        <section className="col-md-6">
          <h3>Reading history</h3>
          {v.readings.map((r) => (
            <p key={r.test}>
              {r.test} · {r.answer} · rev {r.revision}
              <button
                onClick={() =>
                  run(async () =>
                    show(
                      await api(
                        path + "/analysis?at=" + v.version + "&omit=" + r.test,
                      ),
                    ),
                  )
                }
              >
                Preview without {r.test}
              </button>
            </p>
          ))}
          {preview && (
            <>
              <h3>Temporary comparison</h3>
              <Finding f={preview} />
            </>
          )}
        </section>
      </div>
    </>
  );
}
function Desk({ role, logout }) {
  const params = new URLSearchParams(location.search),
    at = params.get("at");
  const [id, open] = useState(params.get("folio") || "citadel"),
    [c, save] = useState(null),
    [msg, note] = useState("");
  const { folio: s, set, error, refresh } = useFolio(id, at);
  const path = "api/folio/" + id;
  const run = async (fn) => {
    try {
      note("");
      await fn();
    } catch (e) {
      note(e.message);
    }
  };
  useEffect(() => {
    run(async () => save(await api("api/collection")));
  }, []);
  const [pending, retry] = useState(null);
  const send = async (
    body,
    cmd = { ...body, version: s.version, key: crypto.randomUUID() },
  ) => {
    note("Sending decision…");
    try {
      const result = await api(path, cmd);
      set(result);
      retry(null);
      note("Accepted · v" + result.version);
    } catch (e) {
      retry(e instanceof TypeError ? cmd : null);
      note("Unconfirmed or rejected · " + e.message);
      refresh();
    }
  };
  return (
    <main className="container py-4">
      <header>
        <b>PALIMPSEST / {role}</b>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            location.search =
              "?folio=" + encodeURIComponent(e.target.folio.value);
            store.dispatch(selection.actions.set([]));
          }}
        >
          <input
            name="folio"
            aria-label="Folio"
            defaultValue={id}
            pattern={"[a-z0-9\\-]{1,40}"}
            required
          />
          <button>Load</button>
        </form>
        <button onClick={logout}>Sign out</button>
      </header>
      <nav>
        <NavLink to="/">Reconstructions</NavLink>
        <NavLink to="/lab">Inspections</NavLink>
        <NavLink to="/ledger">Ledger</NavLink>
      </nav>
      {(msg || error) && (
        <p role="alert">
          {msg || error}
          {pending && (
            <button onClick={() => send({}, pending)}>Retry same key</button>
          )}
          <button onClick={refresh}>Refresh</button>
        </p>
      )}
      {s && c ? (
        <Folio.Provider
          value={{
            s,
            c: s.archive?.collection || c,
            path,
            id,
            run,
            send,
            role: at === null ? role : "reader",
          }}
        >
          <p>
            {at !== null && (
              <a href={"?folio=" + id + location.hash}>
                Frozen · Return to live |{" "}
              </a>
            )}
            {s.archive?.collection.name || c.name} / {id} / {s.phase} / v
            {s.version} · {s.budget} credits left · {s.modelRevision} /{" "}
            {s.collectionRevision}
          </p>
          <Routes key={id}>
            <Route path="/" element={<Table />} />
            <Route path="/lab" element={<Lab />} />
            <Route path="/ledger" element={<Archive />} />
          </Routes>
        </Folio.Provider>
      ) : (
        <p>Reading the archive…</p>
      )}
    </main>
  );
}
function App() {
  const [role, enter] = useState(sessionStorage.role);
  useEffect(() => {
    const expire = () => {
      sessionStorage.clear();
      store.dispatch(selection.actions.set([]));
      enter("");
      window.alert("Session expired. Sign in again.");
    };
    window.addEventListener("expired", expire);
    return () => window.removeEventListener("expired", expire);
  }, []);
  return role ? (
    <Desk
      role={role}
      logout={() => {
        sessionStorage.clear();
        store.dispatch(selection.actions.set([]));
        history.replaceState(null, "", location.pathname);
        enter("");
      }}
    />
  ) : (
    <Login enter={enter} />
  );
}
createRoot(document.getElementById("root")).render(
  <Provider store={store}>
    <HashRouter>
      <App />
    </HashRouter>
  </Provider>,
);
function Workshop({ initial }) {
  const { s, c, path, run } = useContext(Folio),
    f = s.finding;
  const [tiles, set] = useState(
      (initial || c.fragments.map((t) => t.id + "+").join(".")).split(/[./]/),
    ),
    [pick, select] = useState(null),
    [notice, note] = useState(""),
    [preview, show] = useState(null);
  const strip = (x) => c.fragments.find((t) => t.id === x.slice(0, -1));
  const active = pick === null ? null : strip(tiles[pick]);
  const key =
    tiles.slice(0, c.length).join(".") + "/" + tiles.slice(c.length).join(".");
  function swap(i) {
    if (pick === null || i === pick) {
      select(i === pick ? null : i);
      return;
    }
    const a = [...tiles];
    [a[pick], a[i]] = [a[i], a[pick]];
    set(a);
    select(null);
    note("");
  }
  const opp = f.witnesses[1]?.names.flat(),
    first = f.witnesses[0]?.names.flat();
  return (
    <section className="studio">
      <div className="d-flex justify-content-between flex-wrap">
        <h2>Fragment workshop</h2>
        <span>Choose two strips to exchange them.</span>
      </div>
      {[0, 1].map((r) => (
        <div key={r} className="strips">
          <b>{r ? "Dusk" : "Dawn"}</b>
          {tiles.slice(r * c.length, (r + 1) * c.length).map((x, j) => {
            const t = strip(x),
              i = r * c.length + j;
            return (
              <button key={x} aria-pressed={i === pick} onClick={() => swap(i)}>
                <small>
                  {x} ·{" "}
                  {x.endsWith("-") ? [...t.marks].reverse().join("") : t.marks}
                </small>
                {t.words}
              </button>
            );
          })}
        </div>
      ))}
      {active && (
        <p>
          {active.id} · columns {active.slots.join(", ")} ·{" "}
          {c.cards
            .concat(c.tests)
            .filter((t) => [t.a, t.b].includes(active.id))
            .map((t) => t.box || t.id)
            .join(", ")}{" "}
          {active.turn && (
            <button
              onClick={() => {
                set(
                  tiles.map((x, i) =>
                    i === pick ? active.id + (x.endsWith("+") ? "-" : "+") : x,
                  ),
                );
                note("");
              }}
            >
              Reverse
            </button>
          )}
        </p>
      )}
      <button
        onClick={() =>
          run(async () => {
            const bad = tiles.findIndex(
              (x, i) =>
                !strip(x).slots.includes(i % c.length) ||
                (!(i % c.length) && strip(x).id !== (i ? "B" : "A")),
            );
            note(
              bad >= 0
                ? "Check anchor or permitted column for " + tiles[bad]
                : (await api(path + "/check?at=" + s.version, { key }))?.key
                  ? "Admitted"
                  : "Rejected. Check edge marks, disputed boxes and recorded answers.",
            );
          })
        }
      >
        Check draft
      </button>
      <button
        onClick={() => {
          if (initial) set(initial.split(/[./]/));
          select(null);
          note("");
        }}
      >
        Reset
      </button>{" "}
      <span role="status">{notice}</span>
      <p>{s.label}</p>
      {opp && (
        <details>
          <summary>Compare strongest witnesses</summary>
          {first.map((x, i) =>
            x === opp[i] ? null : (
              <span key={i}>
                {i < c.length ? "Dawn" : "Dusk"} {i % c.length} · {x} → {opp[i]}
                　
              </span>
            ),
          )}
          {f.witnesses.map((w) => (
            <p key={w.key}>
              {w.denied ? "Denial" : "Affirmation"} · {w.lines.join(" / ")} ·{" "}
              {w.score.toFixed(4)}
            </p>
          ))}
        </details>
      )}
      {f.proof && (
        <p>
          Minimum evidence ·{" "}
          {f.proof.minimum?.tests.join(", ") || "opening rules"} · subsets
          tested by size {f.proof.minimum?.checked.join(" / ")}{" "}
          {f.verdict === "Conflict" &&
            " · Restore by withdrawing " +
              (f.proof.withdraw?.tests.join(", ") || "none possible")}
        </p>
      )}
      <details>
        <summary>Research · temporary box allowance</summary>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const n = e.target.limit.value;
            run(async () =>
              show(
                await api(
                  path + "/analysis?at=" + s.version + "&allowance=" + n,
                ),
              ),
            );
          }}
        >
          <input
            type="number"
            name="limit"
            min="0"
            max="12"
            aria-label="Allowance"
            defaultValue={c.allowance}
          />
          <button>Compare</button>
        </form>
        {preview && <Finding f={preview} />}
      </details>
    </section>
  );
}
