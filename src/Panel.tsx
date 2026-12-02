// The panel, in the order of the module it ports: the switch, the mode, the
// detail both modes share, then the mode's own sliders, and the module's two
// presets. Detail shows as darktable shows it, 100 % being no change, and the
// local laplacian's highlights, shadows and midtone range as percentages: core
// prints a value in a box that clips a sixth character at the Larger text
// size, which darktable's three-decimal midtone range would need.
//
// It edits whatever useParamScope hands it: the photo's bag in the dock, a
// mask's in the Masking panel. A drag writes the value and the draw counts
// live and commits on release, so one gesture is one undo step; the switch,
// the mode and a preset commit at once. Each change reads the bag the scope
// holds now, as drags outrun renders, and writes the whole edit, so a copy
// carries the whole look. Moving a slider or the mode switches the module on,
// as darktable does when a module's parameter changes, but setting a slider to
// its default (a double-click reset) doesn't: the defaults aren't neutral. A
// typed value lands on the slider's step, as it shows; a value the scope
// already holds writes nothing and makes no step.
//
// In the dock it sits in core's Panel, which insets it as core's own panels;
// in a mask it adds no inset, as the mask's other sub-panels.
//
// While the module is off its stage is dormant, and the first enable would
// wait about a second for the local laplacian's pass to build, so once
// Develop falls idle with a photo the panel asks core to build it ahead.

import { DEFAULT_PARAMS, PRESETS, RANGES, type Mode, type NumericKey, type Params } from "./model";
import { LABELS, bagPatch, readParams } from "./params";
import { React, api } from "./rt";

export const TITLE = "Local Contrast";

interface Display {
  /** Shown value per stored unit, and the shown value of a stored 0. */
  factor: number;
  offset: number;
  step: number;
}

const DISPLAY: Record<NumericKey, Display> = {
  detail: { factor: 100, offset: 100, step: 1 },
  highlights: { factor: 100, offset: 0, step: 1 },
  shadows: { factor: 100, offset: 0, step: 1 },
  midtone: { factor: 100, offset: 0, step: 0.1 },
  coarseness: { factor: 1, offset: 0, step: 1 },
  contrast: { factor: 1, offset: 0, step: 1 },
};

const decimalsOf = (n: number): number => (String(n).split(".")[1] ?? "").length;

/** A shown value on its slider's step, without float error. */
const onStep = (key: NumericKey, v: number): number => {
  const { step } = DISPLAY[key];
  return Number((Math.round(v / step) * step).toFixed(decimalsOf(step)));
};
export const shown = (key: NumericKey, v: number): number => onStep(key, v * DISPLAY[key].factor + DISPLAY[key].offset);
/** The stored value of a shown value on its step, without the division's float error. */
export const stored = (key: NumericKey, v: number): number => {
  const { factor, offset, step } = DISPLAY[key];
  return Number(((v - offset) / factor).toFixed(decimalsOf(step) + Math.round(Math.log10(factor))));
};

const MODES: { value: Mode; label: string; title: string }[] = [
  { value: "laplacian", label: "Laplacian", title: "Local laplacian: works on detail of every size and keeps edges free of halos." },
  { value: "bilateral", label: "Bilateral", title: "Bilateral grid: faster, and works on detail of one size, set by Coarseness." },
];

const TIPS: Record<NumericKey, string> = {
  detail: "100 % leaves the photo alone. Higher boosts local contrast, lower smooths it.",
  highlights: "The contrast of tones far brighter than their surroundings. Below 100 % compresses them, for an HDR look.",
  shadows: "The contrast of tones far darker than their surroundings. Below 100 % compresses them, for an HDR look.",
  midtone:
    "Midtone range: how wide a band of tones counts as midtones. Lower compresses more of the tonal range; higher gives detail a stronger boost.",
  coarseness: "The size of the detail it works on, in pixels of the full photo.",
  contrast:
    "The L* difference that counts as an edge, not overall contrast. Lower keeps finer edges and takes longer to render, down to 2; 1 renders as 2.",
};

