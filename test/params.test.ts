// The bag contract: the edit under the stage's qualified keys, darktable's
// mode enum, and the draw counts the stage works out from it.

import { describe, expect, it } from "vitest";
import { DEFAULT_PARAMS, LL_DRAWS, bilateralDraws, type Params } from "../src/model";
import { EDIT_KEYS, STAGE_ID, bagPatch, bagValue, drawsFor, qualified, readParams, resetPatch, sameEdit } from "../src/params";

describe("the bag", () => {
  it("keys every value under the stage", () => {
    expect(qualified("detail")).toBe(`${STAGE_ID}.detail`);
    expect(Object.keys(resetPatch()).sort()).toEqual(EDIT_KEYS.map(qualified).sort());
  });

  it("reads darktable's defaults from an empty bag, switched off", () => {
    expect(readParams({})).toEqual(DEFAULT_PARAMS);
    expect(DEFAULT_PARAMS).toMatchObject({ on: false, mode: "laplacian", detail: 0.25, highlights: 0.5, shadows: 0.5, midtone: 0.5, coarseness: 50, contrast: 20 });
  });

  it("keeps the mode as darktable's enum: 1 the local laplacian, 0 the bilateral grid", () => {
    expect(bagPatch({ ...DEFAULT_PARAMS, mode: "bilateral" })[qualified("mode")]).toBe(0);
    expect(bagPatch(DEFAULT_PARAMS)[qualified("mode")]).toBe(1);
    expect(readParams({ [qualified("mode")]: 0 }).mode).toBe("bilateral");
  });

  it("clamps values to the sliders' limits and ignores ones that aren't numbers", () => {
    const p = readParams({ [qualified("detail")]: 9, [qualified("midtone")]: 0, [qualified("coarseness")]: "x", [qualified("on")]: 1 });
    expect(p).toMatchObject({ detail: 4, midtone: 0.001, coarseness: 50, on: true });
  });

  it("draws nothing while off, and only the mode in use while on, from the stage's uniform values", () => {
    const values = (p: Params) => Object.fromEntries(EDIT_KEYS.map((k) => [k, bagValue(p, k)]));
    expect(drawsFor(values(DEFAULT_PARAMS))).toEqual({ llDraws: 0, blDraws: 0 });
    expect(drawsFor(values({ ...DEFAULT_PARAMS, on: true }))).toEqual({ llDraws: LL_DRAWS, blDraws: 0 });
    const bl = { ...DEFAULT_PARAMS, on: true, mode: "bilateral" as const, coarseness: 30, contrast: 5 };
    expect(drawsFor(values(bl))).toEqual({ llDraws: 0, blDraws: bilateralDraws(30, 5) });
    expect(drawsFor({ ...values(bl), coarseness: 900 })).toEqual({ llDraws: 0, blDraws: bilateralDraws(100, 5) });
  });

  it("compares edits as the bag holds them", () => {
    expect(sameEdit(readParams({}), DEFAULT_PARAMS)).toBe(true);
    expect(sameEdit({ ...DEFAULT_PARAMS, detail: 1 }, DEFAULT_PARAMS)).toBe(false);
    expect(sameEdit({ ...DEFAULT_PARAMS, mode: "bilateral" }, DEFAULT_PARAMS)).toBe(false);
  });

  it("writes the edit and nothing the stage works out", () => {
    expect(Object.keys(bagPatch({ ...DEFAULT_PARAMS, on: true, mode: "bilateral" })).sort()).toEqual(EDIT_KEYS.map(qualified).sort());
  });
});
