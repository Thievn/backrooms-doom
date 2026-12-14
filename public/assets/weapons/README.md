# Layered pixel gun viewmodels

First-person, Doom-style viewmodels (camera behind the hands, barrel pointing into the screen).
The art was made with an image model, cut down to a 64-color palette with hard 1-bit alpha, and split into
separately moving layers. Every layer PNG uses the same 256x192 canvas and the same origin, so stacking
the visible layers by `z` gives the idle pose exactly. Pixels hidden behind moving parts are filled in, so nothing
shows a hole when a part moves.

Nothing in the game reads these files yet. The live viewmodels still come from `assets/manifest.json`.

## Layout

```
weapons/
  manifest.json            drop-in entries in the same shape as manifest.json "weapons" (sheet, frameWidth, columns, animations, world)
  <gun>/
    rig.json               layers, pivots, axes, keyframed animations, events, baked-sheet info
    layers/<layer>.png     256x192 RGBA cutout layers (stack by z for the idle pose)
    sheets/<anim>.png      pre-baked fallback sheet per animation (256x192 frames, up to 8 columns)
    sheets/view.png        every animation in one sheet; frame indices are in weapons/manifest.json
    frames/idle.png, fire.png (+ a few key poses)
```

Guns: pistol, shotgun, rifle (fully layered); sawedoff, smg, nailgun, flare (body + flash layers only).

## rig.json

- `canvas`: 256x192. `anchor` (128,192): the bottom-center sits on the bottom edge of the view, behind the status bar.
- `crosshair`: the muzzle tip in canvas pixels. Line it up under the screen crosshair.
- `layers[]`: `name`, `file`, `z` (higher draws on top), `pivot`, `visible` (rest-pose visibility), optional `axis` (the direction the part travels).
- `animations.<name>`: `duration` (seconds), `loop`, `tracks`, `events`, `sheet` (baked fallback).
  - `tracks.root` moves every layer. Other tracks are named after layers.
  - Keys: `{ t, x, y, visible, ease }`. x/y are pixel offsets from the rest pose (+y is down). Interpolation is linear,
    or `ease: "out"` / `"in"` on the key it eases into. `visible` steps (it holds until the next key).
  - Every move is a straight translation. Moving toward the camera reads as moving down on screen (slide, charging handle, pump).
- Round offsets to whole pixels when drawing to keep the pixel grid crisp.
- The muzzle flash layers sit lowest in z, so the gun body overlaps the flash.

Animations:
- pistol: idle, fire (kick, slide snaps back and returns, hammer, 2-frame flash), reload (support hand drops away, mag drops out the grip, new mag comes up, hand returns, slide racks), raise
- shotgun: idle, fire (next: pump), pump (forend and support hand back and forward, shell ejects right), reload (one shell, 0.48 s; loop it per shell and then play pump), raise
- rifle: idle, fire, reload (support hand away, mag drops, new mag in, hand returns, charging handle pulled and released), raise
- rare guns: idle, fire, reload (dip out of view and back), raise

Durations match balance.js reload times (pistol 1.05 s, rifle 1.55 s, shotgun 0.48 s per shell, sawedoff 1.7 s, smg 1.35 s, nailgun 1.15 s, flare 1.25 s).

Note: the baked sheets already include the recoil kick and the muzzle flash. If you use them, turn off the code-side recoil and fx/muzzle.png so they don't double up.
