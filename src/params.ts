// The param-bag contract. The edit is darktable's local contrast with each
// mode's sliders kept apart, under the stage's qualified keys: the switch as a
// boolean, the mode as darktable's enum (1 local laplacian, 0 bilateral grid)
// and the rest as darktable's numbers. The passes' draw counts are no part of
// it: the stage works them out on every frame (drawsFor), 0 for the mode not
// in use and while the module is off, so an untouched photo never runs either
// pass.

import { DEFAULT_PARAMS, RANGES, drawCounts, type DrawCounts, type Mode, type NumericKey, type Params } from "./model";
import type { ParamDisplay, UniformValue } from "./safelight";

export const EXT_ID = "local-contrast";
export const STAGE_ID = `${EXT_ID}.lightness`;

export type EditKey = keyof Params;
export const EDIT_KEYS: readonly EditKey[] = ["on", "mode", "detail", "highlights", "shadows", "midtone", "coarseness", "contrast"];
export const NUMERIC_KEYS: readonly NumericKey[] = ["detail", "highlights", "shadows", "midtone", "coarseness", "contrast"];

export type DrawKey = "llDraws" | "blDraws";
export const DRAW_KEYS: readonly DrawKey[] = ["llDraws", "blDraws"];

/** The panel's labels, which the stage's uniforms share. */
export const LABELS: Record<EditKey, string> = {
  on: "Enabled",
  mode: "Mode",
  detail: "Detail",
  highlights: "Highlights",
  shadows: "Shadows",
  midtone: "Midtones",
  coarseness: "Coarseness",
  contrast: "Contrast",
};

interface Display {
  /** Shown value per stored unit, and the shown value of a stored 0. */
  factor: number;
  offset: number;
  step: number;
}

/** How the panel's sliders show each value, which the stage's uniforms tell
 *  other tools (History, shortcut readouts, slu). */
export const DISPLAY: Record<NumericKey, Display> = {
  detail: { factor: 100, offset: 100, step: 1 },
  highlights: { factor: 100, offset: 0, step: 1 },
  shadows: { factor: 100, offset: 0, step: 1 },
  midtone: { factor: 100, offset: 0, step: 0.1 },
  coarseness: { factor: 1, offset: 0, step: 1 },
  contrast: { factor: 1, offset: 0, step: 1 },
};

const decimalsOf = (n: number): number => (String(n).split(".")[1] ?? "").length;

/** A shown value on its slider's step, without float error. */
export const onStep = (key: NumericKey, v: number): number => {
  const { step } = DISPLAY[key];
  return Number((Math.round(v / step) * step).toFixed(decimalsOf(step)));
};
export const shown = (key: NumericKey, v: number): number => onStep(key, v * DISPLAY[key].factor + DISPLAY[key].offset);
/** The stored value of a shown value on its step, without the division's float error. */
export const stored = (key: NumericKey, v: number): number => {
  const { factor, offset, step } = DISPLAY[key];
  return Number(((v - offset) / factor).toFixed(decimalsOf(step) + Math.round(Math.log10(factor))));
};

/** DISPLAY as a uniform declares it, leaving out what core defaults to. */
export function uniformDisplay(key: NumericKey): ParamDisplay {
  const { factor, offset, step } = DISPLAY[key];
  return {
    ...(factor !== 1 && { scale: factor }),
    ...(offset !== 0 && { offset }),
    decimals: decimalsOf(step),
  };
}

export const qualified = (key: EditKey | DrawKey): string => `${STAGE_ID}.${key}`;

type Bag = Readonly<Record<string, unknown>>;
type Patch = Record<string, number | boolean>;

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

export const MODE_NAMES: Record<Mode, string> = { bilateral: "Bilateral", laplacian: "Laplacian" };

/** darktable's enum for a mode, as the bag keeps it. */
export const modeValue = (mode: Mode): number => (mode === "laplacian" ? 1 : 0);

function readWith(value: (key: EditKey) => unknown): Params {
  const out: Params = { ...DEFAULT_PARAMS };
  const on = value("on");
  if (typeof on === "boolean") out.on = on;
  else if (finite(on)) out.on = on >= 0.5;
  const mode = value("mode");
  if (finite(mode)) out.mode = mode >= 0.5 ? "laplacian" : "bilateral";
  for (const key of NUMERIC_KEYS) {
    const v = value(key);
    if (finite(v)) out[key] = Math.min(Math.max(v, RANGES[key].min), RANGES[key].max);
  }
  return out;
}

/** `bag` is the host's untyped per-photo bag; a missing or non-finite value reads as the default. */
export function readParams(bag: Bag): Params {
  return readWith((key) => bag[qualified(key)]);
}

/** The draw counts a frame takes for the stage's other uniform values, by key. */
export function drawsFor(values: Readonly<Record<string, UniformValue>>): DrawCounts {
  return drawCounts(readWith((key) => values[key]));
}

/** A param as the bag holds it. */
export function bagValue(p: Params, key: EditKey): number | boolean {
  if (key === "on") return p.on;
  if (key === "mode") return modeValue(p.mode);
  return p[key];
}

/** The whole edit: what every change writes, since Paste Settings merges the
 *  copied keys over the target's and a key left out would keep the target's
 *  value. */
export function bagPatch(p: Params): Patch {
  const out: Patch = {};
  for (const key of EDIT_KEYS) out[qualified(key)] = bagValue(p, key);
  return out;
}

/** The same edit, as the bag would hold each. */
export const sameEdit = (a: Params, b: Params): boolean => EDIT_KEYS.every((key) => bagValue(a, key) === bagValue(b, key));

export const resetPatch = (): Patch => bagPatch(DEFAULT_PARAMS);
