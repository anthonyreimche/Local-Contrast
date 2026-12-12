// Runtime bindings. JSX in every module compiles (classic transform) to
// React.createElement, resolved against the `React` exported here: the
// instance Safelight passes to activate(). The bundle never imports React
// itself: Safelight loads it without an import map, and a second React would
// break hooks.
//
// `Host` is the part of the API this extension uses. Safelight's full API is
// one, and the unit tests' fake is another, with nothing cast.

import type { DevelopState, SafelightAPI } from "./safelight";

/** The develop store as this extension reads it: the photo's bag and its masks'. */
export type DevelopView = Pick<DevelopState, "photoId" | "paramBag" | "setDynParams" | "commitEdit" | "updateMaskBag"> & {
  params: { masks: readonly { id: string; bag?: Record<string, unknown> }[] };
};

export interface DevelopStore {
  getState(): DevelopView;
  subscribe(listener: (state: DevelopView, prev: DevelopView) => void): () => void;
}

export type Host = Pick<SafelightAPI, "react" | "i18n" | "registerPanel" | "registerProcessingStage"> & {
  components: Pick<SafelightAPI["components"], "Panel" | "Slider">;
  ui: Pick<SafelightAPI["ui"], "Section" | "SegmentedControl" | "Select" | "Stack" | "Toggle">;
  develop: Pick<SafelightAPI["develop"], "useParamScope" | "prewarmStages">;
  stores: { useDevelopStore: DevelopStore };
};

export let React!: Host["react"];
export let api!: Host;

export function initRuntime(host: Host): void {
  api = host;
  React = host.react;
}
