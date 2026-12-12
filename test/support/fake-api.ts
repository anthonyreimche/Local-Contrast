// A stand-in for the part of Safelight's API this extension uses (src/rt.ts
// Host), over real React and zustand. Reading a member it lacks throws, naming
// it, so a test shows what to add here when the extension starts using more.
//
// The photo's edit is a param bag in a zustand store, so a panel re-renders
// when it changes; its masks live there too, for the extension's re-derive
// subscription. Reads fall back to the defaults of the registered stages'
// uniforms, as Safelight's do. Core's Slider is a stub that keeps the props it
// was last drawn with, so a test can drive a drag and its release; its Panel
// is a plain section naming its title; the kit's controls are plain DOM. `getParams` reads the bag as it is now, as the
// host's does, which a drag faster than React's renders relies on.

import * as React from "react";
import { create } from "zustand";
import type { DevelopView, Host } from "../../src/rt";
import type {
  PanelContribution,
  PanelProps,
  ParamScope,
  ProcessingStageContribution,
  SegmentedControlProps,
  SelectProps,
  SliderProps,
  StackProps,
  ToggleProps,
} from "../../src/safelight";

export interface Rig {
  api: Host;
  panels: PanelContribution[];
  stages: ProcessingStageContribution[];
  /** The photo's param bag, by qualified key, without defaults. */
  params(): Readonly<Record<string, unknown>>;
  /** The labels of the undo steps the extension made, in order. */
  commits: string[];
  /** The latest props of each slider drawn in `root`, in document order. */
  sliders(root: ParentNode): SliderProps[];
  /** Replaces the photo's bag from outside the panel, as an undo or a paste would. */
  replace(params: Record<string, unknown>): void;
  /** Replaces the photo's masks, as adding one or pasting into one would. */
  setMasks(masks: { id: string; bag?: Record<string, unknown> }[]): void;
  /** A mask's bag. */
  maskBag(id: string): Readonly<Record<string, unknown>> | undefined;
  /** Opens another photo in Develop, with an empty bag. */
  openPhoto(id: string): void;
  /** How many times the extension asked core to build its stages ahead. */
  warms(): number;
  /** Every key the extension asked api.i18n for, in any language. */
  asked: Set<string>;
}

/** Fills `{name}` placeholders the way core does; plural forms aren't needed here. */
const fill = (text: string, values?: Readonly<Record<string, string | number>>): string =>
  text.replace(/\{(\w+)\}/g, (token, name: string) => (values?.[name] === undefined ? token : String(values[name])));

/** `maskId` makes the panel's scope a mask's, as the Masking panel's Adjust tab does; `language` and
 *  `messages` stand in for the app's language and this extension's locale file for it. */
