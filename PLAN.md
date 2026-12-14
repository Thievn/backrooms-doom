# LEVEL ZERO — plan

Living roadmap for the owner, Poppy, and Claude. This file is the shared picture of the game. Read it before changing systems. When you finish a chunk, check it off here in the same PR.

The game is a browser first-person shooter: Backrooms Level 0 built like a fast Doom-style arena. Photographed materials, billboard enemies, 2D weapon viewmodels. Original names and art only. Genre notes below are inspirations, not licenses to copy characters, maps, or audio.

## How to collaborate

- Keep this file current. If a system’s behavior changes, say so under Current build or Core systems.
- Check items off when they are actually in the build (`npm run build` succeeds and the feature is playable), not when they are only designed.
- Propose new levels, weapons, or manifest fields as a pull request. Don’t rewrite another person’s section without a note in the PR about what moved and why.
- New sprites go through `public/assets/manifest.json`. Don’t hardcode frame rectangles in gameplay code.
- Third-party art and audio stay CC0 or similarly permissive, with a line in `CREDITS.md` (name, license, source URL).

## Current build (v1)

Playable from the title screen through Level 0 and an optional descent into Level 1.

- [x] Title, pause, settings, credits, death, and win screens
- [x] Pointer-lock mouse look, WASD, sprint, crouch, fist, pistol, shotgun, rifle
- [x] Procedural Level 0 (mono-yellow halls) and Level 1 (red emergency floor)
- [x] Objective: keycards, then the stairwell. Score, time, and a saved best
- [x] Flashlight with a battery, sanity, armor, health, ammo, almond water
- [x] Three enemies with chase / attack / pain / death
- [x] Automap (Tab) of visited cells
- [x] Asset manifest for swapping PixelLab (or any) sprite sheets without code changes
- [x] Vite static build, no server required

Not in v1, on purpose: streaming infinite chunks, multiplayer, a real save of mid-run position, or the levels listed under Future levels.

## Core systems

### Procedural generator — `src/maze.js`

Grid of edge walls. A recursive maze is carved, then loops and rectangular rooms are punched in, including a lit start room. The border stays sealed. Placement is deterministic from a numeric seed:

- Exit is the farthest cell from the start.
- Keycards prefer distant dead ends.
- Shotgun and rifle are dropped along the path so a run can be finished on the pistol but gets easier if you explore.
- Lights are per cell: on, flicker, or off. Off-lights are clustered. Smilers spawn in those dark clusters.
- Pillars and a few cardboard boxes are cover, and they block movement.

`npm run verify` builds many seeds and checks that every cell is reachable, the exit and cards exist, and both guns are placed. If you change the generator, keep that script green.

Level specs (size, enemy counts, fog, colors) live in `src/balance.js` as `LEVELS`. Add a floor by adding a spec and a button that calls `Game.start` / `Game.descend`. Don’t bury numbers in `world.js`.

### Weapons — `src/balance.js`, `src/game.js`, manifest `weapons`

| Slot | Id | Notes |
| --- | --- | --- |
| V | `fist` | Melee, no ammo |
| 1 | `pistol` | Starts equipped. Shares the `bullets` pool with the rifle |
| 2 | `shotgun` | Found. Own `shells` pool. Reloads one shell at a time |
| 3 | `rifle` | Found. Automatic. Right mouse aims (tighter spread, slower walk) if the sheet has an `aim` animation |

Hitscan rays stop at walls (`castWall`). Damage, magazines, spread, and viewmodel offsets are in `WEAPONS`, not in the manifest, so a new sprite sheet does not retune combat.

### Enemies — `src/enemies.js`, manifest `enemies`

| Id | Role |
| --- | --- |
| `hound` | Fast melee. Windup, then a lunge. 8-direction sprites |
| `howler` | Keeps distance and screams (health + sanity) or claws if you close in |
| `smiler` | Hunts in the dark, nearly vanishes in light, flees a flashlight, and dies if the beam stays on it |

AI is a small state machine: wander, chase (hearing and line of sight), attack, pain, flee, dead. Pathing is grid BFS. Turn rate is limited so strafing matters. Gunshots alert enemies inside their hearing radius.

Balance numbers are `ENEMIES` in `src/balance.js`. Art frames are only in the manifest.

### Sanity, light, flashlight

`World.lightLevelAt` is the one darkness value. It feeds sanity drain, the smiler, and sprite opacity. Under a live lamp, sanity recovers. In a dead cluster it falls. At zero, health drains. Almond water is the restore.

