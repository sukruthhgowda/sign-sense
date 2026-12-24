import { train } from './mlp';
import type { Dataset } from './sign-matching';
self.onmessage = async (event: MessageEvent<Dataset>) => {
  try {
    const dataset = event.data;
    const labels = Object.keys(dataset).filter(l => l !== '__none__' && (dataset[l]?.length ?? 0) > 0);
    labels.push('__none__');
    const data = labels.flatMap((label, y) => {
      const rows = dataset[label] ?? [];
      const step = Math.max(1, Math.ceil(rows.length / 180));
      return rows.filter((_, i) => i % step === 0).map(x => ({ x, y }));
    });
    const real = data.filter(d => d.y !== labels.length-1);
    for (let i = 0; i < Math.max(120, real.length); i++) {
      const a = real[i % real.length];
      if (!a) continue;
      const x = a.x.map(v => v === 0 ? 0 : v + (Math.random()-.5) * (i % 2 ? 1.4 : .8));
      data.push({ x, y: labels.length-1 });
    }
    const model = await train(labels, data, 50, (epoch, loss, acc) => self.postMessage({ type: 'progress', epoch, loss, acc }));
    self.postMessage({ type: 'complete', model });
  } catch (error) { self.postMessage({ type: 'error', message: error instanceof Error ? error.message : 'Training failed' }); }
};
