import { createClient } from "@supabase/supabase-js";
import {
  Waves,
  Building2,
  Flame,
  Mountain,
  Snowflake,
  ScanSearch,
  X,
} from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
export { Button } from "./components/ui/button";
export const db = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_KEY,
);
export const base = import.meta.env.VITE_API_URL;
export const modes = [
  {
    name: "Flood",
    icon: Waves,
    color: "#39c4ff",
    field: "Water level and access by boat",
    task: "Map inundated blocks and mark isolated rooftops for review.",
  },
  {
    name: "Earthquake",
    icon: Building2,
    color: "#ffb366",
    field: "Structure damage and staging area",
    task: "Organize search sectors around damaged structures.",
  },
  {
    name: "Forest Fire",
    icon: Flame,
    color: "#ff7043",
    field: "Smoke conditions and access corridor",
    task: "Record the search perimeter and flag heat sources for human review.",
  },
  {
    name: "Landslide",
    icon: Mountain,
    color: "#d2ad84",
    field: "Debris boundary and road access",
    task: "Document debris edges and team access points.",
  },
  {
    name: "Avalanche",
    icon: Snowflake,
    color: "#88dcff",
    field: "Slide path and snow conditions",
    task: "Log surface search areas. Thermal images cannot establish who is buried.",
  },
  {
    name: "Missing Person",
    icon: ScanSearch,
    color: "#65dda7",
    field: "Last sighting and time",
    task: "Start with a last known location and assign search sectors.",
  },
];
export const label = (name: string) =>
  name + (name === "Missing Person" ? " Search" : " Rescue");
export const statuses = ["Planned", "Active", "Paused", "Completed"];
export type Mission = {
  id: string;
  name: string;
  mode: string;
  area: string;
  notes: string;
  context: string;
  priority: string;
  status: string;
  lat: number | null;
  lng: number | null;
  radius: number;
  created_at: string;
};
export type Team = {
  id: string;
  name: string;
  specialty: string;
  status: string;
  size: number;
};
export type Box = {
  frame: number;
  xyxy: number[];
  confidence: number;
  track_id?: number;
};
export const tracks = (boxes: Box[]) =>
  boxes.every((b) => b.track_id !== undefined)
    ? new Set(boxes.map((b) => b.track_id)).size
    : null;
export type RecordRow = {
  id: string;
  filename: string;
  kind: string;
  threshold: number;
  frames: number;
  elapsed_ms: number;
  boxes: Box[];
  count: number;
  review: string;
  lat: number | null;
  lng: number | null;
  mission_id: string;
  created_at: string;
};
export type Profile = {
  display_name: string;
  threshold: number;
  theme: string;
};
export type EventRow = {
  id: string;
  mission_id: string;
  message: string;
  created_at: string;
  acknowledged: boolean;
};
export type Database = {
  missions: Mission[];
  detections: RecordRow[];
  rescue_teams: Team[];
  mission_assignments: { id: string; team_id: string; mission_id: string }[];
  activity_logs: EventRow[];
  alerts: EventRow[];
  reports: { created_at: string; format: string; records: number }[];
  profiles: Profile[];
};
export type Model = {
  test: Record<string, number>;
  training: Record<string, number>[];
};
export const fmt = (s: string) =>
  new Date(s).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
export const pct = (n: number) => Math.round(n * 100) + "%";
export function message(e: unknown) {
  return (e as Error)?.message || "Request failed. Please try again.";
}
export async function api(
  path: string,
  method = "GET",
  data?: FormData | object,
) {
  const session = (await db.auth.getSession()).data.session;
  const headers: Record<string, string> = {};
  if (session) headers.Authorization = "Bearer " + session.access_token;
  if (data && !(data instanceof FormData))
    headers["Content-Type"] = "application/json";
  const res = await fetch(base + path, {
    method,
    headers,
    body: data instanceof FormData ? data : JSON.stringify(data),
    signal: AbortSignal.timeout(100000),
  });
  const body = await res
    .json()
    .catch(() => ({ detail: "Service unavailable. Retry shortly." }));
  if (!res.ok)
    throw Error(
      typeof body.detail === "string"
        ? body.detail
        : body.detail?.[0]?.msg || "Request failed",
    );
  return body;
}
export async function loadData() {
  const tables = [
    "missions",
    "detections",
    "rescue_teams",
    "mission_assignments",
    "activity_logs",
    "alerts",
    "profiles",
    "reports",
  ] as const;
  const rows = await Promise.all(
    tables.map(async (table) => {
      const all: unknown[] = [];
      while (true) {
        const { data, error } = await db
          .from(table)
          .select("*")
          .order("created_at", { ascending: false })
          .range(all.length, all.length + 499);
        if (error) throw error;
        all.push(...data);
        if (data.length < 500) return [table, all] as const;
      }
    }),
  );
  return Object.fromEntries(rows) as unknown as Database;
}
export const check = ({ error }: { error: unknown }) => {
  if (error) throw error;
};
export function Logo() {
  return (
    <a className="brand" href="#home">
      <img src="/mark.svg" width="39" alt="" />
      AeroRescue <em>AI</em>
    </a>
  );
}
export function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog ref={ref} onCancel={close} aria-label={title}>
      <div className="between">
        <h2>{title}</h2>
        <button aria-label="Close" onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function Coord({
  item,
}: {
  item?: { lat: number | null; lng: number | null };
}) {
  return (
    <div className="pair">
      <label>
        Latitude · manual
        <input
          type="number"
          name="lat"
          placeholder="−90 to 90"
          min="-90"
          max="90"
          step="any"
          defaultValue={item?.lat ?? ""}
        />
      </label>
      <label>
        Longitude · manual
        <input
          type="number"
          name="lng"
          placeholder="−180 to 180"
          min="-180"
          max="180"
          step="any"
          defaultValue={item?.lng ?? ""}
        />
      </label>
    </div>
  );
}
export function coordinates(data: FormData) {
  const lat = data.get("lat"),
    lng = data.get("lng");
  if (!!lat !== !!lng)
    throw Error("Enter both coordinates or leave both blank.");
  return { lat: lat ? Number(lat) : null, lng: lng ? Number(lng) : null };
}
export function Threshold({
  value,
  set,
}: {
  value: number;
  set: (v: number) => void;
}) {
  return (
    <label>
      Confidence threshold · {pct(value)}
      <input
        type="range"
        min=".05"
        max=".95"
        step=".01"
        value={value}
        onChange={(e) => set(+e.target.value)}
      />
    </label>
  );
}
