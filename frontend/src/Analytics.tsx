import {
  Bar,
  BarChart,
  CartesianGrid,
  LineChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  Legend,
} from "recharts";
import { Download } from "lucide-react";
import {
  Button,
  check,
  db,
  fmt,
  modes,
  statuses,
  tracks,
  type Database,
  type Model,
} from "./core";
import type { Ops } from "./Operations";
type Datum = Record<string, string | number>;
function Plot({
  title,
  rows,
  keys,
  bars = false,
}: {
  title: string;
  rows: Datum[];
  keys: string[];
  bars?: boolean;
}) {
  const Chart = bars ? BarChart : LineChart;
  return (
    <section className="panel chart">
      <h2>{title}</h2>
      {rows.length ? (
        <ResponsiveContainer width="100%" height={240}>
          <Chart
            data={rows}
            margin={{ top: 18, right: 15, left: -15, bottom: 6 }}
          >
            <CartesianGrid vertical={false} stroke="var(--line)" />
            <XAxis dataKey="name" stroke="var(--muted)" fontSize={11} />
            <YAxis stroke="var(--muted)" fontSize={11} />
            <Tooltip
              contentStyle={{
                background: "var(--surface)",
                borderColor: "var(--line)",
                borderRadius: 6,
              }}
              cursor={{ fill: "#7c9ba114" }}
            />
            <Legend />
            {keys.map((key, i) =>
              bars ? (
                <Bar
                  key={key}
                  dataKey={key}
                  fill={i ? "#34bed8" : "#ff7738"}
                  maxBarSize={40}
                  radius={[4, 4, 0, 0]}
                />
              ) : (
                <Line
                  key={key}
                  dataKey={key}
                  stroke={i ? "#34bed8" : "#ff7738"}
                  strokeWidth={2}
                />
              ),
            )}
          </Chart>
        </ResponsiveContainer>
      ) : (
        <p className="empty">Save a scan to begin plotting data.</p>
      )}
    </section>
  );
}
export function Summary({ data }: { data: Database }) {
  const d = data.detections;
  return (
    <div className="stats">
      {[
        ["Total missions", data.missions.length],
        [
          "Active missions",
          data.missions.filter((m) => m.status === "Active").length,
        ],
        ["Person boxes", d.reduce((a, v) => a + v.count, 0)],
        ["Pending scans", d.filter((v) => v.review === "Pending").length],
      ].map(([k, v]) => (
        <div key={k}>
          <small>{k}</small>
          <strong>{v}</strong>
        </div>
      ))}
    </div>
  );
}
export function Trends({ data }: { data: Database }) {
  const dates = new Map<string, number>();
  for (const d of data.detections.slice().reverse()) {
    const date = d.created_at.slice(0, 10);
    dates.set(date, (dates.get(date) || 0) + d.count);
  }
  return (
    <Plot
      title="Detection trend · UTC"
      rows={Array.from(dates, ([name, Boxes]) => ({ name, Boxes }))}
      keys={["Boxes"]}
    />
  );
}
async function exportReport(data: Database, format: string, model?: Model) {
  const head = [
    "Mission",
    "Mode",
    "Status",
    "Scan",
    "UTC",
    "Frames",
    "Boxes",
    "Est. tracks",
    "Review",
    "Time ms",
  ];
  const rows = data.missions.flatMap((m) => {
    const records = data.detections.filter((d) => d.mission_id === m.id);
    return (records.length ? records : [null]).map((d) => [
      m.name,
      m.mode,
      m.status,
      d?.filename ?? "-",
      d?.created_at ?? m.created_at,
      String(d?.frames ?? 0),
      String(d?.count ?? 0),
      d?.kind === "video" ? String(tracks(d.boxes) ?? "-") : "-",
      d?.review ?? "-",
      String(d?.elapsed_ms ?? 0),
    ]);
  });
  if (format === "PDF") {
    const [{ jsPDF }, { autoTable }] = await Promise.all([
      import("jspdf"),
      import("jspdf-autotable"),
    ]);
    const pdf = new jsPDF({ orientation: "landscape" });
    pdf.setFontSize(19);
    pdf.text("AeroRescue AI   /   Mission report", 14, 18);
    pdf.setFontSize(10);
    pdf.text(
      new Date().toISOString() +
        "   |   " +
        data.missions.length +
        " missions   |   " +
        data.detections.length +
        " scans",
      14,
      27,
    );
    pdf.text(
      "Academic prototype. Human review required. Boxes may include repeated people across video frames.",
      14,
      34,
    );
    if (model)
      pdf.text(
        "Held-out test   " +
          Object.entries(model.test)
            .slice(0, 4)
            .map(([k, v]) => k.slice(8, -3) + " " + (v * 100).toFixed(2) + "%")
            .join("   |   "),
        14,
        41,
      );
    autoTable(pdf, {
      head: [head],
      body: rows,
      startY: 48,
      headStyles: { fillColor: [21, 43, 62] },
      styles: { fontSize: 8, overflow: "linebreak" },
    });
    pdf.save("aerorescue-report.pdf");
  } else {
    const csv = [head, ...rows]
      .map((row) =>
        row
          .map(
            (v) =>
              '"' +
              (/^[\s]*[=+@-]/.test(v) ? "'" : "") +
              v.replaceAll('"', '""') +
              '"',
          )
          .join(","),
      )
      .join("\r\n");
    const a = document.createElement("a");
    a.download = "aerorescue-report.csv";
    a.href = URL.createObjectURL(
      new Blob(["\uFEFF" + csv], { type: "text/csv" }),
    );
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  }
  check(await db.from("reports").insert({ format, records: rows.length }));
}
export function Analytics({ ops, model }: { ops: Ops; model?: Model }) {
  const { data } = ops;
  const bins = Array.from({ length: 5 }, (_, i) => ({
    name: i * 20 + "–" + (i + 1) * 20 + "%",
    Boxes: 0,
  }));
  for (const r of data.detections)
    for (const b of r.boxes) {
      if (b?.confidence >= 0 && b.confidence <= 1)
        bins[Math.min(4, Math.floor(b.confidence * 5))].Boxes++;
    }
  return (
    <>
      <div className="between">
        <p>Frame detections include repeat appearances.</p>
        <div className="actions">
          {["CSV", "PDF"].map((f) => (
            <Button
              key={f}
              onClick={() =>
                ops.run(() => exportReport(data, f, model), "Report exported")
              }
            >
              <Download />
              {f}
            </Button>
          ))}
        </div>
      </div>
      <Summary data={data} />
      <div className="pair">
        <Trends data={data} />
        <Plot
          title="Mission status"
          bars
          rows={statuses.map((name) => ({
            name,
            Missions: data.missions.filter((m) => m.status === name).length,
          }))}
          keys={["Missions"]}
        />
        <Plot
          title="Disaster context"
          bars
          rows={modes.map((m) => ({
            name: m.name,
            Missions: data.missions.filter((v) => v.mode === m.name).length,
          }))}
          keys={["Missions"]}
        />
        <Plot
          title="Confidence distribution"
          bars
          rows={bins}
          keys={["Boxes"]}
        />
      </div>
      <Plot
        title="Processing time · last 20 scans"
        rows={data.detections
          .slice(0, 20)
          .reverse()
          .map((r, i) => ({
            name: i + 1,
            "ms / frame": +(r.elapsed_ms / r.frames).toFixed(2),
          }))}
        keys={["ms / frame"]}
      />
      <h2>YOLOv8n · held-out test</h2>
      {model ? (
        <>
          <div className="stats">
            {Object.entries(model.test)
              .slice(0, 4)
              .map(([k, v]) => (
                <div key={k}>
                  <small>{k.slice(8, -3)}</small>
                  <strong>{(v * 100).toFixed(2)}%</strong>
                </div>
              ))}
          </div>
          <div className="pair">
            <Plot
              title="Box loss by epoch"
              rows={model.training.map((r) => ({
                name: r.epoch,
                Training: r["train/box_loss"],
                Validation: r["val/box_loss"],
              }))}
              keys={["Training", "Validation"]}
            />
            <Plot
              title="Validation by epoch"
              rows={model.training.map((r) => ({
                name: r.epoch,
                mAP50: r["metrics/mAP50(B)"],
                Recall: r["metrics/recall(B)"],
              }))}
              keys={["mAP50", "Recall"]}
            />
          </div>
        </>
      ) : (
        <p>Waiting for model metrics.</p>
      )}
      <section className="panel">
        <h2>Export history</h2>
        {data.reports.length ? (
          data.reports.slice(0, 10).map((r, i) => (
            <p key={i}>
              {fmt(r.created_at)} · {r.format} · {r.records} rows
            </p>
          ))
        ) : (
          <p>No exports yet.</p>
        )}
      </section>
    </>
  );
}
