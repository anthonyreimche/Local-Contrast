// The local laplacian's pass takes about a second to build the first time,
// which the first enable would wait for. The ask is made from activate, not
// from the panel, since core leaves the panel out while the module is off.

import { afterEach, describe, expect, it, vi } from "vitest";
import { activate, deactivate } from "../src/index";
import { qualified } from "../src/params";
import { fakeApi } from "./support/fake-api";

function setup(params: Record<string, unknown> = {}) {
  const rig = fakeApi(params);
  activate(rig.api);
  return rig;
}

afterEach(() => {
  deactivate();
  vi.useRealTimers();
});

describe("building the passes ahead", () => {
  it("asks core to build them once Develop falls idle while the module is off, with no panel drawn", () => {
    vi.useFakeTimers();
    const rig = setup();
    expect(rig.warms()).toBe(0);
    vi.advanceTimersByTime(2000);
    expect(rig.warms()).toBe(1);
  });

  it("asks again for the next photo, but not again for the same one", () => {
    vi.useFakeTimers();
    const rig = setup();
    vi.advanceTimersByTime(2000);
    rig.replace({ [qualified("highlights")]: 0.7 });
    vi.advanceTimersByTime(2000);
    expect(rig.warms()).toBe(1);
    rig.openPhoto("photo-2");
    vi.advanceTimersByTime(2000);
    expect(rig.warms()).toBe(2);
  });

  it("doesn't ask while the module is on, since its passes are built", () => {
    vi.useFakeTimers();
    const rig = setup({ [qualified("on")]: true });
    vi.advanceTimersByTime(2000);
    expect(rig.warms()).toBe(0);
  });

  it("asks when the module is switched off", () => {
    vi.useFakeTimers();
    const rig = setup({ [qualified("on")]: true });
    rig.replace({ [qualified("on")]: false });
    vi.advanceTimersByTime(2000);
    expect(rig.warms()).toBe(1);
  });

  it("drops the ask when the extension is deactivated before Develop falls idle", () => {
    vi.useFakeTimers();
    const rig = setup();
    deactivate();
    vi.advanceTimersByTime(2000);
    expect(rig.warms()).toBe(0);
  });
});
