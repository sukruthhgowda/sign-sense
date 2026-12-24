import { useEffect, useRef, useState } from "react";
import { Activity, Hand, RotateCcw, Check, AudioLines } from "lucide-react";
import { Button } from "@/components/ui/button";

export const palettes = [
  { name: "Mint", right: "#69f3b3", left: "#ffd474", points: "#ffffff" },
  { name: "Lagoon", right: "#45e7ff", left: "#bca2ff", points: "#e7ffff" },
  { name: "Sunset", right: "#ff9683", left: "#ffdf65", points: "#fff2d6" },
  { name: "Neon", right: "#bcfa48", left: "#f98ae2", points: "#ffffff" },
];
type Palette = (typeof palettes)[number];
type Hit = { label: string; motion: boolean; conf: number };
type Row = Hit & { count: number };
export type Stats = { total: number; motion: number; sum: number; rows: Row[]; recent: Hit[] };
const empty: Stats = { total: 0, motion: 0, sum: 0, rows: [], recent: [] };
export function addHit(stats: Stats, hit: Hit): Stats {
  const rows = [...stats.rows];
  const i = rows.findIndex((r) => r.label === hit.label && r.motion === hit.motion);
  const old = rows[i];
  if (old) rows[i] = { ...old, count: old.count + 1, conf: old.conf + hit.conf };
  else rows.push({ ...hit, count: 1 });
  return {
    total: stats.total + 1,
    motion: stats.motion + Number(hit.motion),
    sum: stats.sum + hit.conf,
    rows,
    recent: [hit, ...stats.recent].slice(0, 6),
  };
}
export function useStudio() {
  const [theme, setTheme] = useState({ dark: false, palette: palettes[0]! });
  const [stats, setStats] = useState(empty);
  const palette = useRef(theme.palette);
  palette.current = theme.palette;
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("signsense.appearance") || "null");
      if (
        saved &&
        ["right", "left", "points"].every((k) => /^#[a-f0-9]{6}$/i.test(saved.palette?.[k]))
      )
        setTheme({ dark: saved.dark === true, palette: saved.palette });
    } catch {
      /* Use default colors. */
    }
  }, []);
  function update(patch: Partial<typeof theme>) {
    const next = { ...theme, ...patch };
    setTheme(next);
    try {
      localStorage.setItem("signsense.appearance", JSON.stringify(next));
    } catch {
      /* Session only. */
    }
  }
  return { theme, update, palette, stats, setStats, reset: () => setStats(empty) };
}
export function Appearance({ studio }: { studio: ReturnType<typeof useStudio> }) {
  const { theme, update } = studio;
  const { palette } = theme;
  return (
    <section className="studio-panel mb-7">
      <h2 className="font-medium">Hand tracking colors</h2>
      <div className="my-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {palettes.map((p) => (
          <button
            key={p.name}
            className="palette-button"
            aria-pressed={palette.name === p.name}
            onClick={() => update({ palette: p })}
          >
            <svg viewBox="0 0 100 44" aria-hidden="true">
              {[p.right, p.left].map((color, i) => (
                <g key={i} transform={i ? "translate(100 0) scale(-1 1)" : ""}>
                  <path d="M10 31 L22 15 L40 25" fill="none" stroke={color} strokeWidth="3" />
                  {[
                    [10, 31],
                    [22, 15],
                    [40, 25],
                  ].map(([x, y]) => (
                    <circle key={x} cx={x} cy={y} r="3.3" fill={p.points} />
                  ))}
                </g>
              ))}
            </svg>
            {p.name}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-4">
        {(["right", "left", "points"] as const).map((k, i) => (
          <label key={k} className="flex items-center gap-2 text-sm">
            <input
              type="color"
              className="size-8 cursor-pointer rounded border bg-card"
              value={palette[k]}
              onChange={(e) =>
                update({ palette: { ...palette, name: "Custom", [k]: e.target.value } })
              }
            />
            {["Right hand", "Left hand", "Landmarks"][i]}
          </label>
        ))}
      </div>
    </section>
  );
}
const pct = (n: number) => Math.round(n * 100) + "%";
export function Dashboard({ stats, reset }: { stats: Stats; reset: () => void }) {
  const top = [...stats.rows].sort((a, b) => b.count - a.count).slice(0, 6);
  return (
    <div className="space-y-5 py-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          Confirmed signs this session, including practice
        </p>
        <Button variant="outline" size="sm" disabled={!stats.total} onClick={reset}>
          <RotateCcw />
          Reset stats
        </Button>
      </div>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {(
          [
            ["Total matches", stats.total, Check],
            ["Static", stats.total - stats.motion, Hand],
            ["Motion", stats.motion, Activity],
            ["Avg. match score", stats.total ? pct(stats.sum / stats.total) : "—", AudioLines],
          ] as const
        ).map(([name, value, Icon]) => (
          <div className="studio-panel" key={name}>
            <Icon className="mb-4 size-5 text-success" />
            <div className="text-3xl font-semibold tabular-nums">{value}</div>
            <p className="mt-1 text-sm text-muted-foreground">{name}</p>
          </div>
        ))}
      </div>
      <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
        <section className="studio-panel">
          <h2 className="mb-5 font-medium">Most used signs</h2>
          {top.length === 0 && (
            <p className="text-sm text-muted-foreground">
              Try a sign in Live translate to start your chart.
            </p>
          )}
          {top.map((r) => (
            <div key={r.label + r.motion} className="mb-4">
              <div className="mb-2 flex items-center gap-2 text-sm">
                {r.motion ? <Activity size={15} /> : <Hand size={15} />}
                <span className="break-all">{r.label}</span>
                <strong className="ml-auto">{r.count}</strong>
              </div>
              <div className="h-2 rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-success"
                  style={{ width: pct(r.count / top[0]!.count) }}
                />
              </div>
            </div>
          ))}
        </section>
        <section className="studio-panel">
          <h2 className="mb-4 font-medium">Recent matches</h2>
          {stats.recent.map((r, i) => (
            <div key={i} className="flex items-center gap-3 border-b py-3 text-sm">
              <span className="rounded-md bg-secondary p-2">
                {r.motion ? <Activity size={16} /> : <Hand size={16} />}
              </span>
              <span className="break-all">{r.label}</span>
              <span className="ml-auto font-mono text-success">{pct(r.conf)}</span>
            </div>
          ))}
          <p className="mt-4 text-xs leading-5 text-muted-foreground">
            Static scores show classifier confidence. Motion scores show similarity to a recording.
            Neither measures overall accuracy.
          </p>
        </section>
      </div>
    </div>
  );
}
export function Waveform() {
  return (
    <span role="status" className="speech-wave">
      <span className="sr-only">Speaking</span>
      {Array.from({ length: 9 }, (_, i) => (
        <i key={i} style={{ animationDelay: -i * 0.17 + "s", height: ((i % 3) + 1) * 5 + "px" }} />
      ))}
    </span>
  );
}
export function Confirmation({ stats }: { stats: Stats }) {
  const [visible, show] = useState(false);
  useEffect(() => {
    if (!stats.total) return;
    show(true);
    const id = setTimeout(() => show(false), 1100);
    return () => clearTimeout(id);
  }, [stats.total]);
  return visible && stats.total > 0 ? (
    <div role="status" key={stats.total} className="recognition-flash">
      <Check size={17} />
      <span className="truncate">{stats.recent[0]?.label}</span>
    </div>
  ) : null;
}
export function useStage(running: boolean) {
  const stage = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(false);
  function toggle() {
    if (wide) {
      setWide(false);
      return;
    }
    setWide(true);
    stage.current?.requestFullscreen?.().catch(() => {
      /* CSS fills the viewport instead. */
    });
  }
  useEffect(() => {
    if (!wide) return;
    const el = stage.current;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const change = () => {
      if (!document.fullscreenElement) setWide(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setWide(false);
    };
    document.addEventListener("fullscreenchange", change);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("fullscreenchange", change);
      document.removeEventListener("keydown", escape);
      document.body.style.overflow = prev;
      if (el && document.fullscreenElement === el) document.exitFullscreen().catch(() => {});
    };
  }, [wide]);
  useEffect(() => {
    if (!running) setWide(false);
  }, [running]);
  return { stage, wide, toggle };
}
