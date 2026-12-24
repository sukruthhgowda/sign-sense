import type { MLPState } from "./mlp";
import { validDataset, type Dataset } from "./sign-matching";
import { validMotion } from "./motion";

function validModel(m: MLPState, dataset: Dataset) {
  const labels = Object.keys(dataset).filter((k) => k !== "__none__" && dataset[k]?.length);
  if (
    !Array.isArray(m.labels) ||
    m.labels.length !== labels.length + 1 ||
    ![...labels, "__none__"].every((k) => m.labels.includes(k))
  )
    return false;
  const widths = [126, 128, 64, m.labels.length];
  return (
    Array.isArray(m.W) &&
    Array.isArray(m.b) &&
    m.W.length === 3 &&
    m.b.length === 3 &&
    m.W.every((layer, i) => {
      const bias = m.b[i];
      return (
        Array.isArray(layer) &&
        layer.length === widths[i + 1] &&
        Array.isArray(bias) &&
        bias.length === layer.length &&
        bias.every(Number.isFinite) &&
        layer.every(
          (row) => Array.isArray(row) && row.length === widths[i] && row.every(Number.isFinite),
        )
      );
    })
  );
}

export function readLibrary(value: unknown) {
  const {
    dataset,
    model,
    motion = {},
  } = value as { dataset: unknown; model?: MLPState | null; motion?: unknown };
  if (!validDataset(dataset) || !validMotion(motion)) throw new Error("Invalid sign library");
  return { dataset, motion, model: model && validModel(model, dataset) ? model : null };
}
