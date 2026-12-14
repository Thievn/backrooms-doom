# Credits

Original game code in this repository is written for LEVEL ZERO. Third-party assets keep their own licenses. Everything below was used under a permissive or public-domain grant. CC0 does not require credit; it is listed anyway.

## Textures

All CC0 1.0, from [ambientCG](https://ambientcg.com).

| Use | Asset | Source |
| --- | --- | --- |
| Damp wallpaper | Wallpaper001C (1K JPG: color, normal, roughness) | https://ambientcg.com/view?id=Wallpaper001C |
| Carpet | Carpet016 | https://ambientcg.com/view?id=Carpet016 |
| Drop ceiling | OfficeCeiling001 | https://ambientcg.com/view?id=OfficeCeiling001 |
| Light housings and reader | Metal032 | https://ambientcg.com/view?id=Metal032 |
| Boxes and some pickups | Cardboard001 | https://ambientcg.com/view?id=Cardboard001 |
| Stairwell | Concrete034 | https://ambientcg.com/view?id=Concrete034 |

Walls are tinted in-game (mono-yellow on Level 0, dimmer on Level 1). The photographs are unchanged.

## Sprites

| Use | Author | License | Source |
| --- | --- | --- | --- |
| Fist viewmodel | Ragnar Random (drawn with Quaternius low-poly guns as reference) | CC0 | https://opengameart.org/content/fps-weapon-sprites |

The pistol, shotgun, rifle, and rare-gun viewmodels in `public/assets/weapons/` are layered pixel cutouts made for this project. The older CC0 sheets under `public/assets/sprites/weapons/` are no longer the first-person guns. The rifle sheet there is still Zenghost, CC0 (https://opengameart.org/content/armas-para-fps-baseados-em-sprites), and the pistol and shotgun sheets are still Ragnar Random, CC0.
| Hound (`hindring`) | Nmn | CC0 | https://opengameart.org/content/monster-mutant-for-fps-game |
| Howler (`bmonkey`) | Nmn | CC0 | https://opengameart.org/content/monster-close-combat-mutant-for-fps-game-using-sprites |
| Smiler | Ragnar Random (`demonario`), regraded in this project to a dark body and a bright face | CC0 | https://opengameart.org/content/fps-monster-enemies |

The muzzle flash and lamp glow are blurred from Ragnar Random’s shotgun muzzle, same CC0 pack.

The pistol and shotgun sheets are Ragnar Random’s forward-facing frames: idle, muzzle-flash shots, and a lowered pose used for reload and switching in. The rifle uses Zenghost’s three forward-facing frames. Rare guns reuse those sheets. Floor icons for the rare guns are a separate CC0 set.

| Rare-gun floor icons | Kay Lousberg, “2D Guns” | CC0 | https://opengameart.org/content/2d-guns |

The stick magazine used on reload is `magazine2.png` from that pack, graded to gray.

| Class faces and mannequins | knekko, “The Major Guy” (based on the CC0 character heads by the same author) | CC0 | https://opengameart.org/content/the-major-guy |

The six class sheets are hue variants of that face grid, packed into the 19-frame layout documented in PLAN.md. The mannequin outfits are the same sheet’s full-body sprite with the uniform recolored. Both are placeholders for PixelLab art.

Sheets in `public/assets/sprites/` are packed from those sources. The manifest describes the grid. See the README for the PixelLab swap format.

## Audio

| Use | Author | License | Source |
| --- | --- | --- | --- |
| Pistol, shotgun, and rifle shots | Tabasco; recordings by Vince Sevedge | CC0 | https://opengameart.org/content/gunshot-sounds |
| Creature voices (hound, howler, smiler, plus the player hurt/death takes derived from them) | Ogrebane | CC0 | https://opengameart.org/content/monster-sound-effects-pack |
| Doors, metal impacts, computer blips, slime | Kenney | CC0 | https://opengameart.org/content/sci-fi-sounds |

The fist swing (`public/assets/audio/melee.ogg`) is a short edit of Kenney’s impact, still CC0. The other Kenney, Ogrebane, and Tabasco clips were replaced by the files below.

## Sound effects (ElevenLabs)

Sound effects generated with ElevenLabs for Thievn. These are the files in `public/assets/sfx/`, indexed by `sfx.json` (each entry has a file name, a description, and a loop flag). The break room, Level 0, and Level 1 beds loop. So does the low-sanity heartbeat.

The faint draft near a vent is synthesized noise in the audio engine. It is not one of the ElevenLabs files.

## Music (ElevenLabs)

Music generated with ElevenLabs Music for Thievn. These are the files in `public/assets/music/`, indexed by `music.json` (each entry has a file name, a loop flag, and its intended use): a low-key exploration loop, a chase loop, a heavier long-chase loop, an optional title theme, and an optional escaped sting.

## Fonts

| Font | License | Source |
| --- | --- | --- |
| Special Elite | SIL Open Font License | https://fonts.google.com/specimen/Special+Elite |
| Share Tech Mono | SIL Open Font License | https://fonts.google.com/specimen/Share+Tech+Mono |

Shipped via the `@fontsource/special-elite` and `@fontsource/share-tech-mono` packages.