/** Equal as stored values, past float error from the shown-value round trip. */
const same = (a: number, b: number): boolean => Math.abs(a - b) < 1e-9;

// How long an ask to build ahead waits for the window to fall idle at most.
const WARM_WAIT_MS = 2000;

function whenIdle(fn: () => void): () => void {
  if (typeof requestIdleCallback === "function") {
    const id = requestIdleCallback(fn, { timeout: WARM_WAIT_MS });
    return () => cancelIdleCallback(id);
  }
  const id = setTimeout(fn, WARM_WAIT_MS);
  return () => clearTimeout(id);
}

const subscribeDevelop = (onChange: () => void) => api.stores.useDevelopStore.subscribe(onChange);
const developPhoto = () => api.stores.useDevelopStore.getState().photoId;

const MODE_SLIDERS: Record<Mode, NumericKey[]> = {
  laplacian: ["highlights", "shadows", "midtone"],
  bilateral: ["coarseness", "contrast"],
};

export function LocalContrastPanel() {
  const { Panel, Slider } = api.components;
  const { Select, SegmentedControl, Stack, Toggle } = api.ui;
  const scope = api.develop.useParamScope();
  const p = readParams(scope.getParams());
  const gestureWrote = React.useRef(false);
  const photoId = React.useSyncExternalStore(subscribeDevelop, developPhoto);

  React.useEffect(() => {
    if (!photoId || p.on) return;
    return whenIdle(() => api.develop.prewarmStages());
  }, [photoId, p.on]);

  const write = (next: Params) => scope.setParams(bagPatch(next));

  // The wrapper's title is the tooltip until the extension can require core's
  // Slider `title` (Safelight 3.2.9).
  const slider = (key: NumericKey) => {
    const range = RANGES[key];
    return (
      <div key={key} title={TIPS[key]}>
        <Slider
          label={LABELS[key]}
          value={shown(key, p[key])}
          min={shown(key, range.min)}
          max={shown(key, range.max)}
          step={DISPLAY[key].step}
          defaultValue={shown(key, DEFAULT_PARAMS[key])}
          onChange={(v) => {
            const now = readParams(scope.getParams());
            const value = Math.min(Math.max(stored(key, onStep(key, v)), range.min), range.max);
            if (same(value, now[key])) return;
            const on = now.on || !same(value, DEFAULT_PARAMS[key]);
            write({ ...now, [key]: value, on });
            gestureWrote.current = true;
          }}
          onCommit={() => {
            if (!gestureWrote.current) return;
            gestureWrote.current = false;
            scope.commit(`${TITLE}: ${LABELS[key].toLowerCase()}`);
          }}
        />
      </div>
    );
  };

  const content = (
    <Stack gap={6}>
      <Toggle
        checked={p.on}
        label={LABELS.on}
        onChange={(checked) => {
          write({ ...readParams(scope.getParams()), on: checked });
          scope.commit(`${TITLE}: ${checked ? "on" : "off"}`);
        }}
      />
      <SegmentedControl
        size="sm"
        value={p.mode}
        options={MODES}
        onChange={(v) => {
          const mode: Mode = v === "bilateral" ? "bilateral" : "laplacian";
          const now = readParams(scope.getParams());
          if (mode === now.mode) return;
          write({ ...now, mode, on: true });
          scope.commit(`${TITLE}: ${LABELS.mode.toLowerCase()}`);
        }}
      />
      <Stack gap={2}>
        {slider("detail")}
        {MODE_SLIDERS[p.mode].map(slider)}
      </Stack>
      <Select
        value=""
        placeholder="Presets"
        ariaLabel={`${TITLE} presets`}
        options={PRESETS.map((preset) => ({ value: preset.id, label: preset.label }))}
        onChange={(id) => {
          const preset = PRESETS.find((candidate) => candidate.id === id);
          if (!preset) return;
          write({ ...readParams(scope.getParams()), ...preset.params, on: true });
          scope.commit(`${TITLE}: ${preset.label}`);
        }}
      />
    </Stack>
  );

  return scope.maskId === null ? <Panel title={TITLE}>{content}</Panel> : content;
}
