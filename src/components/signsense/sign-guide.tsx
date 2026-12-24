import { memo, useEffect, useMemo, useState } from "react";
import { Award, Shuffle, BookOpen, ChevronLeft, ChevronRight, Pause, Play, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { handMask, type Dataset } from "@/lib/sign-matching";
import type { MotionDataset } from "@/lib/motion";

export type GuideChoice = { label: string; motion: boolean };
type Props = {
  dataset: Dataset;
  motion: MotionDataset;
  choice: GuideChoice;
  practice?: { current: ((label: string, motion: boolean) => void) | null };
  running?: boolean;
  close: () => void;
  choose: (item: GuideChoice) => void;
};
const fingers = ["thumb", "index", "middle", "ring", "little"];
const colors = ["#b85c17", "#147457", "#176786", "#574897", "#a04262"];
type Point = { x: number; y: number; z: number };

// Use a real pose near the mean so a single noisy frame won't define the guide.
function representative(rows: number[][]) {
  const center = Array<number>(126).fill(0);
  for (const row of rows) for (let i = 0; i < 126; i++) center[i]! += row[i]! / rows.length;
  let best = rows[0]!,
    min = Infinity;
  for (const row of rows) {
    const error = row.reduce((sum, x, i) => sum + (x - center[i]!) ** 2, 0);
    if (error < min) {
      best = row;
      min = error;
    }
  }
  return best;
}

function project(frames: number[][]) {
  const both = frames.some((f) => handMask(f) & 1) && frames.some((f) => handMask(f) & 2);
  const poses = frames.map((f) =>
    [0, 1].flatMap((h) => {
      if (!(handMask(f) & (1 << h))) return [];
      // Mirror the camera and undo the 16:9 training normalization.
      const dx = (both ? (h === 0 ? -0.55 : 0.55) : 0) - (f[126 + h * 2] ?? 0) * 3;
      const dy = ((f[127 + h * 2] ?? 0) * 3 * 9) / 16;
      return [
        Array.from({ length: 21 }, (_, j) => {
          const i = h * 63 + j * 3;
          return { x: dx - f[i]!, y: dy + (f[i + 1]! * 9) / 16, z: f[i + 2]! };
        }),
      ];
    }),
  );
  const pts = poses.flat(2);
  if (!pts.length) return [];
  const xs = pts.map((p) => p.x),
    ys = pts.map((p) => p.y);
  const left = Math.min(...xs),
    top = Math.min(...ys),
    right = Math.max(...xs),
    bottom = Math.max(...ys);
  const scale = Math.min(244 / Math.max(0.1, right - left), 163 / Math.max(0.1, bottom - top));
  for (const p of pts) {
    p.x = 140 + (p.x - (left + right) / 2) * scale;
    p.y = 105 + (p.y - (top + bottom) / 2) * scale;
  }
  return poses;
}

function HandDrawing({ points: p }: { points: Point[] }) {
  const palm = [0, 1, 5, 9, 13, 17].map((i) => p[i]!.x + "," + p[i]!.y).join(" ");
  const segments = fingers
    .flatMap((_, i) =>
      Array.from({ length: i === 0 ? 4 : 3 }, (_, j) => {
        const tip = 4 * i + 4 - j;
        return { a: p[tip - 1]!, b: p[tip]!, color: colors[i], tip };
      }),
    )
    .sort((a, b) => b.b.z - a.b.z);
  return (
    <g strokeLinecap="round" strokeLinejoin="round">
      <polygon points={palm} fill="#cbe9dc" stroke="#316d5d" strokeWidth="13" />
      <polygon points={palm} fill="#cbe9dc" stroke="#cbe9dc" strokeWidth="9" />
      {segments.map(({ a, b, color, tip }) => (
        <g key={tip}>
          <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#fff" strokeWidth="13" />
          <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={color} strokeWidth="10" />
          <circle
            cx={b.x}
            cy={b.y}
            r={tip % 4 === 0 ? 4 : 2}
            fill="#fff"
            stroke={color}
            strokeWidth="1.5"
          />
        </g>
      ))}
      <circle cx={p[0]!.x} cy={p[0]!.y} r="6" fill="#154637" stroke="white" strokeWidth="2" />
    </g>
  );
}

function instructions(p: Point[]) {
  const straight: string[] = [],
    curled: string[] = [];
  for (let i = 1; i <= 4; i++) {
    const start = 4 * i + 1;
    const d = (a: number, b: number) => Math.hypot(p[a]!.x - p[b]!.x, p[a]!.y - p[b]!.y);
    const length = d(start, start + 1) + d(start + 1, start + 2) + d(start + 2, start + 3);
    const ratio = d(start, start + 3) / length;
    if (ratio > 0.9) straight.push(fingers[i]!);
    if (ratio < 0.65) curled.push(fingers[i]!);
  }
  if (curled.length === 4)
    return (
      "Curl all four fingers into your palm." +
      (p[4]!.y < p[2]!.y
        ? " Keep your thumb up alongside them."
        : " Match the orange thumb to the diagram.")
    );
  if (straight.length === 4)
    return "Extend all four fingers. Match the thumb and finger spacing shown.";
  if (straight.length && curled.length + straight.length === 4)
    return (
      "Extend your " +
      straight.join(" and ") +
      " finger" +
      (straight.length > 1 ? "s" : "") +
      " and curl the others. Follow the orange thumb."
    );
  return "Match the finger bends and the orange thumb. The dark dot marks your wrist.";
}

function Example({
  frames,
  label,
  duration,
}: {
  frames: number[][];
  label: string;
  duration: number;
}) {
  const poses = useMemo(() => project(frames), [frames]);
  const [index, setIndex] = useState(0),
    [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(
      () => setIndex((i) => (i + 1) % frames.length),
      Math.max(45, duration / frames.length),
    );
    return () => window.clearInterval(timer);
  }, [playing, frames, duration]);
  const hands = poses[index];
  if (!hands?.length) return <p>No visible hand in this example.</p>;
  const hint = duration
    ? "Play the movement or drag through each step."
    : hands.length > 1
      ? "Use both hands. Their spacing is approximate."
      : instructions(hands[0]!);
  return (
    <>
      <svg
        className="guide-diagram"
        viewBox="0 0 280 210"
        role="img"
        aria-label={label + " hand diagram. " + hint}
      >
        {hands.map((points, i) => (
          <HandDrawing points={points} key={i} />
        ))}
      </svg>
      {duration > 0 && (
        <div className="flex items-center gap-3">
          <Button
            size="icon"
            variant="outline"
            aria-label={playing ? "Pause example" : "Play example"}
            onClick={() => setPlaying(!playing)}
          >
            {playing ? <Pause /> : <Play />}
          </Button>
          <input
            type="range"
            aria-label="Motion step"
            min={0}
            max={frames.length - 1}
            value={index}
            onChange={(e) => {
              setPlaying(false);
              setIndex(+e.target.value);
            }}
            className="min-w-0 flex-1 accent-emerald-700"
          />
          <span className="text-xs tabular-nums">
            {index + 1}/{frames.length}
          </span>
        </div>
      )}
      <p className="text-sm leading-5">{hint}</p>
    </>
  );
}