The flashlight (F) spends battery, adds light in a cone, and is the counter to smilers. Battery cells are a pickup. The hum is synthesized from nearby lamps; it is not a music track.

### Pickups

Walk over them. Health, armor, bullets, shells, almond water, battery cells, keycards, and the two found weapons. Keycards are an inventory count, not colored doors. The stairwell lock checks the count.

### Asset manifest — `public/assets/manifest.json`

This is the contract for PixelLab (or any) replacement art. Gameplay code reads it. It does not slice sheets itself.

**Enemies.** One PNG grid per creature.

- `frameWidth` / `frameHeight` are the cell size in pixels.
- `columns` is how many cells across. Row 0 is the **top** of the image.
- Frame index = `row * columns + column`.
- `animations` names are `idle`, `walk`, `attack`, `pain`, `death`. Each has `fps` and `loop`.
- Single facing: `"frames": [0, 1, 2]`.
- Eight facings: `"perDirection"` is eight lists. Index 0 is the creature **facing the camera** (front). Then clockwise, 45° each: front, front-right, right, back-right, back, back-left, left, front-left.
- `"flipDirection"` is eight booleans. Use it when a five-angle sheet is mirrored for the left side. You do not have to draw all eight if you flip.
- `filter` is `"nearest"` (pixel art) or `"linear"`.
- `worldHeight` is the on-screen height in meters. Feet sit on the floor. Transparent pixels around the figure are fine; keep the feet at the bottom of the cell.
- `directions`: `1` or `8`. If `1`, direction is ignored and `frames` is used.

**Weapons.** Same grid, usually one row. Animations the game looks for: `idle`, `fire`, `reload`, and optional `aim`. `fire` should set `"next": "idle"` unless it loops. Viewmodel position and scale stay in `WEAPONS[].view` until we promote them into the manifest.

Drop the new PNG in `public/assets/sprites/…`, point `sheet` at it, and match `frameWidth`, `frameHeight`, and `columns`. No other code change if the animation names stay the same.

Textures are PBR maps listed under `materials` (color, normal, roughness, optional AO). Sounds are `audio` keys to `.ogg` files. Replacing a sound is a file swap plus the manifest path.

## Future levels

Suggested order: **Poolrooms**, then **Run For Your Life**. Both reuse the generator, the weapon loop, and the manifest. After those, Lights Out is a modifier more than a new map, then Warehouse and the Terror Hotel. The genre nods are later episodes, each a short level with one twist, still original names.

### The Poolrooms

- **Setting.** White tile, still water over the floor, a low ceiling, and a deep end that drops out of sight. Light comes from under the water as much as from above.
- **Unique mechanic.** Wading slows movement and sprint. The deep end is slower still and muffles footsteps. Almond water is useless here; the pickups are dry ground and flares.
- **Enemies.** Something that surfaces only in the deep end and is clumsy in the shallows. A second type that stays under and yanks if you stand still.
- **Nod.** The Backrooms poolrooms photos. Original creature, not a copied name.

### Run For Your Life

- **Setting.** One long red hallway that bends, with side closets that are not exits. The walls are too close and the lights are all the same.
- **Unique mechanic.** A chase. The level is a timer and a route, not a maze to clear. Closets break line of sight for a few seconds. Stopping is how you die.
- **Enemies.** One giant pursuer. It does not wander. It takes the shortest path and speeds up when it sees you. Small hazards in the hall are secondary.
- **Nod.** Backrooms Level Run For Your Life. The pursuer is ours; don’t import that level’s entity art.

### Lights Out

- **Setting.** The same yellow halls, but the ceiling lamps are dead. Entirely.
- **Unique mechanic.** You see by the flashlight and by muzzle flash. Firing shows the room and spends ammo and battery-equivalents of attention. Sanity crashes the moment the light is off.
- **Enemies.** Smilers, mostly. A hound you only meet because the shotgun lit the corridor.
- **Nod.** A house rule on Level 0, not a new license. Good as a modifier flag on the existing generator before it becomes its own floor.

### The Warehouse

- **Setting.** Level 1 as a concrete garage: pillars, sodium vapor, pallet racks, a loading door that is not the exit.
- **Unique mechanic.** Crates are real cover (they already block shots if we keep hitscan against props). Sodium pools are safe islands; the aisles between them are dark. A forklift lane is a fast straight with no cover.
- **Enemies.** Howlers on the catwalk line of sight. Hounds in the aisles. No smilers until the lights blow.
- **Nod.** Backrooms Level 1 warehouse photos. Use our concrete and cardboard textures, not a game’s warehouse pack.

### The Terror Hotel