export function fakeApi(
  initial: Record<string, unknown> = {},
  options: { maskId?: string; language?: string; messages?: Readonly<Record<string, string>> } = {},
): Rig {
  const { language = "en", messages = {} } = options;
  const asked = new Set<string>();
  const t = (key: string, values?: Readonly<Record<string, string | number>>): string => {
    asked.add(key);
    return fill(messages[key] ?? key, values);
  };
  const panels: PanelContribution[] = [];
  const stages: ProcessingStageContribution[] = [];
  const commits: string[] = [];
  let warms = 0;
  const defaults = new Map<string, unknown>();
  const develop = create<DevelopView>()((set) => ({
    photoId: "photo-1",
    paramBag: { ...initial },
    params: { masks: [] },
    setDynParams: (patch) =>
      set((s) => {
        const next = { ...s.paramBag, ...patch };
        for (const [key, value] of Object.entries(patch)) if (value === undefined) delete next[key];
        return { paramBag: next };
      }),
    updateMaskBag: (id, patch) =>
      set((s) => ({
        params: { masks: s.params.masks.map((m) => (m.id === id ? { ...m, bag: { ...m.bag, ...patch } } : m)) },
      })),
    commitEdit: async (label) => void commits.push(label),
  }));
  const sliderProps = new Map<number, SliderProps>();
  let nextSlider = 0;

  function useParamScope(): ParamScope {
    const params = develop((s) => s.paramBag);
    return {
      maskId: options.maskId ?? null,
      getParam: (key) => (key in params ? params[key] : defaults.get(key)),
      getParams: () => develop.getState().paramBag,
      setParams: (patch) => develop.getState().setDynParams(patch),
      commit: (label) => void commits.push(label),
    };
  }

  function Slider(props: SliderProps) {
    const id = React.useRef(nextSlider++).current;
    sliderProps.set(id, props);
    return React.createElement("div", { "data-slider": id }, `${props.label} ${props.value}`);
  }

  const host: Host = {
    react: React,
    i18n: { t, useT: () => t, language: () => language, useLanguage: () => language, onChange: () => () => {} },
    registerPanel: (c) => void panels.push(c),
    registerProcessingStage: (c) => {
      stages.push(c);
      for (const u of c.uniforms) defaults.set(`${c.id}.${u.key}`, u.default);
    },
    components: { Slider, Panel },
    ui,
    develop: { useParamScope, prewarmStages: () => void warms++ },
    stores: { useDevelopStore: develop },
  };

  return {
    api: strict(host, "api"),
    panels,
    stages,
    params: () => develop.getState().paramBag,
    commits,
    replace: (params) => develop.setState({ paramBag: { ...params } }),
    setMasks: (masks) => develop.setState({ params: { masks } }),
    openPhoto: (id) => develop.setState({ photoId: id, paramBag: {} }),
    warms: () => warms,
    asked,
    maskBag: (id) => develop.getState().params.masks.find((m) => m.id === id)?.bag,
    sliders: (root) =>
      [...root.querySelectorAll("[data-slider]")].map((el) => {
        const props = sliderProps.get(Number(el.getAttribute("data-slider")));
        if (!props) throw new Error("a slider without props");
        return props;
      }),
  };
}

const e = React.createElement;

function Panel(props: PanelProps) {
  return e("section", { "data-panel": props.title }, props.children);
}

const ui: Host["ui"] = {
  Stack: (props: StackProps) => e("div", { "data-stack": "", style: props.style }, props.children),
  Section: (props) => e("section", { "aria-label": String(props.title) }, e("h3", null, props.title), props.children),
  Toggle: (props: ToggleProps) =>
    e(
      "label",
      null,
      e("input", { type: "checkbox", checked: props.checked, onChange: (ev: { target: { checked: boolean } }) => props.onChange(ev.target.checked) }),
      props.label,
    ),
  SegmentedControl: (props: SegmentedControlProps) =>
    e(
      "div",
      { role: "radiogroup" },
      props.options.map((o) =>
        e(
          "button",
          { key: o.value, role: "radio", title: o.title, "aria-checked": o.value === props.value, onClick: () => props.onChange(o.value) },
          o.label,
        ),
      ),
    ),
  Select: (props: SelectProps) =>
    e(
      "select",
      { value: props.value, "aria-label": props.ariaLabel, onChange: (ev: { target: { value: string } }) => props.onChange(ev.target.value) },
      e("option", { value: "" }, props.placeholder),
      (props.options ?? []).map((o) => e("option", { key: o.value, value: o.value }, o.label)),
    ),
};

/** Wraps a plain object so reading a member it lacks throws, naming the member. */
function strict<T extends object>(target: T, path: string): T {
  return new Proxy(target, {
    get(obj, key, receiver) {
      if (typeof key === "symbol" || key === "then" || key === "toJSON") return Reflect.get(obj, key, receiver);
      if (!(key in obj)) throw new Error(`The fake API has no ${path}.${key}. Add it to test/support/fake-api.ts.`);
      const value: unknown = Reflect.get(obj, key, receiver);
      const isPlainObject = typeof value === "object" && value !== null && Object.getPrototypeOf(value) === Object.prototype;
      return isPlainObject && key !== "react" ? strict(value, `${path}.${key}`) : value;
    },
  });
}
