// Local Contrast in the interface's language (Safelight 3.2.11, #326). Its
// text is keyed by the English: the panel reads it through api.i18n, and what
// it registers (the panel's title) Safelight translates under the same keys.
// Every locale file translates every key the extension shows.

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { activate, deactivate } from "../src/index";
import { LocalContrastPanel } from "../src/Panel";
import { qualified } from "../src/params";
import { React } from "../src/rt";
import manifest from "../safelight.json";
import { fakeApi } from "./support/fake-api";

const LOCALES = join(dirname(fileURLToPath(import.meta.url)), "..", "locales");
const locale = (code: string): Record<string, string> =>
  JSON.parse(readFileSync(join(LOCALES, `${code}.json`), "utf8"));
const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

afterEach(() => {
  cleanup();
  deactivate();
});

/** Every key the extension shows: what it registers, and what its panel asks
 *  for in each mode, in the dock and in a mask. */
function shownKeys(): Set<string> {
  const keys = new Set<string>([manifest.name]);
  for (const mode of [1, 0]) {
    for (const maskId of [undefined, "m1"]) {
      const rig = fakeApi({ [qualified("on")]: true, [qualified("mode")]: mode }, { maskId });
      activate(rig.api);
      for (const p of rig.panels) keys.add(p.title);
      render(<LocalContrastPanel />);
      cleanup();
      deactivate();
      for (const k of rig.asked) keys.add(k);
    }
  }
  return keys;
}

describe("Local Contrast in other languages", () => {
  it("declares the languages it ships, and needs the Safelight that reads them", () => {
    const files = readdirSync(LOCALES).map((f) => f.replace(/\.json$/, "")).sort();
    expect([...manifest.languages.available].sort()).toEqual(files);
    expect(manifest.minAppVersion).toBe("3.2.11");
  });

  it("translates every key it shows, in every language, with the same placeholders", () => {
    const keys = [...shownKeys()].sort();
    for (const code of manifest.languages.available) {
      const table = locale(code);
      expect(keys.filter((k) => !(k in table)), `${code} is missing`).toEqual([]);
      expect(Object.keys(table).filter((k) => !keys.includes(k)), `${code} has unused`).toEqual([]);
      for (const k of keys) expect(placeholders(table[k]), `${code} ${k}`).toEqual(placeholders(k));
    }
  });

  it("labels its panel, modes, sliders and presets in the language in use, and keeps Undo's step names in English", () => {
    const de = locale("de");
    const rig = fakeApi({ [qualified("on")]: true }, { language: "de", messages: de });
    activate(rig.api);
    const { container } = render(<LocalContrastPanel />);
    expect(container.querySelector("[data-panel]")?.getAttribute("data-panel")).toBe(de["Local Contrast"]);
    expect([...container.querySelectorAll("button")].map((b) => b.textContent)).toEqual([de.Laplacian, de.Bilateral]);
    const sliders = rig.sliders(container);
    expect(sliders.map((s) => s.label)).toEqual([de.Detail, de.Highlights, de.Shadows, de.Midtones]);
    const options = [...container.querySelectorAll("option")].map((o) => o.textContent);
    expect(options).toEqual([de.Presets, de.Clarity, de["HDR local tone mapping"]]);
    act(() => sliders[0].onChange(150));
    act(() => rig.sliders(container)[0].onCommit?.());
    expect(rig.commits).toEqual(["Local Contrast: detail"]);
  });
});