- **Setting.** Carpet that isn’t yellow. Numbered doors. Halls that feel longer than the grid. A lobby you return to.
- **Unique mechanic.** Doors slam and become walls for a while, rewriting the route. The automap lies until you see the new wall. Room numbers are the breadcrumbs, not the keycards.
- **Enemies.** Something that only moves when a door slams (you hear it change rooms). A desk presence in the lobby that doesn’t chase until you run.
- **Nod.** Liminal hotel videos and Backrooms hotel levels. No borrowed hotel logos or mascots.

### Fog town

- **Setting.** A short street of wooden houses in white fog. Partway through, the same street returns in rust: same corners, rotten textures, red-brown fog.
- **Unique mechanic.** The shift is the puzzle. Doors that were open are gone. A radio (diegetic, not licensed music) stutters and then changes pitch when the rust layer is active.
- **Enemies.** Slow humanoid silhouettes in the white fog. Faster, closer versions after the shift. Melee only; guns are loud and they home on the shot.
- **Nod.** Inspired by Silent Hill’s fog and the otherworld shift. Original town, original creatures, original audio. No names, monsters, or tracks from that series.

### The repeating hall

- **Setting.** One apartment hallway, a corner, and a door that should leave.
- **Unique mechanic.** Each lap edits one thing: a picture, a stain, the length of the hall, a door that now opens the wrong way. The exit exists only on a lap that matches a rule the player can notice. Combat is rare; the weapon is there so the silence feels wrong.
- **Enemies.** At most one. It is not in the hall on lap one.
- **Nod.** Inspired by P.T.’s loop. We do not recreate that hallway, that ghost, or that radio line. Our loop, our tells.

### The pizzeria

- **Setting.** A closed restaurant and the hallway behind the dining room. Kitchen pass, prize counter, dark party rooms. Fluorescent light in front, work lights in back.
- **Unique mechanic.** Security cameras are pickups for vision, not weapons. Standing in a camera cone shows that room on a little monitor and the things in it know the camera is live. Power is a battery you move between the cameras and the doors.
- **Enemies.** Animatronic-style mascots (original animals, original names) that patrol a route and sprint when they see you or when the camera is on them. They don’t shoot. You mostly don’t either; the shotgun is a last resort that draws every route.
- **Nod.** Inspired by Five Nights at Freddy’s cameras and mascot robots. No existing characters, suits, or songs.

### The leak

- **Setting.** A wrecked research floor. Broken glass, one hallway of offices, a test chamber with a frame that shouldn’t be a door.
- **Unique mechanic.** Portals are hazards and shortcuts. A portal spits a creature and, if you go through, drops you in another wing with your ammo and a new angle of the same fight. Closing a portal is the objective, not killing everything.
- **Enemies.** Things that only exist on the far side and get stuck half-in the frame. One of them uses the portal to flank.
- **Nod.** Inspired by Half-Life’s resonance cascade and portal breaches. No crowbar-as-icon, no HEV suit, no headcrabs, no Black Mesa names. Our guns stay our guns.

### The keep

- **Setting.** A stone interior that is too big for the grid: a hall, a stair, a courtyard. Lava sits in pits that are the arena floors, not a skybox.
- **Unique mechanic.** Arenas. A gate closes, a wave starts, the gate opens when the wave is done. Lava is a kill volume and a light source. The rocket-or-shotgun decision is the whole combat puzzle: splash near lava is suicide.
- **Enemies.** A charger and a floating artillery creature, both original. They belong to the arena, not the Backrooms AI set, but they still use the sprite manifest.
- **Nod.** Inspired by Quake’s gothic tech and lava fights. No Quake monsters, weapons, or music.

### The dead mall

- **Setting.** A two-story mall with the stores gated. Dry fountain, tile, a food court. Light is the color of old neon and nothing is open.
- **Unique mechanic.** A vaporwave-styled muzak bed that is original (we compose or commission it; we do not drop in a known track). It cuts out in the service corridors, which is where the things are. The atrium is safe and boring, which makes you leave it.
- **Enemies.** Slow groups that come out of gated stores when the music dips. One security cart that patrols the loop.
- **Nod.** Dead-mall photography and the vaporwave look people paste on it. Original score, original store names, no real brand marks.

## Suggested order

1. Poolrooms — new movement constraint, same combat.
2. Run For Your Life — one pursuer, a different kind of level.
3. Lights Out — a rules flag on Level 0, then its own seed if it feels good.
4. Warehouse, then Terror Hotel.
5. Genre nods one at a time, starting with fog town or the repeating hall. Each nod is a PR with its own manifest entries and a `CREDITS.md` update if new files land.