export const SignGuide = memo(function SignGuide({
  dataset,
  motion,
  choice,
  practice,
  running,
  choose,
  close,
}: Props) {
  const items = useMemo(
    () => [
      ...Object.keys(dataset)
        .filter((k) => k !== "__none__" && dataset[k]?.length)
        .sort((a, b) => a.localeCompare(b, "en", { numeric: true }))
        .map((label) => ({ label, motion: false })),
      ...Object.keys(motion)
        .filter((k) => motion[k]?.length)
        .map((label) => ({ label, motion: true })),
    ],
    [dataset, motion],
  );
  const index = Math.max(
    0,
    items.findIndex((s) => s.label === choice.label && s.motion === choice.motion),
  );
  const item = items[index];
  const rows = item && !item.motion ? dataset[item.label] : undefined;
  const [takeIndex, setTakeIndex] = useState(0);
  const takes = item?.motion ? motion[item.label] : undefined;
  const take = takes?.[takeIndex] ?? takes?.[0];
  const [training, setTraining] = useState(false);
  const [done, setDone] = useState<number[]>([]);
  const [feedback, setFeedback] = useState("");
  const success = done.includes(index);
  useEffect(() => {
    setFeedback("");
    setTakeIndex(0);
    if (!training || !practice || !item) return;
    practice.current = (label, isMotion) => {
      if (label === item.label && item.motion === isMotion) {
        setDone((old) => (old.includes(index) ? old : [...old, index]));
        setFeedback("");
      } else setFeedback("Saw “" + label + "”. Try again.");
    };
    return () => {
      practice.current = null;
    };
  }, [practice, training, index, item]);
  useEffect(() => {
    setDone([]);
  }, [dataset, motion]);
  function challenge() {
    const remaining = items.filter((_, i) => i !== index && !done.includes(i));
    const pool = remaining.length ? remaining : items.filter((_, i) => i !== index);
    if (pool.length) choose(pool[Math.floor(Math.random() * pool.length)]!);
  }
  const frames = useMemo(() => take?.frames ?? (rows ? [representative(rows)] : []), [take, rows]);
  const step = (n: number) => choose(items[(index + n + items.length) % items.length]!);
  return (
    <section className="studio-panel sign-guide min-w-0" aria-label="Sign guide">
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 font-medium">
          <BookOpen size={17} />
          Sign guide
        </h2>
        <Button variant="ghost" size="icon" onClick={close} aria-label="Close sign guide">
          <X />
        </Button>
      </div>
      {item ? (
        <>
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="icon" aria-label="Previous sign" onClick={() => step(-1)}>
              <ChevronLeft />
            </Button>
            <select
              className="min-w-0 flex-1 rounded-lg border bg-card p-2 font-medium"
              aria-label="Choose a sign"
              value={index}
              onChange={(e) => choose(items[+e.target.value]!)}
            >
              {items.map((s, i) => (
                <option key={i} value={i}>
                  {s.label} · {s.motion ? "Motion" : "Static"}
                </option>
              ))}
            </select>
            <Button variant="ghost" size="icon" aria-label="Next sign" onClick={() => step(1)}>
              <ChevronRight />
            </Button>
          </div>
          {practice && (
            <div className="practice-strip" data-success={training && success}>
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-sm font-medium">
                  <Award size={17} />
                  {training ? done.length + " / " + items.length + " signs" : "Practice challenge"}
                </span>
                <Button
                  size="sm"
                  variant={training ? "outline" : "default"}
                  onClick={() => setTraining(!training)}
                >
                  {training ? "End practice" : "Practice"}
                </Button>
              </div>
              {training && (
                <>
                  <progress aria-label="Practice progress" value={done.length} max={items.length} />
                  <div role="status" className="text-sm">
                    {success
                      ? done.length === items.length
                        ? "All signs completed!"
                        : "Matched " + item.label + "!"
                      : !running
                        ? "Enable the camera to practice."
                        : feedback || "Try " + item.label + ". Conversation paused."}
                  </div>
                  {items.length > 1 && (
                    <Button variant="ghost" size="sm" className="w-full" onClick={challenge}>
                      <Shuffle /> {success ? "Next challenge" : "Try a different sign"}
                    </Button>
                  )}
                </>
              )}
            </div>
          )}
          {takes && takes.length > 1 && (
            <div className="flex flex-wrap gap-1">
              {takes.map((_, i) => (
                <Button
                  key={i}
                  variant={takeIndex === i ? "secondary" : "ghost"}
                  size="sm"
                  aria-pressed={takeIndex === i}
                  onClick={() => setTakeIndex(i)}
                >
                  Take {i + 1}
                </Button>
              ))}
            </div>
          )}
          <Example
            key={index + item.label + ":" + takeIndex}
            frames={frames}
            duration={take?.duration ?? 0}
            label={item.label}
          />
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
            {fingers.map((f, i) => (
              <span key={f} className="flex items-center gap-1 capitalize">
                <i className="size-2 rounded-full" style={{ background: colors[i] }} />
                {f}
              </span>
            ))}
          </div>
        </>
      ) : (
        <p>Record a sign to see its diagram here.</p>
      )}
    </section>
  );
});
