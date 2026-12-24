export type Dataset = Record<string, number[][]>;
export type Reference = { label: string; samples: number[][]; radius: number };
export function handMask(x: number[]) {
  return (x.slice(0, 63).some(v => Math.abs(v) > 0.001) ? 1 : 0) + (x.slice(63,126).some(v => Math.abs(v) > 0.001) ? 2 : 0);
}
export function distance(a: number[], b: number[]) {
  if (a.length !== 126 || b.length !== 126 || handMask(a) !== handMask(b)) return Infinity;
  let sum = 0, count = 0;
  for (let i = 0; i < 126; i++) {
    if (Math.abs(a[i] ?? 0) + Math.abs(b[i] ?? 0) > 0.001) { sum += ((a[i] ?? 0) - (b[i] ?? 0)) ** 2; count++; }
  }
  return Math.sqrt(sum / Math.max(1, count));
}
export function buildReferences(dataset: Dataset): Reference[] {
  return Object.entries(dataset).filter(([, xs]) => xs.length).map(([label, xs]) => {
    const samples = xs.filter((_, i) => i % Math.max(1, Math.ceil(xs.length / 80)) === 0);
    const deviations = samples.map((x, i) => Math.min(...samples.filter((_, j) => j !== i).map(y => distance(x, y)))).filter(Number.isFinite).sort((a,b) => a-b);
    const variation = deviations[Math.floor(deviations.length * .9)] ?? .025;
    return { label, samples, radius: Math.min(.14, Math.max(.055, variation * 2.5)) };
  });
}
export function matchReference(references: Reference[], x: number[], label: string) {
  const scores = references.map(r => ({ ...r, distance: Math.min(...r.samples.map(s => distance(s, x))) })).sort((a,b) => a.distance-b.distance);
  const best = scores[0];
  if (!best || best.label !== label || best.label === '__none__' || best.distance > best.radius) return false;
  const next = scores[1];
  return !next || next.distance - best.distance > .012;
}
export function validDataset(value: unknown): value is Dataset {
  return !!value && typeof value === 'object' && !Array.isArray(value) && Object.entries(value).every(([label, rows]) => label.length > 0 && Array.isArray(rows) && rows.every(row => Array.isArray(row) && row.length === 126 && row.every(v => typeof v === 'number' && Number.isFinite(v))));
}
