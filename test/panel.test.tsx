// The panel draws core's Slider and the kit's controls over the scope's bag.
// A drag writes the value and the draw counts; letting go is one undo step.

import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { activate, deactivate } from "../src/index";
import { LL_DRAWS, bilateralDraws } from "../src/model";
import { LocalContrastPanel } from "../src/Panel";
import { EDIT_KEYS, qualified } from "../src/params";
import { React } from "../src/rt";
import { fakeApi } from "./support/fake-api";

function setup(params: Record<string, unknown> = {}, options: { maskId?: string } = {}) {
  const rig = fakeApi(params, options);
  activate(rig.api);
  const view = render(<LocalContrastPanel />);
  const labels = () => rig.sliders(view.container).map((s) => s.label);
  const slider = (label: string) => {
    const found = rig.sliders(view.container).find((s) => s.label === label);
    if (!found) throw new Error(`no slider ${label}`);
    return found;
  };
  const toggle = () => {
    const found = view.container.querySelector("label input");
    if (!found) throw new Error("no toggle");
    return found;
  };
  const button = (label: string) => {
    const found = [...view.container.querySelectorAll("button")].find((b) => b.textContent === label);
    if (!found) throw new Error(`no button ${label}`);
    return found;
  };
  const presets = () => {
    const found = view.container.querySelector("select");
    if (!found) throw new Error("no preset menu");
    return found;
  };
  const tip = (label: string) => {
    const index = rig.sliders(view.container).findIndex((s) => s.label === label);
    const el = view.container.querySelectorAll("[data-slider]")[index];
    return el?.closest("[title]")?.getAttribute("title") ?? "";
  };
  const reset = (label: string) =>
    act(() => {
      const props = slider(label);
      props.onChange(props.defaultValue ?? 0);
      props.onCommit?.();
    });
  return { rig, view, labels, slider, toggle, button, presets, tip, reset };
}

afterEach(() => {
  cleanup();
  deactivate();
});

