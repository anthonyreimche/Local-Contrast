# Local Contrast for Safelight

A [Safelight](https://github.com/anthonyreimche/SafeLight) extension that ports
the *local contrast* module of an open source raw editor (see Credits): more or
less local contrast and tonal compression on the lightness L\*, with colour
left as it was. It has the module's two filters: a **local laplacian** (the
default), which works on detail of every size and keeps edges free of halos,
and the older, faster **bilateral grid**.

![Local Contrast is switched on and Detail is raised, and the waves, the moss and the edges of the rocks stand out.](media/clip-detail.webp)

## The controls

- **Enabled**: the module's switch. Off by default, since the defaults
  already change the photo (detail 125 %, highlights and shadows 50 %).
  Moving a slider or changing the mode switches it on; double-clicking a
  slider to reset it doesn't, and a slider already at its default makes no
  undo step.
- **Laplacian** / **Bilateral**: the filter, a local laplacian or a bilateral
  grid. Each keeps its own sliders, so switching back and forth restores them.
- **Detail** (0 % to 500 %, default 125 %): 100 % leaves the photo alone,
  higher boosts local contrast, lower smooths it, down to a flat 0 %.
- Local laplacian:
  - **Highlights** and **Shadows** (0 % to 200 %, default 50 %): the contrast
    of tones far brighter or darker than their surroundings. Below 100 % they
    are compressed, which gives the HDR look; 100 % leaves them.
  - **Midtones** (0.1 % to 100 %, default 50 %): the midtone range, what
    counts as midtones. Lower compresses more of the tonal range (stronger
    dynamic range compression); higher gives detail a stronger boost.
- Bilateral grid:
  - **Coarseness** (3 to 100 px, default 50): the size of the detail it
    works on, in pixels of the full photo.
  - **Contrast** (1 to 100, default 20): the L\* difference that counts as an
    edge, not overall contrast. Lower values cost more to render (see below),
    down to 2: 1 renders exactly as 2.
- **Presets**: *Clarity* and *HDR local tone mapping*, the module's own.

**In masks:** add Local Contrast to a mask from the Masking panel's Adjust tab
to apply it inside that mask only.

**Copying settings:** every change saves the whole edit, so Copy and Paste
Settings carry the whole look. An edit made with version 1.0.3 or earlier may
hold only the values that were changed; change any control once before
copying it, or a paste keeps the target photo's own values for the rest.

**In filled corners:** when Fill Edges fills the corners a straighten leaves
empty, they are lifted as the photo beside them is, so no line shows along the
photo's edge (Safelight 3.3.1 or newer).

**Resetting:** resetting the panel on a photo already at the defaults makes
no undo step.

Each slider and filter explains itself in a tooltip.

## Languages

From 1.2.0, on Safelight 3.2.11 or newer, the panel follows Safelight's language: English, French, German, Simplified Chinese and Traditional Chinese. The translations are in `locales/`, keyed by the English text. Undo's step names stay in English, because they are saved with the edit.

## The math

Faithful to the original module and its local laplacian and bilateral grid
filters (the files and revision are under Credits). It converts the image to
Lab, filters L\* and keeps a\* and b\*.

- **Local laplacian:** six copies of L\* go through a remapping curve, one
  for each of six reference levels: detail near the level is boosted or cut
  by **Detail** inside the midtone range (**Midtones**), and tones beyond it are scaled
  by **Highlights** and **Shadows**. The output is rebuilt from a Laplacian
  pyramid in which each texel takes the detail of the two copies whose levels
  bracket its own brightness. The pyramid runs down to a few pixels, padded
  by replication, so every octave of the photo is treated the same.
- **Bilateral grid:** L\* is splatted into a grid over space and L\*, blurred,
  and the grid's slope along L\* is added back, scaled by **Detail**.
  **Coarseness** follows the render size, as the original scales it with its
  zoom.

### How it maps onto Safelight

The original runs on display-referred data, after its tone mapper
and tone curves and before its colour modules, so the stage sits after
Safelight's display tools, ahead of the display phase's colour tools, in
linear Rec.709. It reads the image as edited up to it.

