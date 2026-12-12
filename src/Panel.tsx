// The panel, in the order of the module it ports: the mode, the detail both
// modes share, then the mode's own sliders, and the module's two presets,
// below the on/off switch core draws in the panel's header, which leaves them
// out while the module is off. Detail shows as darktable shows it, 100 % being
// no change, and the local laplacian's highlights, shadows and midtone range as
// percentages: core prints a value in a box that clips a sixth character at the
// Larger text size, which darktable's three-decimal midtone range would need.
//
// It edits whatever useParamScope hands it: the photo's bag in the dock, a
// mask's in the Masking panel. A drag writes the value and the draw counts
// live and commits on release, so one gesture is one undo step; the mode and
// a preset commit at once. Each change reads the bag the scope
// holds now, as drags outrun renders, and writes the whole edit, so a copy
// carries the whole look. A typed value lands on the slider's step, as it
// shows; a value the scope already holds writes nothing and makes no step.
//
// In the dock it sits in core's Panel, which insets it as core's own panels;
// in a mask it adds no inset, as the mask's other sub-panels.

import { DEFAULT_PARAMS, PRESETS, RANGES, type Mode, type NumericKey, type Params } from "./model";
import { DISPLAY, LABELS, MODE_NAMES, bagPatch, onStep, readParams, shown, stored } from "./params";
import { React, api } from "./rt";

export const TITLE = "Local Contrast";

const MODES: { value: Mode; label: string; title: string }[] = [
  { value: "laplacian", label: MODE_NAMES.laplacian, title: "Local laplacian: works on detail of every size and keeps edges free of halos." },
  { value: "bilateral", label: MODE_NAMES.bilateral, title: "Bilateral grid: faster, and works on detail of one size, set by Coarseness." },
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

const MODE_SLIDERS: Record<Mode, NumericKey[]> = {
  laplacian: ["highlights", "shadows", "midtone"],
  bilateral: ["coarseness", "contrast"],
};

export function LocalContrastPanel() {
  const { Panel, Slider } = api.components;
  const { Select, SegmentedControl, Stack } = api.ui;
  const scope = api.develop.useParamScope();
  const p = readParams(scope.getParams());
  const gestureWrote = React.useRef(false);
  const t = api.i18n.useT();

  const write = (next: Params) => scope.setParams(bagPatch(next));

  // The wrapper's title is the tooltip until the extension can require core's
  // Slider `title` (Safelight 3.2.9).
  const slider = (key: NumericKey) => {
    const range = RANGES[key];
    return (
      <div key={key} title={t(TIPS[key])}>
        <Slider
          label={t(LABELS[key])}
          value={shown(key, p[key])}
          min={shown(key, range.min)}
          max={shown(key, range.max)}
          step={DISPLAY[key].step}
          defaultValue={shown(key, DEFAULT_PARAMS[key])}
          onChange={(v) => {
            const now = readParams(scope.getParams());
            const value = Math.min(Math.max(stored(key, onStep(key, v)), range.min), range.max);
            if (same(value, now[key])) return;
            write({ ...now, [key]: value });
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
      <SegmentedControl
        size="sm"
        value={p.mode}
        options={MODES.map((m) => ({ ...m, label: t(m.label), title: t(m.title) }))}
        onChange={(v) => {
          const mode: Mode = v === "bilateral" ? "bilateral" : "laplacian";
          const now = readParams(scope.getParams());
          if (mode === now.mode) return;
          write({ ...now, mode });
          scope.commit(`${TITLE}: ${LABELS.mode.toLowerCase()}`);
        }}
      />
      <Stack gap={2}>
        {slider("detail")}
        {MODE_SLIDERS[p.mode].map(slider)}
      </Stack>
      <Select
        value=""
        placeholder={t("Presets")}
        ariaLabel={t(`${TITLE} presets`)}
        options={PRESETS.map((preset) => ({ value: preset.id, label: t(preset.label) }))}
        onChange={(id) => {
          const preset = PRESETS.find((candidate) => candidate.id === id);
          if (!preset) return;
          write({ ...readParams(scope.getParams()), ...preset.params });
          scope.commit(`${TITLE}: preset`, { detail: preset.label });
        }}
      />
    </Stack>
  );

  return scope.maskId === null ? <Panel id={TITLE} title={t(TITLE)}>{content}</Panel> : content;
}
