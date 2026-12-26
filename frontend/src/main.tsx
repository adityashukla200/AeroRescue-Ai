import { createRoot } from "react-dom/client";
import { lazy, Suspense, useState, useEffect } from "react";
import type { Session } from "@supabase/supabase-js";
import {
  ArrowUpRight,
  ArrowRight,
  ChevronDown,
  Menu,
  X,
  ScanLine,
  MapPinned,
  UploadCloud,
  ShieldCheck,
  Crosshair,
  Radio,
  Cpu,
  Layers3,
  Focus,
} from "lucide-react";
import { motion } from "framer-motion";
import {
  db,
  Button,
  Logo,
  Modal,
  api,
  check,
  modes,
  label,
  message,
  type Model,
} from "./core";
import "@fontsource-variable/inter";
import "@fontsource-variable/space-grotesk";
import "./style.css";
const Workspace = lazy(() => import("./Workspace"));
const home = () => {
  location.hash = "home";
};
function Auth({ screen }: { screen: string }) {
  const [pending, setPending] = useState(false),
    [notice, setNotice] = useState(""),
    [error, setError] = useState("");
  const signup = screen === "register",
    forgot = screen === "recover",
    reset = screen === "reset";
  return (
    <Modal
      title={
        signup
          ? "Create account"
          : forgot
            ? "Recover password"
            : reset
              ? "Choose a new password"
              : "Sign in"
      }
      close={home}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setPending(true);
          setError("");
          setNotice("");
          const data = new FormData(e.currentTarget);
          const email = String(data.get("email")).trim(),
            password = String(data.get("password"));
          try {
            if (signup) {
              const r = await db.auth.signUp({
                email,
                password,
                options: { emailRedirectTo: location.origin + "/" },
              });
              check(r);
              if (r.data.session) location.hash = "dashboard";
              else
                setNotice(
                  "Check your inbox to confirm your account before signing in.",
                );
            } else if (forgot) {
              check(
                await db.auth.resetPasswordForEmail(email, {
                  redirectTo: location.origin + "/",
                }),
              );
              setNotice(
                "If an account exists, check your email for a recovery link.",
              );
            } else if (reset) {
              check(await db.auth.updateUser({ password }));
              location.hash = "settings";
            } else {
              check(await db.auth.signInWithPassword({ email, password }));
              location.hash = "dashboard";
            }
          } catch (err) {
            setError(message(err));
          } finally {
            setPending(false);
          }
        }}
      >
        {!reset && (
          <label>
            Email address
            <input name="email" type="email" autoComplete="email" required />
          </label>
        )}
        {!forgot && (
          <label>
            {reset ? "New password" : "Password"}
            <input
              name="password"
              type="password"
              minLength={signup || reset ? 8 : 1}
              autoComplete={
                signup || reset ? "new-password" : "current-password"
              }
              required
            />
          </label>
        )}
        {notice && (
          <p role="status" className="good">
            {notice}
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        <Button disabled={pending}>
          {pending
            ? "Working…"
            : signup
              ? "Create account"
              : forgot
                ? "Send recovery email"
                : reset
                  ? "Update password"
                  : "Sign in"}{" "}
          <ArrowRight />
        </Button>
        {!reset && (
          <div className="between">
            <a href={signup || forgot ? "#login" : "#register"}>
              {signup || forgot ? "Back to sign in" : "Create account"}
            </a>
            {!forgot && <a href="#recover">Forgot password?</a>}
          </div>
        )}
      </form>
    </Modal>
  );
}
function Landing({
  session,
  model,
}: {
  session: Session | null;
  model?: Model;
}) {
  const [open, setOpen] = useState(false);
  const go = session ? "#dashboard" : "#login";
  return (
    <div className="landing" id="home">
      <header>
        <div className="wrap between">
          <Logo />
          <nav className={open ? "open" : ""} onClick={() => setOpen(false)}>
            <a href="#home">Overview</a>
            <a href="#workflow">How it works</a>
            <a href="#applications">Applications</a>
            <a href="#model">AI model</a>
          </nav>
          <div className="actions">
            {!session && (
              <a className="signin" href="#login">
                Sign in
              </a>
            )}
            <Button asChild>
              <a href={session ? go : "#register"}>
                {session ? "Dashboard" : "Get started"}
                <ArrowUpRight />
              </a>
            </Button>
            <button
              className="mobile"
              onClick={() => setOpen(!open)}
              aria-label="Toggle navigation"
            >
              {open ? <X /> : <Menu />}
            </button>
          </div>
        </div>
      </header>
      <main>
        <section className="hero">
          <div className="wrap relative">
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5 }}
              className="copy"
            >
              <div className="eyebrow">
                <span className="pulse" /> Thermal drone intelligence
              </div>
              <h1>
                Aerial search.
                <br />
                <em>Faster rescue.</em>
              </h1>
              <p>
                Find people in thermal drone footage, review AI detections and
                coordinate rescue teams from one command center.
              </p>
              <div className="actions">
                <Button asChild>
                  <a href={go}>
                    Launch dashboard <ArrowRight />
                  </a>
                </Button>
                <Button asChild variant="outline">
                  <a href="#workflow">
                    How it works <ChevronDown />
                  </a>
                </Button>
              </div>
            </motion.div>
            <div className="instrument">
              <Crosshair size={18} /> UAV <b>/</b> THERMAL IMAGING
            </div>
          </div>
        </section>
        <div className="spec">
          <div className="wrap">
            {[
              [Cpu, "YOLOv8n", "Detection model"],
              [Focus, "416 × 416", "Input resolution"],
              [Layers3, "HIT-UAV", "Thermal dataset"],
              [Radio, "6 modes", "Rescue operations"],
            ].map(([I, title, desc]) => {
              const Icon = I as typeof Cpu;
              return (
                <div key={String(title)}>
                  <Icon />
                  <div>
                    <strong>{String(title)}</strong>
                    <small>{String(desc)}</small>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        <section className="wrap section" id="workflow">
          <div className="eyebrow">01 &nbsp; / &nbsp; Workflow</div>
          <h2>From footage to field action</h2>
          <div className="steps">
            {[
              [
                UploadCloud,
                "Upload imagery",
                "Choose a thermal image or a short drone clip and set your confidence threshold.",
              ],
              [
                ScanLine,
                "Review detections",
                "Compare each candidate with the source footage. Verify or reject the scan before acting.",
              ],
              [
                MapPinned,
                "Coordinate teams",
                "Add a location manually, assign a rescue team and follow the mission timeline.",
              ],
            ].map(([I, title, desc], i) => {
              const Icon = I as typeof Cpu;
              return (
                <article key={i}>
                  <div className="between">
                    <Icon />
                    <span>0{i + 1}</span>
                  </div>
                  <h3>{String(title)}</h3>
                  <p>{String(desc)}</p>
                </article>
              );
            })}
          </div>
        </section>
        <section className="wrap section" id="applications">
          <div className="eyebrow">02 &nbsp; / &nbsp; Applications</div>
          <h2>Six search contexts</h2>
          <p>
            Each workflow uses the same person detector. Operators select the
            disaster type.
          </p>
          <div className="steps">
            {modes.map((m) => (
              <article key={m.name}>
                <m.icon style={{ color: m.color }} />
                <h3>{label(m.name)}</h3>
                <p>{m.task}</p>
              </article>
            ))}
          </div>
        </section>
        <section className="wrap section" id="model">
          <div className="eyebrow">03 &nbsp; / &nbsp; Model evaluation</div>
          <h2>Thermal human detection</h2>
          <p>
            YOLOv8n trained for 10 epochs on 200 images, with 25 validation and
            25 held-out test images.
          </p>
          {model ? (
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
          ) : (
            <p>Test metrics load when the API is online.</p>
          )}
          <p className="notice">
            <ShieldCheck />
            Academic prototype. All detections require human verification.
            Missed detections are possible. This system is not certified for
            emergency response.
          </p>
          <Button asChild>
            <a href={go}>
              Launch dashboard <ArrowRight />
            </a>
          </Button>
        </section>
      </main>
      <footer className="wrap between">
        <Logo />
        <a href="#home">Back to top ↑</a>
      </footer>
    </div>
  );
}
function App() {
  const [session, setSession] = useState<Session | null>(),
    [page, setPage] = useState(location.hash.slice(1)),
    [model, setModel] = useState<Model>();
  useEffect(() => {
    const { data } = db.auth.onAuthStateChange((event, s) => {
      setSession(s);
      if (event === "PASSWORD_RECOVERY") location.hash = "reset";
      else if (
        event === "SIGNED_IN" &&
        (!location.hash || location.hash.includes("access_token="))
      )
        location.hash = "dashboard";
    });
    const change = () => setPage(location.hash.slice(1));
    addEventListener("hashchange", change);
    const get = () =>
      api("/model-info")
        .then(setModel)
        .catch(() => {});
    get();
    const timer = setInterval(get, 120000);
    return () => {
      data.subscription.unsubscribe();
      removeEventListener("hashchange", change);
      clearInterval(timer);
    };
  }, []);
  const publicPage = ["", "home", "workflow", "applications", "model"].includes(
    page,
  );
  useEffect(() => {
    if (publicPage) document.getElementById(page || "home")?.scrollIntoView();
    else window.scrollTo(0, 0);
  }, [page, publicPage, session === undefined]);
  if (session === undefined)
    return <div className="loading">Opening AeroRescue…</div>;
  if (page === "reset" || (!session && !publicPage))
    return (
      <>
        <Landing session={session} model={model} />
        <Auth key={page} screen={page} />
      </>
    );
  if (publicPage || !session)
    return <Landing session={session} model={model} />;
  return (
    <Suspense fallback={<div className="loading">Loading workspace…</div>}>
      <Workspace
        key={session.user.id}
        session={session}
        page={page}
        model={model}
      />
    </Suspense>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
