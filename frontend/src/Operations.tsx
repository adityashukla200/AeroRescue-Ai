import { useState } from "react";
import {
  Circle,
  CircleMarker,
  MapContainer,
  Popup,
  TileLayer,
} from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { Pencil, Plus, Check, MapPin, Users, ArrowUpRight } from "lucide-react";
import {
  api,
  db,
  check,
  Button,
  Modal,
  modes,
  statuses,
  label,
  Coord,
  coordinates,
  fmt,
  message,
  type Database,
  type Mission,
  type Team,
  type RecordRow,
} from "./core";
export type Ops = {
  data: Database;
  select: (m: Mission) => void;
  run: (fn: () => Promise<void>, msg: string) => Promise<boolean>;
  edit: (m?: Mission) => void;
  team: (t?: Team) => void;
  review: (d: RecordRow) => void;
};
export function Filters({
  mode,
  setMode,
  status,
  setStatus,
}: {
  mode: string;
  setMode: (s: string) => void;
  status: string;
  setStatus: (s: string) => void;
}) {
  return (
    <>
      <select
        aria-label="Disaster filter"
        value={mode}
        onChange={(e) => setMode(e.target.value)}
      >
        <option value="">All modes</option>
        {modes.map((m) => (
          <option key={m.name}>{m.name}</option>
        ))}
      </select>
      <select
        aria-label="Status filter"
        value={status}
        onChange={(e) => setStatus(e.target.value)}
      >
        <option value="">All statuses</option>
        {statuses.map((s) => (
          <option key={s}>{s}</option>
        ))}
      </select>
    </>
  );
}
function useFilter(rows: Mission[]) {
  const [mode, setMode] = useState(""),
    [status, setStatus] = useState(""),
    [q, setQ] = useState("");
  const filtered = rows.filter(
    (m) =>
      (!mode || mode === m.mode) &&
      (!status || status === m.status) &&
      (m.name + " " + m.area).toLowerCase().includes(q.toLowerCase()),
  );
  return {
    filtered,
    filters: (
      <div className="filters">
        <input
          placeholder="Search mission or area"
          aria-label="Search mission or area"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <Filters {...{ mode, setMode, status, setStatus }} />
      </div>
    ),
  };
}
export function MissionList({
  ops,
  compact = false,
}: {
  ops: Ops;
  compact?: boolean;
}) {
  const { filtered, filters } = useFilter(ops.data.missions);
  return (
    <section className="panel">
      <div className="between">
        <h2>{compact ? "Recent missions" : "Mission register"}</h2>
        {compact ? (
          <a href="#missions">View all →</a>
        ) : (
          <Button onClick={() => ops.edit()}>
            <Plus />
            New mission
          </Button>
        )}
      </div>
      {!compact && filters}
      {(compact ? filtered.slice(0, 5) : filtered).map((m) => {
        const mode = modes.find((v) => v.name === m.mode)!;
        return (
          <button key={m.id} className="row" onClick={() => ops.select(m)}>
            <mode.icon style={{ color: mode.color }} />
            <span className="grow">
              {m.name}
              <small>
                {m.area} · {m.mode}
              </small>
            </span>
            <span className={m.priority === "Critical" ? "orange" : "muted"}>
              {m.priority}
            </span>
            <span className="badge">{m.status}</span>
            <ArrowUpRight />
          </button>
        );
      })}
      {!filtered.length && (
        <p className="empty">
          {ops.data.missions.length
            ? "No matching missions."
            : "No missions yet. Create a mission to start your timeline."}
        </p>
      )}
    </section>
  );
}
export function SearchMap({
  ops,
  compact = false,
}: {
  ops: Ops;
  compact?: boolean;
}) {
  const { filtered, filters } = useFilter(ops.data.missions);
  const mapped = filtered.filter((m) => m.lat !== null);
  const detections = ops.data.detections.filter(
    (d) => d.lat !== null && filtered.some((m) => m.id === d.mission_id),
  );
  const bounds = [...mapped, ...detections].map(
    (m) => [m.lat!, m.lng!] as [number, number],
  );
  return (
    <section className="panel">
      <div className="between">
        <h2>Search areas</h2>
        {compact ? (
          <a href="#map">Open map →</a>
        ) : (
          <Button onClick={() => ops.edit()}>
            <MapPin />
            Add mission
          </Button>
        )}
      </div>
      {!compact && filters}
      <div className="legend">
        <span>● Mission area</span>
        <span>● Scan location</span>Manual coordinates only
      </div>
      <MapContainer
        key={JSON.stringify(bounds)}
        className={compact ? "shortmap" : "bigmap"}
        {...(bounds.length
          ? {
              bounds,
              boundsOptions: {
                maxZoom: 14,
                padding: [34, 34] as [number, number],
              },
            }
          : { center: [20, 0] as [number, number], zoom: 2 })}
        scrollWheelZoom={!compact}
      >
        <TileLayer
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        />
        {mapped.map((m) => (
          <Circle
            key={m.id}
            center={[m.lat!, m.lng!]}
            radius={m.radius}
            pathOptions={{ color: "#ff702e" }}
          >
            <Popup>
              <b>{m.name}</b>
              <br />
              {m.area} · {m.radius} m<br />
              {m.lat}, {m.lng} (manual)
              <br />
              <button onClick={() => ops.select(m)}>Details & teams →</button>
            </Popup>
          </Circle>
        ))}
        {mapped.map((m) => (
          <CircleMarker
            key={"pin" + m.id}
            center={[m.lat!, m.lng!]}
            radius={6}
            pathOptions={{ color: "#ff702e", fillOpacity: 1 }}
            eventHandlers={{ click: () => ops.select(m) }}
          />
        ))}
        {detections.map((d) => (
          <CircleMarker
            key={d.id}
            center={[d.lat!, d.lng!]}
            radius={8}
            pathOptions={{
              color: "#007797",
              fillColor: "#38dcff",
              fillOpacity: 0.9,
            }}
          >
            <Popup>
              {d.filename} · {d.count} boxes
              <br />
              {d.lat}, {d.lng} (manual)
              <br />
              <button onClick={() => ops.review(d)}>Review scan →</button>
            </Popup>
          </CircleMarker>
        ))}
      </MapContainer>
      {!bounds.length && (
        <p>
          No coordinates in this view. Add a location when editing a mission or
          reviewing a scan.
        </p>
      )}
      {!compact &&
        filtered.map((m) => (
          <button className="row" key={m.id} onClick={() => ops.select(m)}>
            <MapPin />
            <span className="grow">
              {m.name}
              <small>
                {m.area} ·{" "}
                {m.lat === null
                  ? "Unmapped"
                  : m.lat + ", " + m.lng + " · " + m.radius + " m"}
              </small>
            </span>
            Details & teams
          </button>
        ))}
    </section>
  );
}
export function MissionForm({
  item,
  ops,
  close,
}: {
  item?: Mission;
  ops: Ops;
  close: () => void;
}) {
  const [mode, setMode] = useState(item?.mode || "Flood"),
    [err, setErr] = useState(""),
    [busy, setBusy] = useState(false);
  const meta = modes.find((m) => m.name === mode)!;
  return (
    <Modal title={item ? "Edit mission" : "New mission"} close={close}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          const form = new FormData(e.currentTarget);
          try {
            const body = {
              ...Object.fromEntries(form),
              ...coordinates(form),
              radius: Number(form.get("radius")),
            };
            const saved = await api(
              item ? "/missions/" + item.id : "/missions",
              item ? "PATCH" : "POST",
              body,
            );
            await ops.run(async () => {}, "Mission saved");
            close();
            ops.select(saved);
          } catch (err) {
            setErr(message(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          Mission name
          <input
            name="name"
            required
            maxLength={120}
            defaultValue={item?.name}
          />
        </label>
        <label>
          Disaster mode
          <select
            value={mode}
            name="mode"
            onChange={(e) => setMode(e.target.value)}
          >
            {modes.map((m) => (
              <option value={m.name} key={m.name}>
                {label(m.name)}
              </option>
            ))}
          </select>
        </label>
        <p style={{ borderLeft: "3px solid " + meta.color, paddingLeft: 12 }}>
          {meta.task}
        </p>
        <label>
          Search area
          <input
            name="area"
            required
            maxLength={180}
            defaultValue={item?.area}
          />
        </label>
        <label>
          {meta.field}
          <input
            name="context"
            key={mode}
            maxLength={500}
            defaultValue={mode === item?.mode ? item?.context : ""}
          />
        </label>
        <Coord item={item} />
        <label>
          Search radius (meters)
          <input
            type="number"
            name="radius"
            min={10}
            max={50000}
            required
            defaultValue={item?.radius ?? 500}
          />
        </label>
        <div className="pair">
          <label>
            Priority
            <select name="priority" defaultValue={item?.priority ?? "High"}>
              {["Critical", "High", "Normal"].map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>
          <label>
            Status
            <select name="status" defaultValue={item?.status ?? "Active"}>
              {statuses.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>
        </div>
        <label>
          Operational notes
          <textarea name="notes" maxLength={2000} defaultValue={item?.notes} />
        </label>
        {err && <p role="alert">{err}</p>}
        <Button disabled={busy}>Save mission</Button>
      </form>
    </Modal>
  );
}
export function Detail({ m, ops }: { m: Mission; ops: Ops }) {
  const { data, run, edit } = ops;
  const assignments = data.mission_assignments.filter(
    (a) => a.mission_id === m.id,
  );
  const meta = modes.find((v) => v.name === m.mode)!;
  return (
    <>
      <a href="#missions">← Missions</a>
      <div className="panel">
        <div className="between">
          <h2>{m.name}</h2>
          <Button variant="outline" onClick={() => edit(m)}>
            <Pencil /> Edit mission
          </Button>
        </div>
        <p>
          <span className="badge">{m.status}</span> {m.priority} priority ·{" "}
          {label(m.mode)}
        </p>
        <p>
          {m.area} ·{" "}
          {m.lat !== null
            ? m.lat + ", " + m.lng + " (manual) · " + m.radius + " m"
            : "No coordinates"}
        </p>
        <h3>{meta.field}</h3>
        <p>{m.context || "Unrecorded"}</p>
        <p>{m.notes}</p>
        <div className="actions">
          <Button asChild>
            <a href={"#detect/" + m.id}>Analyze footage</a>
          </Button>
          {m.status !== "Completed" && (
            <Button
              variant="outline"
              onClick={() =>
                run(async () => {
                  await api("/missions/" + m.id, "PATCH", {
                    status: "Completed",
                  });
                }, "Mission completed")
              }
            >
              <Check /> Complete mission
            </Button>
          )}
        </div>
      </div>
      <div className="pair">
        <section className="panel">
          <div className="between">
            <h2>Rescue teams</h2>
            <button onClick={() => ops.team()}>+ Add team</button>
          </div>
          {!data.rescue_teams.length && (
            <p>Add your first team to assign it here.</p>
          )}
          {data.rescue_teams.map((t) => {
            const a = assignments.find((v) => v.team_id === t.id);
            return (
              <div className="row" key={t.id}>
                <Users />
                <span className="grow">
                  {t.name}
                  <small>
                    {t.status} · {t.size} members
                  </small>
                </span>
                <Button
                  variant="outline"
                  disabled={!a && t.status === "Off duty"}
                  onClick={() =>
                    run(
                      async () => {
                        const q = db.from("mission_assignments");
                        check(
                          await (a
                            ? q.delete().eq("id", a.id)
                            : q.insert({ mission_id: m.id, team_id: t.id })),
                        );
                      },
                      a ? "Team released" : "Team assigned",
                    )
                  }
                >
                  {a ? "Release" : "Assign"}
                </Button>
              </div>
            );
          })}
        </section>
        <section className="panel">
          <h2>Mission timeline</h2>
          {data.activity_logs
            .filter((v) => v.mission_id === m.id)
            .map((v) => (
              <div className="row" key={v.id}>
                <span>
                  {v.message}
                  <small>{fmt(v.created_at)}</small>
                </span>
              </div>
            ))}
        </section>
      </div>
      <History
        ops={ops}
        rows={data.detections.filter((d) => d.mission_id === m.id)}
      />
    </>
  );
}
export function History({ rows, ops }: { rows: RecordRow[]; ops: Ops }) {
  return (
    <section className="panel">
      <h2>Detection history</h2>
      {!rows.length && <p>No saved scans.</p>}
      {rows.map((d) => (
        <button key={d.id} className="row" onClick={() => ops.review(d)}>
          <span className="grow">
            {d.filename}
            <small>
              {ops.data.missions.find((m) => m.id === d.mission_id)?.name} ·{" "}
              {fmt(d.created_at)}
            </small>
          </span>
          {d.count} boxes<span className="badge">{d.review}</span>
          <ArrowUpRight />
        </button>
      ))}
    </section>
  );
}
export function Teams({ ops }: { ops: Ops }) {
  return (
    <section className="panel">
      <div className="between">
        <h2>Team roster</h2>
        <Button onClick={() => ops.team()}>
          <Plus /> Add team
        </Button>
      </div>
      {!ops.data.rescue_teams.length && (
        <p className="empty">Add a team, then assign it from a mission.</p>
      )}
      {ops.data.rescue_teams.map((t) => (
        <div key={t.id} className="row">
          <Users />
          <div className="grow">
            {t.name}
            <small>
              {t.size} members · {t.specialty}
            </small>
            {ops.data.mission_assignments
              .filter((a) => a.team_id === t.id)
              .map((a) => (
                <a
                  key={a.id}
                  className="block"
                  href={"#missions/" + a.mission_id}
                >
                  {ops.data.missions.find((m) => m.id === a.mission_id)?.name} →
                </a>
              ))}
          </div>
          <span className="badge">{t.status}</span>
          <Button variant="outline" onClick={() => ops.team(t)}>
            Edit
          </Button>
        </div>
      ))}
      <a href="#missions">Assign teams in missions →</a>
    </section>
  );
}
export function TeamForm({
  ops,
  item,
  close,
}: {
  ops: Ops;
  item?: Team;
  close: () => void;
}) {
  const [err, setErr] = useState("");
  return (
    <Modal title={item ? "Edit team" : "Add team"} close={close}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const row = Object.fromEntries(new FormData(e.currentTarget)),
            q = db.from("rescue_teams");
          const saved = await ops.run(
            async () =>
              check(
                await (item ? q.update(row).eq("id", item.id) : q.insert(row)),
              ),
            "Team saved",
          );
          if (saved) close();
          else setErr("Could not save team. Check your fields and connection.");
        }}
      >
        <label>
          Team name
          <input
            name="name"
            required
            maxLength={100}
            defaultValue={item?.name}
          />
        </label>
        <label>
          Specialty
          <input
            name="specialty"
            maxLength={100}
            defaultValue={item?.specialty}
          />
        </label>
        <label>
          Members
          <input
            type="number"
            required
            name="size"
            min="1"
            max="500"
            defaultValue={item?.size ?? 1}
          />
        </label>
        <label>
          Availability
          <select name="status" defaultValue={item?.status}>
            {["Available", "Deployed", "Standby", "Off duty"].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        {err && <p role="alert">{err}</p>}
        <Button>Save team</Button>
      </form>
    </Modal>
  );
}
