# LEVEL ZERO

A Backrooms Level 0 first-person shooter in the browser. Fast movement, billboard enemies, 2D weapon viewmodels, and a procedural yellow maze that changes every run. Level 1 is a darker floor under red emergency lights.

## Play

```bash
npm install
npm run dev
```

Open the URL Vite prints (usually `http://localhost:5173`). Click **Enter the halls**. You land in the break room. Walk up to a mannequin and press E to take a class, then press E at the door to start the run. Chrome and Firefox are the browsers this is built for.

The web build is single-player. Co-op is planned for a later Roblox Studio port, which is where the servers will live. See [PLAN.md](PLAN.md).

`npm run build` writes a static site to `dist/`. `npm run preview` serves that build. `npm run verify` checks that generated mazes stay connected.

## Controls

| Key | Action |
| --- | --- |
| Click | Capture the mouse |
| Mouse | Look |
| W A S D | Move |
| Shift | Sprint |
| C or Ctrl | Crouch |
| Left click | Fire |
| Right click | Aim (rifle and pistol, if the sprite has an aim frame) |
| R | Reload |
| F | Flashlight (uses battery) |
| V | Fist / back to your gun |
| 1–8 | Pistol, shotgun, rifle, then any rare gun you have found |
| Mouse wheel | Next / previous gun you are carrying |
| E | Use a mannequin, the break-room door, a loose wall panel, or a closet |
| Q | Class ability |
| Tab | Automap of where you have walked |
| Esc | Pause |
| \ or Alt+Enter | Fullscreen |

On a phone, touch controls turn on by themselves. Settings can force them On or Off. In portrait the game asks you to rotate. Tap to start. A faint circle at the lower left is the stick (push it far to sprint) until you put a thumb there, and dragging the right side looks around. Fire is the large button at the lower right, with Reload, Use, and Q around it. Q shows its cooldown. Light, Weapon, and Map sit in a short row above that cluster, and Pause is a small button at the top right. The status bar thins out on a short landscape screen so the hall stays the view. Use picks a class and opens doors. Pinch zoom is blocked. Low graphics is the lighter phone render scale.

Find the keycards, then step into the stairwell. From the win screen you can descend to Level 1. Sanity falls in the dark and when a howler screams. Almond water brings it back. Smilers live where the lamps are dead; hold the flashlight on one and it burns.

Settings (mouse sensitivity, invert look, field of view, master volume, effects, ambience, music, touch controls, graphics) are stored in the browser.

Hidden rooms change with the seed. A loose panel opens with E or a shot. A vent wants a crouch. A closet opens with E once you are holding a keycard (it does not spend the card). Death and the stairwell show how many secrets you found. Rare guns (sawed-off, auto shotgun, SMG, nail gun, flare gun) prefer those rooms and sometimes sit in the open. Enemies occasionally drop ammo.

Sound files live in `public/assets/sfx/` and are listed in `sfx.json`. Replacing a clip is a file swap. Looping beds and the low-sanity heartbeat are marked `"loop": true`.

Music lives in `public/assets/music/` and is listed in `music.json`. The title theme plays once. In the halls, exploration loops until a creature is chasing you, then the score crossfades to the chase. A chase that keeps going gets heavier. Losing them plays a short sting and fades back to exploration. The hum ducks a little under the chase. Music pauses with the game and when the tab is hidden. `window.__levelZero.forceMusic('chase')` switches the score by hand; `'auto'` gives it back to the chase rules.

A fixed layout is available for testing: `?seed=7&autostart=1`. Add `&debug=1` and the page exposes `window.__GAME` (`teleport`, `giveAll`, `hurt`, `killAll`, `win`, `god`).

## Deploy on Vercel

The project is a static Vite build. Import the repo in Vercel and leave the defaults (framework preset Vite, output `dist`). No `vercel.json` and no server. `npm run build` is the whole production step.

## Swap in PixelLab sprites

Art is loaded from [`public/assets/manifest.json`](public/assets/manifest.json). You can replace enemy and weapon sheets without editing gameplay code.

1. Export a PNG grid with equal cells and a transparent background.
2. Put it under `public/assets/sprites/`.
3. Point that creature or weapon’s `sheet` at the file.
4. Set `frameWidth`, `frameHeight`, and `columns` to the grid. Row 0 is the top of the image. Frame index is `row * columns + column`.
5. Keep the animation names the game already asks for.

Enemies use `idle`, `walk`, `attack`, `pain`, and `death`.

- One facing: `"frames": [0, 1, 2, 3]` plus `"fps"` and `"loop"`.
- Eight facings: `"perDirection"` is eight lists of frame indices. Index 0 is the sprite **facing the camera**. The rest go clockwise in 45° steps: front, front-right, right, back-right, back, back-left, left, front-left.
- If you only drew the right side, repeat those frames on the left and set `"flipDirection"` to eight booleans. `true` mirrors that direction.
- `filter` is `"nearest"` for pixel art or `"linear"` for painted frames.
- `worldHeight` is how tall the frame is in the world, in meters. Keep the feet at the bottom of each cell.

Weapons use one forward-facing sheet per gun. Animations: `idle`, `fire` (include the muzzle flash in the frames and `"next": "idle"`), `reload`, and `raise` for the switch-in. The viewmodel shows that whole frame, low and slightly right of center, so it does not cover the crosshair. There are no separate slide, pump, or magazine sprites.

`world` is the floor pickup image when it should not be the viewmodel sheet.

Drop the new PNG in `public/assets/sprites/weapons/`, point `sheet` at it, and match `frameWidth`, `frameHeight`, and `columns`. No gameplay edit if the animation names stay the same.

Damage, ammo, and enemy health are not in the manifest. A new sheet does not retune combat.

Example, one-direction walk and an eight-direction attack:

```json
{
  "sheet": "sprites/enemies/hound.png",
  "frameWidth": 96,
  "frameHeight": 74,
  "columns": 8,
  "filter": "nearest",
  "worldHeight": 1.62,
  "directions": 8,
  "animations": {
    "walk": {
      "fps": 10,
      "loop": true,
      "perDirection": [[0, 1], [2, 3], [4, 5], [6, 7], [8, 9], [6, 7], [4, 5], [2, 3]],
      "flipDirection": [false, false, false, false, false, true, true, true]
    },
    "death": { "fps": 8, "loop": false, "frames": [10, 11, 12] }
  }
}
```

The longer version of this contract, plus the roadmap for later floors, is in [PLAN.md](PLAN.md). Sources and licenses are in [CREDITS.md](CREDITS.md).
