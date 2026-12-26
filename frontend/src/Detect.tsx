import { useEffect, useRef, useState } from "react";
import {
  UploadCloud,
  ScanLine,
  Download,
  Save,
  Play,
  Pause,
  StepBack,
  StepForward,
} from "lucide-react";
import {
  Button,
  Coord,
  coordinates,
  Modal,
  Threshold,
  api,
  db,
  check,
  pct,
  tracks,
  message,
  type RecordRow,
} from "./core";
import { History, type Ops } from "./Operations";
type Result = RecordRow & {
  annotated: string;
  following_frames: string[];
  original_frames?: string[];
  fps?: number | null;
};

function Playback({
  result,
  index,
  setIndex,
  playing,
  setPlaying,
}: {
  result: Result;
  index: number;
  setIndex: React.Dispatch<React.SetStateAction<number>>;
  playing: boolean;
  setPlaying: (play: boolean) => void;
}) {
  const [rate, setRate] = useState(1);
  const count = result.frames;
  const fps = result.fps || 5;
  useEffect(() => {
    if (!playing || count < 2) return;
    const id = window.setInterval(
      () => setIndex((i) => (i + 1) % count),
      1000 / (fps * rate),
    );
    return () => window.clearInterval(id);
  }, [count, fps, playing, rate, setIndex]);
  function seek(frame: number) {
    setPlaying(false);
    setIndex(frame);
  }
  const n = result.boxes.filter((b) => b.frame === index).length;
  return (
    <div className="playback">
      <div className="between">
        <span>
          Frame {index + 1} / {count}
        </span>
        <b>
          {n} {n === 1 ? "detection" : "detections"} in frame
        </b>
      </div>
      <input
        type="range"
        aria-label="Video timeline"
        min={0}
        max={count - 1}
        value={index}
        disabled={count < 2}
        onChange={(e) => seek(Number(e.target.value))}
      />
      <div className="between">
        <div className="actions">
          <button
            disabled={index === 0}
            aria-label="Previous frame"
            onClick={() => seek(index - 1)}
          >
            <StepBack size={18} />
          </button>
          <Button disabled={count < 2} onClick={() => setPlaying(!playing)}>
            {playing ? (
              <>
                <Pause />
                Pause
              </>
            ) : (
              <>
                <Play />
                Play
              </>
            )}
          </Button>
          <button
            disabled={index === count - 1}
            aria-label="Next frame"
            onClick={() => seek(index + 1)}
          >
            <StepForward size={18} />
          </button>
        </div>
        <select
          aria-label="Playback speed"
          value={rate}
          onChange={(e) => setRate(Number(e.target.value))}
        >
          {[0.25, 0.5, 1, 2].map((speed) => (
            <option value={speed} key={speed}>
              {speed}×
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
function Scores({
  record,
  onFrame,
  activeFrame,
}: {
  record: RecordRow;
  onFrame?: (index: number) => void;
  activeFrame?: number;
}) {
  const [selected, setFrame] = useState(0);
  const frame = activeFrame ?? selected;
  const current = record.boxes.filter((b) => b.frame === frame);
  return (
    <div className="scores">
      <div className="stats">
        <div>
          <small>
            {record.kind === "video" ? "Frame detections" : "Person candidates"}
          </small>
          <strong>{record.count}</strong>
        </div>
        <div>
          <small>Inference</small>
          <strong>{record.elapsed_ms.toFixed(1)} ms</strong>
        </div>
        <div>
          <small>Threshold</small>
          <strong>{pct(record.threshold)}</strong>
        </div>
      </div>
      {record.kind === "video" && (
        <>
          <p>
            {record.frames} frames analyzed. Frame detections include repeat
            appearances.
            <br />
            <b>Estimated tracks · {tracks(record.boxes) ?? "Unavailable"}</b> ·
            IDs are local to this clip. A track can split or merge, so the
            number of unique people is unknown.
          </p>
          <label>
            Inspect frame
            <select
              value={frame}
              onChange={(e) => {
                setFrame(+e.target.value);
                onFrame?.(+e.target.value);
              }}
            >
              {Array.from({ length: record.frames }, (_, i) => (
                <option key={i} value={i}>
                  Frame {i + 1} ·{" "}
                  {record.boxes.filter((b) => b.frame === i).length} boxes
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      {!current.length ? (
        <p>No boxes above threshold. This does not rule out people.</p>
      ) : (
        <div className="boxList">
          {current.map((b, i) => (
            <div className="row" key={i}>
              <span>
                {b.track_id ? "Track " + b.track_id : "Person " + (i + 1)}
              </span>
              <small className="grow">
                {b.xyxy.map(Math.round).join(", ")} px
              </small>
              <b>{pct(b.confidence)}</b>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
export function Review({
  record,
  ops,
  close,
}: {
  record: RecordRow;
  ops: Ops;
  close: () => void;
}) {
  const [err, setErr] = useState("");
  return (
    <Modal title="Review saved scan" close={close}>
      <p>{record.filename}</p>
      <Scores record={record} />
      <p>
        Compare these boxes against the source media before verifying. Only
        metadata is stored.
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          try {
            const row = { review: f.get("review"), ...coordinates(f) };
            if (
              await ops.run(
                async () =>
                  check(
                    await db.from("detections").update(row).eq("id", record.id),
                  ),
                "Review updated",
              )
            )
              close();
            else setErr("Could not update this record.");
          } catch (err) {
            setErr(message(err));
          }
        }}
      >
        <label>
          Scan review
          <select name="review" defaultValue={record.review}>
            <option>Pending</option>
            <option>Verified</option>
            <option>Rejected</option>
          </select>
        </label>
        <Coord item={record} />
        {err && <p role="alert">{err}</p>}
        <Button>Update review</Button>
      </form>
    </Modal>
  );
}
export default function Detect({
  ops,
  mission,
}: {
  ops: Ops;
  mission?: string;
}) {
  const [file, setFile] = useState<File>(),
    [url, setUrl] = useState(""),
    [result, setResult] = useState<Result>(),
    [busy, setBusy] = useState(false),
    [saved, setSaved] = useState(false),
    [err, setErr] = useState(""),
    [threshold, setThreshold] = useState(
      ops.data.profiles[0]?.threshold ?? 0.25,
    );
  const input = useRef<HTMLInputElement>(null);
  const [index, setIndex] = useState(0),
    [playing, setPlaying] = useState(false),
    [unsupported, setUnsupported] = useState(false);
  const annotation = index
    ? result?.following_frames?.[index - 1]
    : result?.annotated;
  useEffect(() => {
    if (!file) return;
    const link = URL.createObjectURL(file);
    setUrl(link);
    return () => URL.revokeObjectURL(link);
  }, [file]);
  function choose(f?: File) {
    if (!f || busy) return;
    setErr("");
    setResult(undefined);
    setPlaying(false);
    setFile(undefined);
    const video = f.type === "video/mp4";
    if (!video && !["image/png", "image/jpeg", "image/webp"].includes(f.type))
      return setErr("Select a JPEG, PNG, WebP or MP4.");
    if (f.size > (video ? 20 : 8) * 1024 ** 2)
      return setErr("File exceeds upload limit.");
    setUnsupported(false);
    setFile(f);
  }
  async function detect() {
    if (!file) return;
    setBusy(true);
    setPlaying(false);
    setIndex(0);
    setSaved(false);
    setErr("");
    setResult(undefined);
    const form = new FormData();
    form.append("file", file);
    try {
      const response: Result = await api(
        "/detect/" +
          (file.type === "video/mp4" ? "video" : "image") +
          "?threshold=" +
          threshold,
        "POST",
        form,
      );
      setResult(response);
      setPlaying(
        response.kind === "video" &&
          response.frames > 1 &&
          !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      );
    } catch (e) {
      setErr(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <section className="panel stack">
        <h2>Thermal analysis</h2>
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp,video/mp4"
          hidden
          ref={input}
          onChange={(e) => {
            choose(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <button
          className="drop"
          disabled={busy}
          onClick={() => input.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            choose(e.dataTransfer.files[0]);
          }}
        >
          <UploadCloud />
          {file
            ? file.name + " · Replace file"
            : "Drop thermal footage or browse files"}
          <small>
            JPEG, PNG or WebP ≤ 8 MiB / 8 MP · MP4 ≤ 20 MiB / 120 frames / 1080p
          </small>
        </button>
        {file && url && (
          <div className={result ? "pair" : "preview"}>
            <figure>
              <figcaption>Original</figcaption>
              {file.type.startsWith("video") ? (
                result?.original_frames?.[index] ? (
                  <img
                    src={result.original_frames[index]}
                    alt="Original video frame"
                  />
                ) : unsupported ? (
                  <p className="empty">
                    {busy
                      ? "Decoding frames…"
                      : "Select Run detection to enable playback for this video format."}
                  </p>
                ) : (
                  <video
                    key={url}
                    src={url}
                    controls
                    playsInline
                    onError={() => setUnsupported(true)}
                  />
                )
              ) : (
                <img src={url} alt="Source thermal image" />
              )}
            </figure>
            {result && (
              <figure>
                <figcaption>
                  Annotated{" "}
                  {result.kind === "video" ? "· frame " + (index + 1) : ""}
                </figcaption>
                <img src={annotation} alt="Annotated thermal scan" />
              </figure>
            )}
          </div>
        )}
        {result?.kind === "video" && (
          <Playback
            result={result}
            index={index}
            setIndex={setIndex}
            playing={playing}
            setPlaying={setPlaying}
          />
        )}
        <div className="pair items-end">
          <Threshold value={threshold} set={setThreshold} />
          <Button disabled={busy || !file} onClick={detect}>
            <ScanLine />
            {busy ? "Analyzing…" : "Run detection"}
          </Button>
        </div>
        {err && <p role="alert">{err}</p>}
        {result && (
          <>
            <Scores
              record={result}
              activeFrame={index}
              onFrame={(i) => {
                setPlaying(false);
                setIndex(i);
              }}
            />
            <div className="actions">
              <Button variant="outline" asChild>
                <a
                  download={"thermal-review-" + (index + 1) + ".jpg"}
                  href={annotation}
                >
                  <Download /> Download annotated image
                </a>
              </Button>
            </div>
            {ops.data.missions.length ? (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  try {
                    const {
                      filename,
                      kind,
                      boxes,
                      frames,
                      elapsed_ms,
                      threshold,
                    } = result;
                    const row = {
                      filename,
                      kind,
                      boxes,
                      frames,
                      elapsed_ms,
                      threshold,
                      mission_id: f.get("mission"),
                      review: f.get("review"),
                      ...coordinates(f),
                    };
                    setBusy(true);
                    setErr("");
                    setSaved(
                      await ops.run(
                        async () =>
                          check(await db.from("detections").insert(row)),
                        "Detection saved",
                      ),
                    );
                  } catch (e) {
                    setErr(message(e));
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <div className="pair">
                  <label>
                    Mission
                    <select
                      name="mission"
                      required
                      defaultValue={mission ?? ""}
                    >
                      <option value="" disabled>
                        Select mission
                      </option>
                      {ops.data.missions.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Human review
                    <select name="review">
                      <option>Pending</option>
                      <option>Verified</option>
                      <option>Rejected</option>
                    </select>
                  </label>
                </div>
                <Coord />
                <p>
                  Coordinates are optional. Save scan metadata only. Keep the
                  original footage for human review.
                </p>
                <Button disabled={saved || busy}>
                  <Save />
                  {saved ? "Saved" : "Save to mission"}
                </Button>
              </form>
            ) : (
              <p>
                Create a mission to save results.{" "}
                <button onClick={() => ops.edit()}>New mission →</button>
              </p>
            )}
          </>
        )}
      </section>
      <History ops={ops} rows={ops.data.detections} />
    </>
  );
}