Each filter is a GPU pass of 4-channel draws (Safelight 3.2.3) that keeps its
intermediates in the pass's own target. The local laplacian keeps a window of
each pyramid level, the part that isn't constant padding, as differences
small enough for half floats; the bilateral grid is gathered rather than
splatted. No draw reads more than 30 texels per pixel, and each draws only
the part of the target it changes. `docs/SPEC.md` has the details.

Differences from the original to be aware of:

- The passes store half floats: L\* lands within a few hundredths of
  the original's (see below), where the original's float32 is exact.
- Zoomed in, the original's editing view filters only the visible part,
  replicated at its edges; Safelight always filters the whole photo, so there
  is no seam.
- Where the original's bilateral grid would outgrow the GPU target (a
  coarseness of a few pixels at a small render, together with a low
  contrast), the grid is made coarser until it fits. At full size and
  Safelight's default render size this needs a coarseness of about 3 px or
  less.
- A frame under about 64 pixels on its short side (a tiny thumbnail) is left
  unchanged.
- Every slider change reruns the pass, as does any edit before it in the
  pipeline. Each pass is given enough draws for the largest frame its
  settings allow (28 for the local laplacian; 29 for the bilateral grid at its
  defaults, more as Coarseness rises or Contrast falls, up to 302 at
  Coarseness 100 and Contrast 1), and the draws a frame doesn't need cover
  no pixels. These are the counts the passes are given, not draw counts
  measured on a GPU. At the defaults the local laplacian runs 20 draws at Safelight's
  4096-pixel render, and the bilateral grid 17 there and 25 at full size on a
  6000-pixel photo; on an RTX 4070 Ti a change costs about 7 ms and 3 ms. A
  slow GPU takes several times as long.
- The bilateral grid's cost grows as **Contrast** falls, since each step down
  adds bins along L\*: at the 4096-pixel render it runs 66 draws at
  Contrast 3 and 94 at Contrast 2. It stops there: the grid holds at most 50
  bins along L\*, as the original's does, so Contrast 1 costs and renders
  exactly as Contrast 2.
- The local laplacian's GPU pass takes about a second to build the first
  time on the test rig. While the panel is open with the module off, it asks
  Safelight (3.2.4 or later) to build the pass in the background once Develop
  is idle, so switching it on needn't wait for the build.
- Needs float render targets, as most GPUs have.

### Tests

```bash
npm install
npm run check      # typecheck, build, then the unit tests
npm run test:gpu   # the stage on Safelight's real renderer (needs a SafeLight checkout)
```

The unit tests hold `test/reference/dtref.ts`, a float32 transcription of the
module, to the reference build's own output (`test/reference/darktable.json`,
L\* within 10⁻³), and `test/reference/gpumodel.ts`, the passes' arithmetic in
TypeScript, to that transcription (within 2·10⁻⁴ L\* with float32 storage).
They also pin the schedule, each draw's texel reads, the stage's contract and
the panel. The GPU spec renders a 320 × 200 scene through the real renderer
and compares it with the transcription.

Against the original itself (the nightly build under Credits), on the
reference rig's 256 × 192 chart (12 cases over both filters, the presets and
the sliders' ranges): ΔE2000 at most 0.013 on the patches, 0.01 at the 99th
percentile of pixels and 0.02 at the worst, mean difference at most 0.001 EV
over every region. On a 1536 × 1024 photo (6 cases): ΔE2000 within 0.014 at
the 99th percentile and 0.04 at the worst pixel, L\* within 0.019 and 0.05.

## Credits

A port of [darktable](https://www.darktable.org/)'s *local contrast* module:
`src/iop/bilat.c` (params version 3) with `src/common/locallaplacian.c` and
`src/common/bilateral.c` at darktable master 7d7dac363d, the same module as
in darktable 5.6. Copyright (C) 2012-2026 darktable developers (bilat.c
2012-2023, locallaplacian.c 2016-2026, bilateral.c 2012-2026),
GPL-3.0-or-later. The comparison above is against the darktable 5.7.0+1894
nightly's `darktable-cli`.

## Licence

GPL-3.0-or-later, as the code it ports (see Credits).
