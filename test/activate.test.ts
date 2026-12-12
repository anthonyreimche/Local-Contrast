import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import manifest from "../safelight.json";
import { PANEL_ID, activate, deactivate } from "../src/index";
import { DEFAULT_PARAMS } from "../src/model";
import { DRAW_KEYS, EDIT_KEYS, EXT_ID, STAGE_ID, qualified } from "../src/params";
import { fakeApi } from "./support/fake-api";

describe("activate", () => {
  it("registers the stage and a panel that also edits masks", () => {
    const rig = fakeApi();
    activate(rig.api);
    expect(rig.stages.map((s) => s.id)).toEqual([STAGE_ID]);
    expect(rig.panels.map((p) => p.id)).toEqual([PANEL_ID]);
    expect(rig.panels[0].mask?.owns).toEqual(EDIT_KEYS.map(qualified));
    deactivate();
  });

  it("declares the panel's switch on the on param, writing the whole edit with it", () => {
    const rig = fakeApi();
    activate(rig.api);
    const panelSwitch = rig.panels[0].switch;
    expect(panelSwitch?.param).toBe(qualified("on"));
    const written = panelSwitch?.patch?.(true, { [qualified("on")]: true, [qualified("detail")]: 2 });
    expect(Object.keys(written ?? {}).sort()).toEqual(EDIT_KEYS.map(qualified).sort());
    expect(written?.[qualified("on")]).toBe(true);
    expect(written?.[qualified("detail")]).toBe(2);
    deactivate();
  });

  // The stage works its draw counts out itself (derived uniforms, 3.2.9), and
  // the panel's switch is core's (3.2.10), and its text follows the app's
  // language (3.2.11).
  it("needs Safelight 3.2.11", () => {
    expect(manifest.minAppVersion).toBe("3.2.11");
  });

  it("names its contributions under the manifest's id", () => {
    expect(EXT_ID).toBe(manifest.id);
    expect(PANEL_ID.startsWith(`${manifest.id}.`)).toBe(true);
    expect(STAGE_ID.startsWith(`${manifest.id}.`)).toBe(true);
  });

  it("writes no draw counts into a pasted edit or a mask's, since the stage works them out", () => {
    const rig = fakeApi();
    activate(rig.api);
    rig.replace({ [qualified("on")]: true, [qualified("mode")]: 0, [qualified("coarseness")]: 20 });
    rig.setMasks([{ id: "m1", bag: { [qualified("on")]: true, [qualified("detail")]: 1 } }]);
    for (const key of DRAW_KEYS) {
      expect(rig.params()[qualified(key)]).toBeUndefined();
      expect(rig.maskBag("m1")?.[qualified(key)]).toBeUndefined();
    }
    deactivate();
  });

  it("resets the photo in one undo step", () => {
    const rig = fakeApi({ [qualified("on")]: true, [qualified("detail")]: 2 });
    activate(rig.api);
    rig.panels[0].onReset?.();
    expect(rig.params()[qualified("on")]).toBe(false);
    expect(rig.params()[qualified("detail")]).toBe(DEFAULT_PARAMS.detail);
    expect(rig.commits).toEqual(["Local Contrast reset"]);
    deactivate();
  });

  it("makes no undo step and writes nothing when reset on a photo it never touched", () => {
    const rig = fakeApi({ other: 1 });
    activate(rig.api);
    rig.panels[0].onReset?.();
    expect(rig.params()).toEqual({ other: 1 });
    expect(rig.commits).toEqual([]);
    deactivate();
  });

  it("makes no undo step when reset on a photo already at the defaults", () => {
    const rig = fakeApi({ [qualified("on")]: false, [qualified("detail")]: DEFAULT_PARAMS.detail, [qualified("llDraws")]: 0 });
    activate(rig.api);
    rig.panels[0].onReset?.();
    expect(rig.commits).toEqual([]);
    deactivate();
  });
});

describe("the README", () => {
  const readme = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "README.md"), "utf8");
  const paragraph = (heading: string) => readme.split(/\r?\n\s*\r?\n/).find((p) => p.startsWith(`**${heading}:**`)) ?? "";

  it("tells of a reset at the defaults under its own heading, not under copying", () => {
    expect(paragraph("Copying settings")).not.toBe("");
    expect(paragraph("Copying settings")).not.toMatch(/reset/i);
    expect(paragraph("Resetting")).toMatch(/already\s+at\s+the\s+defaults\s+makes\s+no\s+undo\s+step/);
  });
});
