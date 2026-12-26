import { useState, useEffect, useRef } from "react";
import type { Session } from "@supabase/supabase-js";
import {
  LayoutDashboard,
  FolderKanban,
  ScanLine,
  Map,
  Users,
  ChartNoAxesCombined,
  Settings,
  Menu,
  LogOut,
  X,
  RefreshCw,
  Plus,
  Activity,
} from "lucide-react";
import {
  api,
  db,
  loadData,
  message,
  Logo,
  Button,
  Threshold,
  check,
  type Team,
  type Database,
  type Model,
  type Mission,
  type RecordRow,
} from "./core";
import {
  MissionForm,
  TeamForm,
  Teams,
  SearchMap,
  MissionList,
  Detail,
  type Ops,
} from "./Operations";
import { Summary, Trends, Analytics } from "./Analytics";
import Detect, { Review } from "./Detect";
const links = [
  ["dashboard", "Command center", LayoutDashboard],
  ["missions", "Missions", FolderKanban],
  ["detect", "AI detection", ScanLine],
  ["map", "Rescue map", Map],
  ["teams", "Rescue teams", Users],
  ["analytics", "Analytics & reports", ChartNoAxesCombined],
  ["settings", "Settings", Settings],
] as const;
function Preferences({ ops, session }: { ops: Ops; session: Session }) {
  const p = ops.data.profiles[0];
  const [threshold, set] = useState(p?.threshold ?? 0.25);
  return (
    <div className="panel">
      <h2>Operator preferences</h2>
      <p>{session.user.email}</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          ops.run(
            async () =>
              check(
                await db.from("profiles").upsert({
                  user_id: session.user.id,
                  threshold,
                  display_name: f.get("name"),
                  theme: f.get("theme"),
                }),
              ),
            "Preferences updated",
          );
        }}
      >
        <label>
          Display name
          <input name="name" maxLength={100} defaultValue={p?.display_name} />
        </label>
        <Threshold value={threshold} set={set} />
        <label>
          Theme
          <select name="theme" defaultValue={p?.theme}>
            <option>Night</option>
            <option>Day</option>
          </select>
        </label>
        <Button>Save preferences</Button>
      </form>
      <hr />
      <h3>Account security</h3>
      <p>Request an email link to change your password.</p>
      <Button
        variant="outline"
        onClick={() =>
          ops.run(
            async () =>
              check(
                await db.auth.resetPasswordForEmail(session.user.email!, {
                  redirectTo: location.origin + "/",
                }),
              ),
            "Check your email for the reset link",
          )
        }
      >
        Send reset link
      </Button>
    </div>
  );
}
export default function Workspace({
  session,
  page,
  model,
}: {
  session: Session;
  page: string;
  model?: Model;
}) {
  const [route, id] = page.split("/");
  const current = links.find((l) => l[0] === route) ?? links[0];
  const [open, setOpen] = useState(false),
    [data, setData] = useState<Database>(),
    [modal, setModal] = useState<
      | { kind: "mission"; m?: Mission }
      | { kind: "team"; t?: Team }
      | { kind: "review"; d: RecordRow }
    >(),
    [toast, setToast] = useState(""),
    [error, setError] = useState(""),
    [health, setHealth] = useState("Checking API");
  const reads = useRef(0),
    actions = useRef(0);
  async function refresh() {
    const seq = ++reads.current;
    const rows = await loadData();
    if (seq === reads.current) setData(rows);
  }
  async function run(fn: () => Promise<void>, msg: string) {
    const seq = msg ? ++actions.current : 0;
    try {
      setError("");
      await fn();
      await refresh();
      if (msg && seq === actions.current) setToast(msg);
      return true;
    } catch (e) {
      setError(message(e));
      return false;
    }
  }
  useEffect(() => {
    setOpen(false);
    setModal(undefined);
    window.scrollTo(0, 0);
  }, [page]);
  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => setToast(""), 3500);
      return () => clearTimeout(timer);
    }
  }, [toast]);
  useEffect(() => {
    const monitor = () =>
      api("/health")
        .then((r) =>
          setHealth(r.model ? "API & model online" : "Model unavailable"),
        )
        .catch(() => setHealth("API unavailable"));
    const update = () => run(async () => {}, "");
    monitor();
    update();
    const timer = setInterval(monitor, 60000);
    window.addEventListener("focus", update);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", update);
    };
  }, []);
  const close = () => setModal(undefined);
  const ops: Ops = {
    data: data!,
    run,
    edit: (m) => setModal({ kind: "mission", m }),
    team: (t) => setModal({ kind: "team", t }),
    select: (m) => {
      if (route !== "detect") location.hash = "missions/" + m.id;
    },
    review: (d) => setModal({ kind: "review", d }),
  };
  const item = data?.missions.find((m) => m.id === id);
  const profile = data?.profiles[0];
  const alerts = data?.alerts.filter(
    (a) =>
      !a.acknowledged &&
      data.detections.some(
        (d) => d.mission_id === a.mission_id && d.review === "Pending",
      ),
  );
  return (
    <div className={"workspace " + (profile?.theme === "Day" ? "day" : "")}>
      <aside className={open ? "visible" : ""}>
        <div className="between">
          <Logo />
          <button
            className="mobile"
            aria-label="Close navigation"
            onClick={() => setOpen(false)}
          >
            <X />
          </button>
        </div>
        <small>OPERATIONS</small>
        <nav>
          {links.map(([key, title, I]) => (
            <a
              className={key === current[0] ? "active" : ""}
              onClick={() => setOpen(false)}
              key={key}
              href={"#" + key}
            >
              <I />
              {title}
            </a>
          ))}
        </nav>
        <div className="account">
          <div className={health.includes("online") ? "good" : "muted"}>
            <Activity size={16} /> {health}
          </div>
          <a href="#settings">{profile?.display_name || session.user.email}</a>
          <button
            onClick={async () => {
              const { error } = await db.auth.signOut({ scope: "local" });
              if (error) setError(error.message);
              else location.hash = "home";
            }}
          >
            <LogOut /> Sign out
          </button>
        </div>
      </aside>
      <main>
        <div className="toolbar between">
          <div className="actions">
            <button
              className="mobile"
              aria-label="Open navigation"
              onClick={() => setOpen(true)}
            >
              <Menu />
            </button>
            <h1>{current[1]}</h1>
          </div>
          <div className="actions">
            <button
              aria-label="Refresh data"
              onClick={() => run(async () => {}, "Data refreshed")}
            >
              <RefreshCw size={17} />
            </button>
            {current[0] === "dashboard" && data && (
              <Button onClick={() => ops.edit()}>
                <Plus /> New mission
              </Button>
            )}
          </div>
        </div>
        <div className="content stack">
          {error && (
            <p role="alert">
              {error} <button onClick={() => setError("")}>Dismiss</button>
            </p>
          )}
          {!data ? (
            <p>{error ? "Refresh to retry." : "Loading mission records…"}</p>
          ) : (
            <>
              {current[0] === "dashboard" && (
                <>
                  <Summary data={data} />
                  <div className="pair">
                    <SearchMap ops={ops} compact />
                    <Trends data={data} />
                  </div>
                  <MissionList ops={ops} compact />
                  <div className="pair">
                    <section className="panel">
                      <h2>Rescue status</h2>
                      <p>
                        {
                          data.missions.filter((m) => m.status === "Completed")
                            .length
                        }{" "}
                        completed missions ·{" "}
                        {
                          data.rescue_teams.filter(
                            (t) => t.status === "Available",
                          ).length
                        }{" "}
                        available teams
                      </p>
                      <p>
                        {
                          data.detections.filter((d) => d.review === "Verified")
                            .length
                        }{" "}
                        verified scans ·{" "}
                        {
                          data.detections.filter((d) => d.review === "Rejected")
                            .length
                        }{" "}
                        rejected
                      </p>
                      <a href="#teams">Manage teams →</a>
                    </section>
                    <section className="panel">
                      <h2>Review alerts</h2>
                      {alerts?.length ? (
                        alerts.map((a) => (
                          <div key={a.id} className="row">
                            <a
                              className="grow"
                              href={"#missions/" + a.mission_id}
                            >
                              {a.message}
                            </a>
                            <button
                              onClick={() =>
                                run(
                                  async () =>
                                    check(
                                      await db
                                        .from("alerts")
                                        .update({ acknowledged: true })
                                        .eq("id", a.id),
                                    ),
                                  "Alert acknowledged",
                                )
                              }
                            >
                              Dismiss
                            </button>
                          </div>
                        ))
                      ) : (
                        <p>No outstanding alerts.</p>
                      )}
                    </section>
                  </div>
                </>
              )}
              {route === "missions" &&
                (item ? (
                  <Detail ops={ops} m={item} />
                ) : (
                  <MissionList ops={ops} />
                ))}
              {route === "detect" && <Detect ops={ops} mission={id} />}
              {route === "teams" && <Teams ops={ops} />}
              {route === "map" && <SearchMap ops={ops} />}
              {route === "analytics" && <Analytics ops={ops} model={model} />}
              {route === "settings" && (
                <Preferences ops={ops} session={session} />
              )}
              {modal?.kind === "mission" && (
                <MissionForm item={modal.m} ops={ops} close={close} />
              )}
              {modal?.kind === "team" && (
                <TeamForm item={modal.t} ops={ops} close={close} />
              )}
              {modal?.kind === "review" && (
                <Review record={modal.d} ops={ops} close={close} />
              )}
            </>
          )}
          <small>
            Academic prototype · Human verification required · Video counts are
            frame detections, not unique people.
          </small>
        </div>
      </main>
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