describe("the panel", () => {
  it("shows the switch, the two modes and the local laplacian's sliders", () => {
    const { labels, view } = setup();
    expect(view.container.querySelector("label")?.textContent).toBe("Enabled");
    expect([...view.container.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Laplacian", "Bilateral"]);
    expect(labels()).toEqual(["Detail", "Highlights", "Shadows", "Midtones"]);
  });

  it("shows detail as darktable does, 100 % for no change, and highlights, shadows and midtones as percentages", () => {
    const { slider } = setup();
    expect(slider("Detail")).toMatchObject({ value: 125, min: 0, max: 500, defaultValue: 125, step: 1 });
    expect(slider("Highlights")).toMatchObject({ value: 50, min: 0, max: 200, defaultValue: 50 });
    expect(slider("Shadows")).toMatchObject({ value: 50, min: 0, max: 200 });
    expect(slider("Midtones")).toMatchObject({ value: 50, min: 0.1, max: 100, defaultValue: 50, step: 0.1 });
  });

  // Core prints the value as "+" and the number in a 48 px box, which holds
  // five characters at the Larger text size and clips a sixth.
  it("shows every value it can reach in five characters, as core prints it", () => {
    const { rig, slider, button } = setup();
    const widest = (label: string) => {
      const { min = 0, max = 0, step = 1 } = slider(label);
      let longest = "";
      for (let i = 0; i <= Math.round((max - min) / step); i++) {
        const v = Number((min + i * step).toFixed(6));
        const printed = v > 0 ? `+${v}` : String(v);
        if (printed.length > longest.length) longest = printed;
      }
      return longest;
    };
    for (const label of ["Detail", "Highlights", "Shadows", "Midtones"]) expect(widest(label).length, label).toBeLessThanOrEqual(5);
    act(() => void fireEvent.click(button("Bilateral")));
    for (const label of ["Coarseness", "Contrast"]) expect(widest(label).length, label).toBeLessThanOrEqual(5);
    act(() => rig.replace({ [qualified("midtone")]: 0.888 }));
    expect(slider("Midtones").value).toBe(88.8);
  });

  it("shows a stored value on the slider's step, without float error", () => {
    const { slider } = setup({ [qualified("detail")]: -0.57, [qualified("highlights")]: 0.07, [qualified("shadows")]: 0.123 });
    expect(slider("Detail").value).toBe(43);
    expect(slider("Highlights").value).toBe(7);
    expect(slider("Shadows").value).toBe(12);
  });

  it("stores a shown value with a decimal without float error", () => {
    const { rig, slider } = setup({ [qualified("on")]: true });
    act(() => slider("Midtones").onChange(33.3));
    expect(rig.params()[qualified("midtone")]).toBe(0.333);
    act(() => slider("Midtones").onChange(10.1));
    expect(rig.params()[qualified("midtone")]).toBe(0.101);
    act(() => slider("Midtones").onChange(33.37));
    expect(rig.params()[qualified("midtone")]).toBe(0.334);
    act(() => slider("Detail").onChange(43));
    expect(rig.params()[qualified("detail")]).toBe(-0.57);
  });

  it("switches on in one undo step, and only then draws", () => {
    const { rig, toggle } = setup();
    expect(rig.params()[qualified("llDraws")]).toBeUndefined();
    act(() => void fireEvent.click(toggle()));
    expect(rig.params()[qualified("on")]).toBe(true);
    expect(rig.params()[qualified("llDraws")]).toBe(LL_DRAWS);
    expect(rig.commits).toEqual(["Local Contrast: on"]);
  });

  it("writes darktable's value and the draw counts as a slider moves, and one undo step on release", () => {
    const { rig, slider } = setup({ [qualified("on")]: true });
    act(() => slider("Detail").onChange(300));
    expect(rig.params()[qualified("detail")]).toBe(2);
    expect(rig.params()[qualified("llDraws")]).toBe(LL_DRAWS);
    act(() => slider("Highlights").onChange(150));
    expect(rig.params()[qualified("highlights")]).toBe(1.5);
    act(() => slider("Highlights").onCommit?.());
    expect(rig.commits).toEqual(["Local Contrast: highlights"]);
  });

  it("switches on when a slider moves while off, as darktable does", () => {
    const { rig, slider } = setup();
    act(() => slider("Detail").onChange(300));
    expect(rig.params()[qualified("on")]).toBe(true);
    expect(rig.params()[qualified("detail")]).toBe(2);
    expect(rig.params()[qualified("llDraws")]).toBe(LL_DRAWS);
  });

  it("switches on when the mode changes while off", () => {
    const { rig, button } = setup();
    act(() => void fireEvent.click(button("Bilateral")));
    expect(rig.params()[qualified("on")]).toBe(true);
    expect(rig.params()[qualified("blDraws")]).toBe(bilateralDraws(50, 20));
  });

  it("switches to the bilateral grid's sliders and its draws, keeping the other mode's values", () => {
    const { rig, labels, button, slider } = setup({ [qualified("on")]: true, [qualified("highlights")]: 1.2 });
    act(() => void fireEvent.click(button("Bilateral")));
    expect(labels()).toEqual(["Detail", "Coarseness", "Contrast"]);
    expect(slider("Coarseness")).toMatchObject({ value: 50, min: 3, max: 100, step: 1 });
    expect(slider("Contrast")).toMatchObject({ value: 20, min: 1, max: 100 });
    expect(rig.params()).toMatchObject({ [qualified("mode")]: 0, [qualified("llDraws")]: 0, [qualified("blDraws")]: bilateralDraws(50, 20) });
    act(() => slider("Contrast").onChange(5));
    expect(rig.params()[qualified("blDraws")]).toBe(bilateralDraws(50, 5));
    act(() => void fireEvent.click(button("Laplacian")));
    expect(slider("Highlights").value).toBe(120);
    expect(rig.commits).toEqual(["Local Contrast: mode", "Local Contrast: mode"]);
  });

  it("applies a preset in one undo step, switching the module on", () => {
    const { rig, presets, slider } = setup({ [qualified("mode")]: 0, [qualified("coarseness")]: 10 });
    act(() => void fireEvent.change(presets(), { target: { value: "hdr" } }));
    expect(rig.params()).toMatchObject({
      [qualified("on")]: true,
      [qualified("mode")]: 1,
      [qualified("detail")]: 1,
      [qualified("highlights")]: 0,
      [qualified("shadows")]: 0,
      [qualified("midtone")]: 0.25,
      [qualified("coarseness")]: 10,
      [qualified("llDraws")]: LL_DRAWS,
    });
    expect(slider("Detail").value).toBe(200);
    expect(rig.commits).toEqual(["Local Contrast: HDR local tone mapping"]);
  });

  it("sits in core's Panel in the dock, which insets it as core's own panels", () => {
    const { view } = setup();
    const panel = view.container.querySelector("[data-panel]");
    expect(panel?.getAttribute("data-panel")).toBe("Local Contrast");
    expect(panel?.querySelector("[data-stack]")?.getAttribute("style")).toBeNull();
  });

  it("adds no inset of its own in a mask, lining up with the mask's other sub-panels", () => {
    const { view, labels } = setup({}, { maskId: "m1" });
    expect(view.container.querySelector("[data-panel]")).toBeNull();
    expect(view.container.firstElementChild?.getAttribute("style")).toBeNull();
    expect(labels()).toEqual(["Detail", "Highlights", "Shadows", "Midtones"]);
  });

  it("keeps every slider label and mode short enough for the 80 px label column", () => {
    const { labels, button, view } = setup();
    act(() => void fireEvent.click(button("Bilateral")));
    for (const label of [...labels(), "Highlights", "Shadows", "Midtones"]) expect(label.length).toBeLessThanOrEqual(10);
    for (const b of view.container.querySelectorAll("button")) expect(b.textContent?.length).toBeLessThanOrEqual(10);
  });

  it("explains every slider and mode in a tooltip", () => {
    const { tip, button, view } = setup();
    for (const label of ["Detail", "Highlights", "Shadows", "Midtones"]) expect(tip(label)).not.toBe("");
    expect(tip("Midtones")).toMatch(/^Midtone range/);
    for (const b of view.container.querySelectorAll("button")) expect(b.getAttribute("title")).toBeTruthy();
    expect(button("Laplacian").getAttribute("title")).toMatch(/^Local laplacian/);
    expect(button("Bilateral").getAttribute("title")).toMatch(/^Bilateral grid/);
    act(() => void fireEvent.click(button("Bilateral")));
    expect(tip("Coarseness")).not.toBe("");
    expect(tip("Contrast")).toMatch(/edge/);
  });

  it("leaves the module off and makes no undo step when a slider already at its default is reset", () => {
    const { rig, reset } = setup();
    reset("Highlights");
    reset("Shadows");
    expect(rig.params()).toEqual({});
    expect(rig.commits).toEqual([]);
  });

  it("makes no undo step when a slider is set to the value it has", () => {
    const { rig, slider, reset } = setup({ [qualified("on")]: true, [qualified("highlights")]: 0.5 });
    reset("Shadows");
    act(() => {
      slider("Highlights").onChange(50);
      slider("Highlights").onCommit?.();
    });
    expect(rig.params()).toEqual({ [qualified("on")]: true, [qualified("highlights")]: 0.5 });
    expect(rig.commits).toEqual([]);
  });

  it("resets a moved slider while off without switching the module on", () => {
    const { rig, reset } = setup({ [qualified("highlights")]: 0.8 });
    reset("Highlights");
    expect(rig.params()[qualified("highlights")]).toBe(0.5);
    expect(rig.params()[qualified("on")]).toBe(false);
    expect(rig.params()[qualified("llDraws")]).toBe(0);
    expect(rig.commits).toEqual(["Local Contrast: highlights"]);
  });

  it("makes no change when the mode already chosen is clicked while off", () => {
    const { rig, button } = setup();
    act(() => void fireEvent.click(button("Laplacian")));
    expect(rig.params()).toEqual({});
    expect(rig.commits).toEqual([]);
  });

  it("clamps a typed value to the module's limits", () => {
    const { rig, slider } = setup();
    act(() => slider("Midtones").onChange(0));
    expect(rig.params()[qualified("midtone")]).toBe(0.001);
  });

  it("stores a typed value on the slider's step, so it matches what the slider shows", () => {
    const { rig, slider } = setup({ [qualified("on")]: true, [qualified("midtone")]: 0.5 });
    act(() => {
      slider("Midtones").onChange(50.04);
      slider("Midtones").onCommit?.();
    });
    expect(rig.params()[qualified("midtone")]).toBe(0.5);
    expect(rig.commits).toEqual([]);
    act(() => {
      slider("Midtones").onChange(60.04);
      slider("Midtones").onCommit?.();
    });
    expect(rig.params()[qualified("midtone")]).toBe(0.6);
    act(() => slider("Detail").onChange(143.4));
    expect(rig.params()[qualified("detail")]).toBeCloseTo(0.43, 12);
  });
});

// The local laplacian's pass takes about a second to build the first time,
// which the first enable would wait for.
describe("building the passes ahead", () => {
  afterEach(() => void vi.useRealTimers());

  it("asks core to build them once Develop falls idle while the module is off", () => {
    vi.useFakeTimers();
    const { rig } = setup();
    expect(rig.warms()).toBe(0);
    act(() => void vi.advanceTimersByTime(2000));
    expect(rig.warms()).toBe(1);
  });

  it("asks again for the next photo, but not again for the same one", () => {
    vi.useFakeTimers();
    const { rig, slider } = setup();
    act(() => void vi.advanceTimersByTime(2000));
    act(() => slider("Highlights").onChange(50));
    act(() => void vi.advanceTimersByTime(2000));
    expect(rig.warms()).toBe(1);
    act(() => rig.openPhoto("photo-2"));
    act(() => void vi.advanceTimersByTime(2000));
    expect(rig.warms()).toBe(2);
  });

  it("doesn't ask while the module is on, since its passes are built", () => {
    vi.useFakeTimers();
    const { rig } = setup({ [qualified("on")]: true });
    act(() => void vi.advanceTimersByTime(2000));
    expect(rig.warms()).toBe(0);
  });

  it("drops the ask when the panel closes before Develop falls idle", () => {
    vi.useFakeTimers();
    const { rig, view } = setup();
    view.unmount();
    act(() => void vi.advanceTimersByTime(2000));
    expect(rig.warms()).toBe(0);
  });
});

describe("what a change writes", () => {
  // Paste Settings merges the copied keys over the target's, so a key the
  // source never wrote would keep the target's own value.
  const sparse = { [qualified("on")]: true, [qualified("mode")]: 0, [qualified("detail")]: 2 };
  const whole = (bag: Readonly<Record<string, unknown>>) => EDIT_KEYS.filter((key) => !(qualified(key) in bag));

  it("writes the whole edit when a slider moves", () => {
    const { rig, slider } = setup(sparse);
    act(() => slider("Coarseness").onChange(40));
    expect(whole(rig.params())).toEqual([]);
    expect(rig.params()).toMatchObject({ [qualified("contrast")]: 20, [qualified("detail")]: 2, [qualified("coarseness")]: 40 });
  });

  it("writes the whole edit when the switch, the mode or a preset changes", () => {
    for (const change of ["toggle", "mode", "preset"] as const) {
      const t = setup(sparse);
      act(() => {
        if (change === "toggle") fireEvent.click(t.toggle());
        else if (change === "mode") fireEvent.click(t.button("Laplacian"));
        else fireEvent.change(t.presets(), { target: { value: "clarity" } });
      });
      expect(whole(t.rig.params()), change).toEqual([]);
      cleanup();
      deactivate();
    }
  });
});
