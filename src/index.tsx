// Local Contrast, a Safelight extension (GPL-3.0-or-later).
//
// A port of darktable's local contrast (src/iop/bilat.c with
// src/common/locallaplacian.c and src/common/bilateral.c; Copyright (C)
// 2012-2026 darktable developers): local contrast and tonal compression on
// L*, by a local laplacian filter or a bilateral grid. Registers the display
// stage (stage.ts) and the Develop panel (Panel.tsx), which also edits a
// mask's in the Masking panel.

import { LocalContrastPanel, TITLE } from "./Panel";
import { DEFAULT_PARAMS } from "./model";
import { prewarmWhileOff } from "./prewarm";
import { EDIT_KEYS, EXT_ID, bagPatch, qualified, readParams, resetPatch, sameEdit } from "./params";
import { api, initRuntime, type Host } from "./rt";
import { localContrastStage } from "./stage";

export const PANEL_ID = `${EXT_ID}.panel`;

/** A photo already at the defaults, touched or not, makes no undo step. */
function reset(): void {
  const dev = api.stores.useDevelopStore.getState();
  if (sameEdit(readParams(dev.paramBag), DEFAULT_PARAMS)) return;
  dev.setDynParams(resetPatch());
  void dev.commitEdit(`${TITLE} reset`, { detail: "All settings" });
}

let stopPrewarming: (() => void) | undefined;

export function activate(host: Host): void {
  initRuntime(host);
  stopPrewarming?.();
  stopPrewarming = prewarmWhileOff();
  host.registerProcessingStage(localContrastStage());
  host.registerPanel({
    id: PANEL_ID,
    title: TITLE,
    component: LocalContrastPanel,
    defaultDock: { module: "develop", direction: "right", width: 280 },
    modules: ["develop"],
    onReset: reset,
    switch: { param: qualified("on"), patch: (_on, params) => bagPatch(readParams(params)) },
    mask: { component: LocalContrastPanel, owns: EDIT_KEYS.map(qualified) },
  });
}

/** The host sweeps the stage and the panel after every deactivate. */
export function deactivate(): void {
  stopPrewarming?.();
  stopPrewarming = undefined;
}
