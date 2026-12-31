// The processing stage: one pass per mode (glsl.ts), and the inline that moves
// each pixel's L* by the pass's result. darktable runs local contrast on Lab
// after the tone mapper and the tone curves, ahead of its colour tools, so the
// stage sits after the display tools, ahead of the display phase's colour
// tools, in linear Rec.709.

import { BL_GLSL, BL_HELPERS, INLINE_GLSL, INLINE_HELPERS, LL_GLSL, LL_HELPERS, REGION_GLSL } from "./glsl";
import { DEFAULT_PARAMS, MAX_DRAWS, RANGES } from "./model";
import { EDIT_KEYS, LABELS, MODE_NAMES, NUMERIC_KEYS, STAGE_ID, bagValue, drawsFor, uniformDisplay, type DrawKey, type EditKey } from "./params";
import type { ProcessingStageContribution, UniformDeclaration } from "./safelight";

/** Ahead of the display phase's colour tools at the default 100. */
export const PRIORITY = 90;

const isNumeric = (key: EditKey): key is (typeof NUMERIC_KEYS)[number] => (NUMERIC_KEYS as readonly string[]).includes(key);

const edit = (key: EditKey): UniformDeclaration => {
  const base = { key, default: bagValue(DEFAULT_PARAMS, key), label: LABELS[key] };
  if (key === "on") return { ...base, glslType: "bool" };
  if (key === "mode") return { ...base, glslType: "int", range: { min: 0, max: 1, step: 1 }, display: { options: [MODE_NAMES.bilateral, MODE_NAMES.laplacian] } };
  if (!isNumeric(key)) return { ...base, glslType: "float", range: { min: 0, max: 1 } };
  return { ...base, glslType: "float", range: { ...RANGES[key] }, display: uniformDisplay(key) };
};

const draws = (key: DrawKey): UniformDeclaration => ({ key, glslType: "int", default: 0, derived: true });

/** What each pass reads: changing one of these reruns that pass. */
export const LAPLACIAN_KEYS: readonly EditKey[] = ["detail", "highlights", "shadows", "midtone"];
export const BILATERAL_KEYS: readonly EditKey[] = ["detail", "coarseness", "contrast"];

export function localContrastStage(): ProcessingStageContribution {
  return {
    id: STAGE_ID,
    name: "Local Contrast",
    phase: "display-adjust",
    priority: PRIORITY,
    reads: "current",
    space: { encoding: "linear", primaries: "rec709" },
    glsl: INLINE_GLSL,
    helpers: INLINE_HELPERS,
    uniforms: [...EDIT_KEYS.map(edit), draws("llDraws"), draws("blDraws")],
    passes: [
      {
        channels: 4,
        glsl: LL_GLSL,
        helpers: LL_HELPERS,
        region: REGION_GLSL,
        iterations: { key: "llDraws", max: MAX_DRAWS },
        uniforms: LAPLACIAN_KEYS.map(edit),
      },
      {
        channels: 4,
        glsl: BL_GLSL,
        helpers: BL_HELPERS,
        region: REGION_GLSL,
        iterations: { key: "blDraws", max: MAX_DRAWS },
        uniforms: BILATERAL_KEYS.map(edit),
      },
    ],
    deriveUniforms: (values) => ({ ...drawsFor(values) }),
    dormantWhen: { llDraws: 0, blDraws: 0 },
    // Past the photo's edge, where another extension fills the frame, the copy
    // is lifted as the photo beside it is: how far depends on its brightness,
    // which the copy only got after the passes.
    edgeResult: { as: "offset" },
    mask: { maskable: true },
  };
}
