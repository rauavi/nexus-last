# NEXUS: The Last Signal

A third-person sci-fi action game that runs in the browser, built with React, Three.js and React Three Fiber.

> Year 2189. The colony of Meridian-4 went silent 41 days ago. Nine hours ago, something in its capital began to transmit.

**Status: v1.0 — all 8 phases are done.** Phase 8 made it deployable on Netlify (see [Deploying to Netlify](#deploying-to-netlify)). You get the menu, intro, settings and saving, and the full playable city with collisions. You control an animated armoured operative from a third-person camera, carrying the ARC-9 energy rifle, with a controls tutorial and touch controls. Scout Drones, Guardian Units and a Heavy Sentinel patrol, spot you, chase and fight back. Since Phase 5 it's a campaign: four missions with ordered objectives, energy cores, an access key, terminals, a locked door, an uplink defence, data-log collectibles, checkpoints, score and XP, mission rewards, and mission complete / failed screens. Phase 6 added a rotating minimap, HUD feedback (score pop-ups, damage trails, shield-break cue), rebindable keys, interface settings, enemy movement sounds and combat music, and confirm prompts. Phase 7 made it lighter: no rendering while paused, fewer draw calls and lights, faster collision checks, a memory-leak fix, live graphics-preset changes and an automatic Performance mode fallback. See the [roadmap](#roadmap) for what each phase added.

---

## Quick start

Requires Node.js 20.19 or newer (22 LTS recommended; `.nvmrc` pins 22).

```bash
npm install
npm run dev       # development server at http://localhost:5173
npm run build     # production build → dist/
npm run check     # build + verify dist/ is complete and has no local paths
npm run preview   # serve the production build at http://localhost:4173
```

**Controls (desktop):** WASD / arrows move · mouse looks · left click fires · right click aims · Shift sprints · Space jumps · R reloads · E uses · C toggles survey view · M opens the tactical map · Esc pauses · F3 shows FPS. Keys can be rebound in **Controls**.
**Controls (touch):** left side of the screen moves (push to the edge to sprint), right side looks, plus FIRE / AIM / JUMP / RELOAD / USE buttons. Play in landscape.

---

## Tech stack

| Package | Why it's here |
|---|---|
| `react`, `react-dom` | UI components and screen flow |
| `three` | The WebGL 3D engine |
| `@react-three/fiber` | Lets you write Three.js scenes as React components |
| `@react-three/drei` | Ready-made helpers (reflective floor, performance monitor) |
| `@react-three/postprocessing` | Bloom and vignette effects |
| `zustand` | Small global store for game state, with localStorage persistence |
| `lucide-react` | Interface icons |
| `vite` | Dev server and production bundler |

**Left out on purpose:**
- **Howler.js:** all audio is synthesised live with the Web Audio API, so there are no files to load and no licensing to track. If recorded audio is added later, Howler can sit behind the same `AudioSystem` API.
- **GSAP:** CSS animations cover the menu and intro so far. GSAP can be added if a later cinematic needs it.
- **Physics engine:** the level is axis-aligned boxes in a city grid, and the player only needs move-and-slide, gravity and rays. A ~200-line `CollisionSystem` plus `CharacterMotor` covers that, with less code to download and debug than Rapier or Cannon.
- **Character model files (GLTF):** the operative is built from primitives in code (`buildOperative.js`) and animated procedurally, so there are no licence questions and nothing to load. A rigged GLTF can replace it later behind the same animator inputs.

---

## Project structure

```
nexus-game/
├── .github/workflows/         build.yml: GitHub build check on every push
├── public/                    static files copied as-is (favicon, web app manifest)
├── scripts/                   check-dist.mjs: pre-deploy check of the build
├── src/
│   ├── components/
│   │   ├── GameCanvas/        menu canvas + camera rig; game canvas, game screen, map view, MissionDirector
│   │   ├── Player/            operative model (buildOperative), animator, PlayerController
│   │   ├── Environment/       reusable pieces: buildings, signal tower, signs, holograms, props
│   │   ├── World/             the playable level: ground, structures, landmarks, atmosphere, training drones, pickups
│   │   ├── Effects/           GPU particles, environment map, weapon effects (tracers, flash, sparks, explosions)
│   │   ├── Menus/             boot, main menu, panels, dialogs, deploy, pause, crash screen
│   │   ├── Intro/             cinematic intro + typewriter + operative emblem
│   │   ├── HUD/               game HUD, minimap, mission HUD (tracker, prompt, waypoint), result screens, tutorial, touch controls
│   │   ├── Enemies/           enemy models (enemyModels), EnemyManager, enemy projectiles
│   ├── systems/               non-visual logic: Audio, Collision, Input, CharacterMotor, Weapon,
│   │                          CombatSystem, EnemyAI, projectiles, pickups, MissionSystem,
│   │                          InteractionSystem, effectsBus, world, playerState
│   ├── store/                 Zustand stores: game, player, mission (session); settings, progress (saved)
│   ├── config/                graphics presets
│   ├── data/                  missions, level layout, enemy stats (content, not code)
│   ├── hooks/                 React hooks bridging stores ↔ systems
│   ├── utils/                 RNG, procedural textures, device checks, storage, fullscreen
│   ├── styles/                design tokens + per-area CSS
│   ├── App.jsx                screen router over a persistent 3D canvas
│   └── main.jsx               entry point
├── netlify.toml               build + SPA fallback + cache and security headers
├── CHANGELOG.md               what each phase added
└── vite.config.js
```

**Rules the codebase follows**
- Game logic (systems, stores, data) never imports UI components.
- Content (missions, graphics presets) lives in data files, not inside components.
- Anything created by hand (textures, geometries) gets disposed when its component unmounts.

---

## Architecture

```
               ┌──────────── Zustand stores ────────────┐
               │ useGameStore     (screen, panel, camera)│  session only
               │ useSettingsStore (quality, volumes…)    │  → localStorage
               │ useProgressStore (missions, high score) │  → localStorage
               └───────▲───────────────▲─────────────────┘
                       │ read/write    │ read
   ┌───────────────────┴───┐   ┌───────┴──────────────────────┐
   │ HTML UI layer (React) │   │ 3D layer (R3F <Canvas>)       │
   │ Boot / Menu / Intro / │   │ CityScene + CameraRig         │
   │ Deploy / Panels / HUD │   │ (stays mounted across screens)│
   └───────────┬───────────┘   └──────────────────────────────┘
               │ calls
        ┌──────▼──────┐
        │ AudioSystem │  Web Audio graph: music bus + sfx bus → master
        └─────────────┘
```

- **One canvas, many screens.** `App.jsx` keeps the 3D canvas mounted the whole time and swaps only the HTML overlay, so the city never reloads between the menu, intro and deploy screens.
- **The camera is data-driven.** `CameraRig` has named "shots" (`boot`, `menu`, `intro`, `deploy`). The intro changes the shot through the store, which is how the city reveal is timed.
- **Settings change the scene immediately.** The canvas reads the graphics preset from the store, so switching Low/Medium/High rebuilds the city at the new density with no reload.

---

## Roadmap

| Phase | Scope | Status |
|---|---|---|
| 1 Foundation | Vite + React setup, architecture, design system, main menu, intro, settings, saving | ✅ Done |
| 2 3D World | Playable city layout (streets, facility, corridors, extraction), collision system, gameplay lighting, atmosphere, survey mode | ✅ Done |
| 3 Player | Procedural animated operative, third-person camera with collision, ARC-9 hitscan shooting with ammo/reload/effects, health/shield/death, training drones, touch controls, controls tutorial | ✅ Done |
| 4 Combat | Enemy AI state machine (patrol → alert → chase → attack → search), Scout Drone / Guardian / Heavy Sentinel, line of sight, projectiles and splash, melee and shockwave attacks, weak points, damage arrows, health/ammo pickups | ✅ Done |
| 5 Gameplay | MissionSystem with ordered objectives for all 4 missions, interaction (E / USE), energy cores, access key, terminals, doors, uplink wave, data logs, checkpoints, score/XP/rewards, mission complete & failed screens, energy pickups | ✅ Done |
| 6 UI & Experience | Minimap with enemy/objective markers, HUD feedback animations, key rebinding, interface settings (minimap, camera shake), pause confirms, result count-up and failure tips, enemy footsteps / drone hum / combat music / heartbeat / shield-break SFX | ✅ Done |
| 7 Optimisation | Paused-render stop, mesh merging, light budget per preset, view-distance/fog per preset, far-enemy AI throttling, allocation-free hot paths, faster collision raycasts, memory-leak fix, live preset switching, auto Performance mode, keyboard/touch/phone testing | ✅ Done |
| 8 Deployment | Netlify config (Node 22, SPA fallback, cache + security headers), web app manifest, link-preview meta, crash screen, graphics-reset recovery, `npm run check` pre-deploy script, GitHub Actions build check, deployment and GitHub docs | ✅ Done |

---

## 3D asset strategy

1. **Procedural first.** Buildings, facades, signs, holograms, particles and the signal tower are all generated in code (`utils/textures.js`, `components/Environment`). Nothing needs downloading and nothing can "fail to load".
2. **Original procedural characters.** The operative and the three enemy types are built from primitives with code-driven animation (walk cycles, recoil, hover bob, stomps). Every animation listed in the spec then exists with no licensing risk.
3. **Optional GLB upgrades later.** If you want detailed models, CC0 sources such as Quaternius and Kenney work well. Download them into `public/models/`, list each one in a credits table here, and wrap every model in a fallback so a failed load drops back to the procedural version.

---

## Visual direction

- **Palette:** void navy `#04060d`, cyan `#3df2ff`, electric blue `#2b7bff`, violet `#9b5cff`, controlled orange `#ff8a3d`, silver `#c9d3e0`. These are defined once in `src/styles/tokens.css`.
- **Type:** *Syncopate* (wide display) for titles and *Chakra Petch* (technical, angular) for the UI.
- **Shapes:** chamfered corners (`clip-path`), corner brackets, thin hairlines, and glass panels with a backdrop blur.
- **Lighting:** a dark scene where emissive materials and bloom provide most of the light. A few coloured point lights add local pools of neon, and fog gives depth.
- **Motion:** slow, weighted camera drift; snappy UI (160–320 ms) with an ease-out curve; occasional glitch accents. It respects `prefers-reduced-motion`.

---

## Performance strategy

| Technique | Where |
|---|---|
| Instanced meshes: one draw call per building variant, wall style or prop type | `InstancedBoxes.jsx` |
| Spatial-hash collision grid: each query checks only nearby boxes | `CollisionSystem.js` |
| One shadow-casting light, on High only. Light pools are faked with additive decals | `WorldScene.jsx`, `Landmarks.jsx` |
| Only one WebGL scene at a time: the menu canvas unmounts in-game | `App.jsx` |
| GPU-animated particles: the CPU uploads positions once | `AtmosphereParticles.jsx` |
| Emissive + bloom instead of many real lights (5 lights total) | `CityScene.jsx` |
| Graphics presets: DPR cap, bloom, particle count, city density, reflections | `config/graphics.js` |
| Adaptive resolution with drei `PerformanceMonitor` | `BackgroundCanvas.jsx` |
| Performance Mode override | Settings → Graphics |
| Seeded procedural generation (deterministic, no asset downloads) | `utils/random.js` |
| Enemy parts baked with `mergeGeometries` + vertex colours: ~7 draw calls per enemy instead of ~30 | `enemyModels.js` |
| Enemies hidden beyond 80–120 m (lost in fog anyway); AI perception throttled to 4–8 checks/s | `enemyModels.js`, `EnemyAI.js` |
| Pooled projectiles (one instanced mesh), pickups, flashes and shockwave rings | `EnemyProjectiles.jsx`, `Pickups.jsx`, `WeaponEffects.jsx` |
| Explicit disposal of canvas textures | every component that creates one |
| Separate vendor chunks for long-term caching | `vite.config.js` |
| No rendering while paused (`frameloop="demand"`); HUD and minimap loops skip while paused | `GameCanvas.jsx`, `GameHUD.jsx`, `Minimap.jsx` |
| Operative's static parts merged per material (60 → 44 meshes) | `buildOperative.js` |
| Light budget per preset: Low / Performance mode keep 2 landmark lights instead of 5 | `config/graphics.js`, `WorldScene.jsx` |
| Fog and camera view distance per preset (Low 230 m, Medium 420 m, High 600 m); the tactical map extends it while open | `config/graphics.js`, `MapView.jsx` |
| Unaware enemies beyond 90 m think every 4th frame | `EnemyManager.jsx` |
| Allocation-free per-frame code: reused vectors/results in input, motor, AI; shared `NOT_BOUNDARY` filter | `InputSystem.js`, `CharacterMotor.js`, `EnemyAI.js` |
| Raycasts walk only the grid cells they cross, nearest first (~2× faster, identical results on 20,000 test rays) | `CollisionSystem.js` |
| Preset changes apply live, without rebuilding the 3D scene or restarting the mission (anti-aliasing and shadows apply from the next mission) | `GameCanvas.jsx` |
| If the frame rate stays low after resolution has dropped, Performance mode switches on for the session, with a notice | `GameCanvas.jsx` |

Defaults: touch devices start on **Low**, desktops on **Medium**. **High** adds a reflective wet street that renders the scene twice, so it is opt-in.

### Phase 7 measurements

Measured in the dev build in the built-in browser pane at the same spots before and after. Figures are indicative and vary by machine.

| Measure | Before | After |
|---|---|---|
| Frames drawn while paused (3 s) | full rate | 0 |
| Memory allocated while paused | 3.4 MB/s | 0.45 MB/s |
| Draw calls at spawn | 328 | 307 |
| Draw calls walking the avenue | 241 | 212 |
| Collision raycast | 1.89 µs | 0.90 µs |
| GL geometries / textures after 5 enter–leave cycles | grew | constant (211 / 61) |

**Memory leak fixed:** the shared combat object kept a reference to the last player, which kept the whole previous 3D scene alive. It's now cleared when you leave a mission. Event listeners return to 0 in the menu.

**Debug flag:** add `?perf` to the URL (for example the production preview at `http://localhost:4173/?perf`) to expose `window.nexusGL`, `window.nexusScene` and `window.nexusGame` in the browser console for profiling.

---

## How it works (beginner notes)

### Three.js in one paragraph
Three.js draws 3D graphics with WebGL. A **scene** holds objects. A **mesh** is a *geometry* (the shape) plus a *material* (how its surface reacts to light). A **camera** decides the viewpoint, and the **renderer** draws the scene from the camera roughly 60 times a second.

### React Three Fiber
R3F lets you write that scene as JSX. `<mesh><boxGeometry args={[1,1,1]} /><meshStandardMaterial color="red" /></mesh>` creates `new THREE.Mesh(new THREE.BoxGeometry(1,1,1), new THREE.MeshStandardMaterial({color:'red'}))`. Inside components, `useFrame((state, delta) => …)` runs every frame. That's where animation happens: rotate something by `speed * delta` so it moves at the same speed at 30 or 144 FPS.

### The city
`CityBlocks.jsx` walks down both sides of the avenue placing boxes with a **seeded random generator**, so the layout is identical on every load. Buildings are grouped by height and drawn with `InstancedMesh`. Windows are a canvas-drawn texture used as an **emissive map**, so lit windows glow without any lights.

### The camera
`CameraRig.jsx` works out a target position each frame and moves the real camera towards it with `THREE.MathUtils.damp`, which is exponential smoothing that behaves the same at any frame rate. The Phase 3 follow camera uses the same idea with the player as the target.

### Game state
Zustand stores are plain functions plus data. Components subscribe to the slice they need (`useSettingsStore(s => s.quality)`) and re-render only when that value changes. The `persist` middleware writes settings and progress to `localStorage` through a safe wrapper, so private browsing doesn't crash the game.

### Audio
`AudioSystem.js` builds a Web Audio graph. The ambient track is four detuned oscillators through a low-pass filter that an LFO slowly sweeps. UI sounds are short tone envelopes and filtered noise bursts. Browsers block audio until the user interacts, which is why the boot screen asks for a click or key press. That gesture unlocks the `AudioContext`.

### The level is data (Phase 2)
`src/data/level.js` describes the whole of Halcyon City: city blocks, walls with gaps for doors, props, roads, named zones, mission points and enemy patrol routes. Each helper does two jobs. For example, `wall('facility', …)` adds a box to draw **and** a collider. That's why the debug overlay (F3) lines up exactly with the visible world. To move a wall, you change one line.

```
 Drop Zone → Market Streets → Transit Way → Central Plaza (M1 relay)
          ↘ Extraction Point (M1)   Kairos Facility → Industrial Corridors (M2)
                                    → Restricted Door → Central Facility (M3)
                                    → Energy Chamber + Signal Tower (M4)
```

### Collision detection
`systems/CollisionSystem.js` stores every solid object as an axis-aligned box (AABB). Boxes are sorted into a 10 m grid, so a query only checks the handful of boxes nearby. Three queries cover the whole game:
- **resolveCircle** treats the character as a cylinder. It finds the closest point on each overlapping box and pushes the character out along that direction. That gives smooth sliding along walls.
- **groundHeight** returns the highest surface under your feet that's within step height, which is how you can step onto platforms or jump onto crates.
- **raycast** uses the "slab" method to find the first box a ray hits, and which face it hit (the surface normal). Camera collision, bullets and enemy line of sight all use it.

### The operative (Phase 3)
- **Model:** `Player/buildOperative.js` builds an original armoured "signal runner" from boxes, capsules and spheres. It's arranged as a rig: a tree of groups for hips, legs, knees, spine, chest, head and rifle.
- **Animation:** `operativeAnimator.js` is procedural. There are no clip files; every frame it computes a pose from the character's state and eases each joint towards it:
  - The leg cycle advances with *distance actually travelled*, so feet don't slide. Walk, run and sprint blend smoothly from one formula.
  - When strafing, the legs turn towards the movement direction while the torso keeps aiming. Moving backwards runs the cycle in reverse.
  - It also covers idle breathing, the tuck in the air and reach when falling, a landing squash scaled by impact speed, recoil, a hit flinch, the death fall, and a multi-stage reload (tilt, mag out, hand to pouch, new mag in).
  - **Arms use two-bone IK:** the law of cosines finds each elbow so the hands stay on the rifle grips wherever the rifle is posed.
- **Movement:** `systems/CharacterMotor.js` moves the body: velocity easing, then collision push-out, gravity and ground snapping. Guardians and the Sentinel use the same motor.
- **Camera:** `PlayerController.jsx` orbits an over-the-shoulder camera with yaw and pitch.
  - A ray from the character's shoulder towards the camera pulls it in front of any wall. It snaps in instantly and eases back out, so you never see through walls.
  - Aiming zooms in (FOV 70→52) and slows turning; sprinting widens the FOV.

### Shooting (Phase 3)
- **Hitscan:** a shot is a ray from the camera through the crosshair, with random spread. Spread is tighter when aiming and grows when moving, jumping or firing fast; the crosshair shows it live.
- **Barrel check:** a second ray from the muzzle to the hit point makes sure the barrel isn't blocked, for example when you aim past a corner you're hugging.
- **Targets:** `CombatSystem` tests walls, the ground and registered targets (spheres) and picks the closest. The training drones and enemies register themselves as targets. Enemies use several spheres each, and one is a **weak point** (drone eye, Guardian head, Sentinel core) that takes double damage and shows a red hit marker.
- **Weapon logic:** `systems/Weapon.js` handles fire rate, magazine, reserve and timed reloads. It has no visuals.
- **Effects:**
  - The weapon only announces "a shot happened" on `effectsBus`. `Effects/WeaponEffects.jsx` draws a tracer beam, a muzzle flash with a light, sparks and a scorch decal.
  - Everything is pooled: tracers and decals are recycled. Sparks are a GPU particle system whose motion is computed in the vertex shader, so old particles cost no CPU.

### Enemy AI (Phase 4)
Each enemy is an `Enemy` object (`systems/EnemyAI.js`) driven by a **finite state machine**: it is in exactly one state at a time, and each state has simple rules for when to switch.

```
 idle ⇄ patrol ──sees/hears you──▶ alert ──▶ chase ──in range──▶ attack
   ▲                                  ▲         ▲                  │
   └──── gives up (search) ◀──lost you┘         └──── out of range ┘
          any state ──big hit──▶ hurt (stagger)      health 0 ──▶ dead
```

- **Perception** runs 4–8 times a second, not every frame. The enemy sees you if you're within its range, inside its field-of-view cone, and a ray from its eye to you isn't blocked by a wall. It also *hears* you nearby, or when you shoot it.
- **Memory:** when it loses sight, it walks to where it last saw you (`search`), then gives up after a few seconds and resumes its patrol.
- **Squads:** an enemy that spots you alerts allies within 20 m.
- **Not a sitting duck:** ranged enemies strafe at their preferred distance, Guardians circle between strikes, and a stuck enemy side-steps around the obstacle.
- **The three types** (stats in `data/enemies.js`):
  - **Scout Drone:** flies, low health, fires two-shot bolt bursts from range. Weak point: the eye.
  - **Guardian Unit:** walks, raises its arc blades (telegraph), then lunges and strikes in a cone. Big hits stagger it. Weak point: the head.
  - **Heavy Sentinel:** slow siege walker with lots of health. It lobs mortar shells that explode with splash damage, and stomps a shockwave ring when you get close (jump over it!). Weak point: the glowing core.
- **Telegraphs:** an enemy's eye shows its mood (cyan calm, amber searching, red hostile) and flares before every attack, so attacks are readable and dodgeable.
- **Models** (`Enemies/enemyModels.js`) are views: they only read the AI's state and pose themselves. The AI never touches a mesh.

### Projectiles and pickups (Phase 4)
- `systems/projectiles.js` keeps a pool of 96 enemy shots. Each frame it moves them in small steps, so fast bolts can't skip through you, and checks walls and the ground. Mortar shells follow a ballistic arc computed so they land at your position.
- `systems/pickups.js` places ammo and health on the map (they respawn after 40 s), and enemies drop them when destroyed. You only collect what you need, so a full-health player walks past a health pack.
- Damage hits the shield first, then health. A red arrow on screen points to where the damage came from, and the screen edges pulse red below 35% health.

### Missions (Phase 5)
Missions are **data** in `data/missions.js`. Each one lists its `objectives` (the text you see) and matching `steps` (what the game checks), plus its spawn point, which doors start open, which enemy groups appear, the reward and a par time:

```js
steps: [
  { type: 'explore',  zones: ['market', 'transit'] },     // visit these zones
  { type: 'interact', target: 'relay' },                  // press E at the relay
  { type: 'collect',  item: 'core', count: 3 },           // pick up 3 energy cores
  { type: 'reach',    point: P.extraction, radius: 5.5 }, // stand on the pad
]
```

`systems/MissionSystem.js` is the referee:
- It **listens for events**: `onKill(enemy)` from the EnemyManager, `use(item)` when you press E, and `tick(dt, position)` every frame for zones, areas and timers.
- It **counts progress for every step all the time** (pick up a core early and it still counts) but **completes steps strictly in order**, in `evaluate()`. So a mission can't finish until every objective is met.
- When a step completes: +250 score, a sound and toast, a **checkpoint** at your position, and the next step starts. Starting a step can open a door or wake an enemy **wave** (Mission 4's uplink defence).
- On the last step it works out the result (score, kills, collectibles, time and time bonus) and saves it with `useProgressStore.completeMission()`, which unlocks the next mission and adds XP.
- If you go down, the mission is **failed**. You can redeploy at the last checkpoint (objectives, kills and score are kept; surviving enemies go back to patrol, destroyed ones stay down) or restart from scratch.

The four missions:

| | Objectives | Notes |
|---|---|---|
| M-01 The Arrival | Explore → trace the plaza relay → 3 energy cores → extraction | Cores hide in alleys; the waypoint points to the nearest |
| M-02 Lost Machines | Enter the Kairos compound → 4 drones → access key → restricted door | The key can be taken early; the door says what's still missing |
| M-03 The Guardian | Enter the facility → 3 Guardians → main terminal → reach the chamber | The terminal stays locked until the Guardians fall; it opens the chamber door |
| M-04 Last Signal | Enter the chamber → Heavy Sentinel → transmitter → hold the uplink 20 s | Activating the transmitter wakes 3 drones; leaving the area pauses the upload |

**Rewards** are real upgrades, applied every time you deploy (`perksFor()` in `data/missions.js`): M-01 +25 max shield, M-02 +25 max health, M-03 +15% weapon damage.

### Interaction (Phase 5)
`systems/InteractionSystem.js` runs every frame from the PlayerController. It finds the closest interactable within reach (energy cores, the key, terminals, the door, data logs: the list is `INTERACTABLES` in `MissionSystem.js`) and asks the MissionSystem whether it's usable right now. The HUD shows **"E · Collect energy core"**, or, if it's locked, the reason (**"Access key required"**). Pressing E (or USE on touch) calls `missions.use(item)`, which plays a sound and burst effect and updates progress.

### Mission HUD (Phase 5)
- **Tracker** (top-left): every objective with ✓ / current / locked, a live counter ("2/3", "13s") and a hint. On touch screens only the current objective shows.
- **Waypoint**: `MissionDirector.jsx` projects the objective's 3D position onto the screen with the camera (`vector.project`-style maths). If it's off-screen or behind you, the marker sticks to the screen edge with an arrow.
- **Story cards** show data logs (3 lore collectibles, saved across the campaign) and transmissions from terminals.
- **Mission complete / failed** screens (`HUD/MissionOverlays.jsx`).

### Score, XP and saving
Score: enemy kills (150 / 300 / 2000), objectives +250, energy cores +150, data logs +100, mission completion +1000, and +5 for each second under par time. XP is awarded per mission (500 / 800 / 1200 / 2000; replays give 20%). `useProgressStore` saves completed and unlocked missions, current mission, high score, best score and time per mission, XP and found data logs to `localStorage`.

### Suit energy
Sprinting drains suit energy (12/s); it refills after 1.2 s of rest. With an empty tank you can only run. Violet energy cells, placed on the map and dropped by enemies, restore 50.

### Input
`systems/InputSystem.js` maps devices to *actions* (`fire`, `aim`, `sprint`, `jump`, `reload`, `interact`, `walk`). The keyboard and mouse and the touch overlay (`HUD/TouchControls.jsx`) feed the same actions, so the controller never knows which device you use.

**Key rebinding (Phase 6).** Default keys live in `config/controls.js`. **Controls → Keyboard & mouse** lists every rebindable action: click its key, then press a new one (Esc cancels). If another action already uses that key, the two swap, so nothing is ever left unbound. Esc, M, F3 and the arrow keys are reserved. Bindings are saved with the other settings, and `useInputSettingsSync` (in `hooks/useAudioSettingsSync.js`) pushes them into the InputSystem. The HUD key hints follow them.

### Minimap (Phase 6)
`HUD/Minimap.jsx` draws the whole level top-down into an off-screen canvas once (roads, paved areas, every collider taller than 1.2 m). About 30 times a second it copies the area around you onto a round 168 px canvas, rotated so the way you face is always up. Then it draws markers on top:
- **Enemies:** amber = patrolling, red and pulsing = hunting you. Drones are diamonds, Guardians are dots, and the Sentinel has a ring. Hunting enemies out of range show as ticks on the rim.
- **Objective:** an orange diamond, or an arrow on the rim when the objective is further than 48 m.
- **You:** the white arrow at the centre, plus the **N** marker on the rim.

The rim turns red while anything is hunting you. No React state is involved, so the minimap causes no re-renders. It's hidden on phone-sized screens (≤720 px wide or ≤500 px tall), where the on-screen objective marker does the job. **Settings → Interface → Show minimap** turns it off.

### HUD feedback (Phase 6)
- **Score:** the counter bumps and a "+N" floats up whenever you score.
- **Shield, health and energy bars:** each has a white "ghost" that trails behind for half a second, so you can see how much a hit took.
- **Shield break:** when your shield breaks, the bar shakes and you hear a crackle.
- **Low health:** a heartbeat plays below 35% health, on top of the red vignette.
- **Pause menu:** Restart and Main menu ask for confirmation first.
- **Results screen:** the score counts up.
- **Failure screen:** shows a random combat tip.
- **Reduced motion:** with the OS "reduce motion" setting on, the new animations are switched off.

### Sound pass (Phase 6)
New in `AudioSystem.js`:
- **Two always-on loops** whose volume the game turns up and down:
  - a **drone hover hum** (two detuned saws with a tremolo) that follows the nearest Scout Drone and whines higher when it's hunting you;
  - a **combat layer** (a gated bass pulse and a dissonant drone) that joins the soundtrack while enemies are hunting you.
- **Footfalls:** Guardian and Sentinel steps, played by `EnemyManager` as they walk, quieter with distance.
- **Player cues:** the heartbeat and the shield-break sound.

Both loops go silent while the game is paused and when you leave the game screen.

### Interface settings (Phase 6)
**Settings → Interface** has two new options:
- **Show minimap**
- **Camera shake**: when off, shake drops to 15%, for players who get motion sickness.

### Tutorial
`HUD/Tutorial.jsx` watches counters the controller increments (distance moved, seconds sprinting, jumps, drones destroyed…). When all seven steps are done or skipped, `tutorialDone` is saved in the progress store, so the tutorial doesn't come back. **Reset progress** in Settings brings it back.

### World-space textures
A box's built-in UVs stretch the texture when the box is scaled. `utils/worldUv.js` patches Three's standard shader (`onBeforeCompile`) so texture coordinates come from the pixel's world position instead, which keeps a window 1.6 m wide on every building. The face direction comes from screen-space derivatives (`dFdx`/`dFdy`), which also keeps rooftops dark.

### Procedural environment map
Metal looks black when it has nothing to reflect. `NightEnvironment.jsx` builds a tiny night-sky scene (a gradient dome and neon panels) and bakes it once with `PMREMGenerator` into an environment map that every PBR material reflects.

### Transient updates
Position and heading change 60 times a second. Putting them in React state would re-render the HUD every frame, so they live in a plain object (`systems/playerState.js`) that the HUD reads 10 times a second. Zustand only holds values that change rarely, like the zone name and pause state.

### When things go wrong (Phase 8)
Two safety nets stop the game turning into a blank or frozen page:
- **Crash screen** (`Menus/CrashScreen.jsx`). React *error boundaries* catch errors thrown while components render. If anything in the game throws, the boundary shows "The signal dropped" with **Main menu** and **Reload** instead of a white page. Progress lives in `localStorage`, so nothing is lost.
- **Graphics reset** (`useContextLost` in `App.jsx`). Phones can take the GPU away from a page when memory runs low — the browser fires `webglcontextlost` on the canvas. The 3D scene can't rebuild itself, so the game shows a short explanation and a **Reload** button. (React Three Fiber also drops the context of a canvas it removes on purpose, when switching between the menu and the game, so only a canvas still on the page counts.)

### How the game is deployed (Phase 8)
- `npm run build` runs Vite. It follows the imports from `src/main.jsx`, bundles them into a few JavaScript files, minifies them and gives each a content hash in its name (`index-ZXeVmMWo.js`). Three.js and React Three Fiber go into separate files (`manualChunks` in `vite.config.js`), so a game update doesn't make players re-download the 3D engine.
- `npm run check` (`scripts/check-dist.mjs`) then confirms every file `index.html` needs is in `dist/`, and that no `localhost` or `C:\Users\...` path slipped in.
- Netlify runs the same build on its own servers and serves `dist/` from a global CDN over HTTPS. `netlify.toml` tells it how (see [Deploying to Netlify](#deploying-to-netlify)).

---

## Testing Phase 7

1. Start a mission and press **F3** to show the FPS / draw-call overlay. Press **Esc**: the scene freezes and stops rendering (the GPU goes quiet). Resume: it carries on exactly where it was.
2. **Pause → Settings → Graphics**: switch **Low → High → Medium**. The game doesn't restart: lights, fog distance and resolution change straight away. The note under the preset explains that anti-aliasing and shadows change from the next mission.
3. On **Low**, the city fades into fog sooner and only the relay and extraction keep real lights. Press **M**: the tactical map still shows the whole city.
4. Keyboard: **WASD** and the arrow keys move, **Shift** sprints (energy drops), **Space** jumps, **R** reloads, **E** uses, **C** toggles walk/survey, **M** opens the map, **Esc** pauses. Rebind *Interact* to another key in Controls and check that only the new key works.
5. Touch (a phone, or browser dev tools with touch emulation): drag the left side to move (push to the edge to sprint), drag the right side to look, and hold **FIRE**. **AIM** toggles, and **JUMP**, **RELOAD** and **USE** respond. The pause button opens the menu.
6. Portrait phone: a "Rotate to landscape" hint appears and the controls still fit on screen.
7. Leave to the main menu and start again several times. The game stays smooth and memory doesn't keep climbing (Chrome Task Manager or dev tools Memory tab).

## Testing Phase 6

1. Start a mission on a desktop-sized window. A round **minimap** sits under the compass in the top-right corner. The arrow points up. Turn around: the map rotates and the **N** marker moves around the rim.
2. Find the orange objective diamond on the minimap (or the rim arrow when it's far away) and check it matches the on-screen waypoint.
3. Walk towards the Central Plaza. Patrol blips are **amber**. Once enemies spot you they turn **red and pulse**, the rim turns red, and a low **combat pulse** joins the music. It fades out slowly once you escape or win.
4. Stand near a Scout Drone and listen for its **hover hum**. It gets louder as you approach and whines higher once the drone spots you. Guardians make metallic **footfalls**, and the Sentinel (M-04) makes deep thuds.
5. Destroy an enemy: a **"+150" pop-up** floats beside the score. Take hits: each bar drops instantly, and a white ghost trails behind it. When the shield hits 0 the bar shakes and crackles. Below 35% health you hear a **heartbeat**.
6. Press **Esc** → **Restart mission** or **Main menu**: a confirmation appears. **Cancel** (or Esc) returns you to the pause menu.
7. **Pause → Controls → Keyboard & mouse**. Click the key next to *Interact / use* and press **R**. The status line reads "Swapped with Reload". The HUD hints now show *E Reload · R Use*, and in-game R uses objects. Click a key and press **Esc** to cancel (the pause menu stays open). Click **Restore default keys** to undo.
8. **Settings → Interface**: turn **Show minimap** off and on. With **Camera shake** off, explosions barely move the camera.
9. Complete a mission: on the results screen the score **counts up**. Get downed: the failure screen shows a **tip**.
10. Narrow the window below 720 px (or use a phone): the minimap hides and the objective marker remains.

## Testing Phase 5

1. **New Game** → intro → **Begin mission**. The top-left tracker lists the four objectives of M-01, a "Mission start" banner appears, and the timer starts once you take control.
2. Follow the orange **waypoint** diamond. Turn around: it slides to the screen edge with an arrow.
3. Walk north to Transit Way: *Explore* ticks off (+250) and "New objective" appears.
4. At the relay mast in the plaza, the prompt **E · Trace the signal** appears. Press **E**: a transmission card explains the next step.
5. Collect the three cyan energy cores (the waypoint points to the nearest). Then go to the orange extraction beacon. The **Mission complete** screen shows score, enemies, collectibles, time (with time bonus) and the reward → **Next mission**.
6. **M-02:** try the red restricted door before you have the key: "Access key required". Take the key, then try again: it now asks you to defeat the drones first. Destroy the 4 drones and unlock the door.
7. **M-03:** the terminal says "Guardian lockdown" until all three Guardians are down. Activate it: the chamber door opens.
8. **Dying:** let enemies kill you. **Mission failed** offers *Redeploy at checkpoint* (objectives and score kept) or *Restart mission*.
9. **M-04:** defeat the Sentinel, activate the transmitter, then hold the area for 20 s while drones attack. Step out of the ring: the tracker warns "Return to the transmitter!" and the countdown pauses.
10. **Esc → Restart mission** starts the mission over. **Missions** in the main menu shows best score and time per mission; the main menu shows total XP.
11. **Data logs:** three small green terminals hidden around the city (lab, north end of the service lane, behind the Kairos compound). Each is saved once per campaign.
12. Dev console (`npm run dev` only):
    - `nexusMission.state()` shows the mission state; `nexusMission.skip()` completes the current objective; `nexusMission.restart()`.
    - `nexus.input.touchMode = true; nexus.input.tapVirtual('interact')` presses USE without pointer lock.

## Testing Phase 4

1. Start M-01, take control, and walk north into the **Central Plaza**. Drones and a Guardian patrol there. (Since Phase 5 each mission brings its own enemy groups: Guardians in the facility appear in M-03, the Sentinel in M-04.)
2. Watch an enemy's eye: cyan while patrolling, then amber/red when it notices you. The banner shows "N hostiles engaging", and nearby allies join in.
3. **Scout Drone:** it keeps its distance and fires red bolts in bursts. Strafe to dodge. Aim for the eye for a red crit marker.
4. **Guardian:** it charges, raises its blades, then lunges. Back off during the wind-up. Headshots stagger it.
5. Get hit and look for the red arrow pointing at the attacker; the shield absorbs damage first.
6. Destroyed enemies explode and may drop **ammo** (cyan) or **health** (green) pickups. Walk over them.
7. **Heavy Sentinel:** in M-04, in the Energy Chamber. Dodge the mortar shells and jump over the stomp shockwave. Shoot the orange core.
8. Leave an area and come back after 45 s: defeated patrol enemies respawn while you're away (the Sentinel and wave drones don't).
9. Dev console (`npm run dev` only):
   - `nexus.god(true)` makes you invulnerable, and `nexus.aimAt(x, y, z)` points the camera at a spot.
   - `nexusEnemies.summary()` lists every enemy's type, state, health and position; `nexusEnemies.killAll()` clears them.
   - Press **F3** to see draw calls (enemies add about 100 in total).

## Testing Phase 3

**Desktop**
1. Start a game and click **Begin mission**, then **Click to take control**.
2. The **Training** card walks you through the controls. Press **T** to skip.
3. Movement:
   - Mouse looks around and WASD moves; the operative turns to face where you look.
   - **Shift** sprints (the camera widens and the rifle is lowered), **C** toggles walking, **Space** jumps.
   - Watch the legs: strafing turns them, walking backwards runs the cycle in reverse, and a jump tucks them.
4. Combat:
   - **Hold right mouse** to aim: the camera moves in and the crosshair tightens.
   - **Left mouse** fires. Shoot the orange drones just ahead of the drop zone: three hits destroy one, the hit marker turns orange and the score rises.
5. **R** reloads (watch the left hand swap the magazine). Firing an empty rifle reloads automatically.
6. Walk with your back to a wall and turn: the camera slides in front of the wall instead of going through it.
7. Dev console (`npm run dev` only):
   - `nexus.hit(40)` damages you: the shield goes first and recharges after 4 s.
   - `nexus.die()` shows *Operative down*; **Redeploy** brings you back.
   - `nexus.refill()` restores ammo, and `nexus.teleport(x, z, deg)` still works.

**Phone / tablet**
1. Open the dev server from your phone on the same Wi-Fi (`npm run dev -- --host`) or use the deployed site.
2. Drag on the **left half** of the screen: a joystick appears under your thumb. Push it all the way forward to sprint.
3. Drag on the **right half** to look around.
4. Buttons:
   - Hold **FIRE**; you can slide your thumb on it to adjust aim.
   - **AIM** toggles aiming, and **JUMP**, **RELOAD** and the pause button work as labelled.
   - **USE** interacts with whatever the on-screen prompt names (cores, terminals, doors, logs).
5. Landscape is recommended; portrait works and shows a hint.

## Testing Phase 2

1. Start a game (New Game → Deploy, or Continue), let the checklist finish, then click **Begin mission**.
2. Click **Take control**. The mouse locks, then:
   - WASD moves you, Shift sprints and Space jumps.
   - Walk into a lamppost, a car or a wall. You should slide along it, not through it.
3. Jump onto a crate or barrier, and step up onto the plaza relay platform.
4. Press **M** for the tactical map: drag to orbit, scroll to zoom. Press M again to walk.
5. Press **F3**:
   - Collider wireframes, patrol routes and mission markers appear.
   - The panel shows draw calls, triangles and collider count.
6. Press **Esc** to pause. Try Resume, Map, Debug, Settings, Controls and Main menu.
7. Visit each zone (the HUD names it): Drop Zone, Market Streets, Transit Way, Central Plaza, Kairos Courtyard/Lab, Industrial Corridors, Central Facility, Energy Chamber, East Ruins, Extraction Point.
8. **Dev shortcut** (`npm run dev` only): open the browser console and run `nexus.teleport(x, z, headingDegrees)`. For example, `nexus.teleport(-42, -27)` takes you to the corridors and `nexus.teleport(0, -100)` to the chamber.
9. Since Phase 3, touch devices start in control of the operative with on-screen controls (see above).

## Testing Phase 1

1. `npm run dev` and open http://localhost:5173.
2. **Boot:** the city orbits behind the boot log. Click or press a key, and audio fades in.
3. **Menu:** hover items for sounds and hints. Arrow keys plus Enter work. Continue stays disabled until a game is started.
4. **Settings:** switch Low / Medium / High and the city rebuilds live. Toggle the FPS counter, volumes and mute, then reload. Your settings should persist.
5. **New Game:** transmission → story → city reveal → operative → briefing. Space hurries a stage and Esc / Skip jumps to the briefing.
6. **Deploy, then Continue:** Continue is now enabled. Starting a New Game again asks before overwriting.
7. **Reset:** Settings → Reset campaign progress → confirm. Continue becomes disabled again.
8. **Mobile:** use DevTools device mode. Panels go full-screen, and portrait shows a rotate hint.
9. `npm run build` should finish with no errors.

---

## Testing Phase 8

1. Run `npm run check`. It builds the game and should end with **"dist/ is ready to deploy"**. It fails if a file is missing or a `localhost` / `C:\Users\...` path got into the build.
2. Run `npm run preview` and open `http://localhost:4173/some/deep/link`. The game still loads (this is the SPA fallback; Netlify does the same via `netlify.toml`).
3. Play a mission in the preview: everything should behave as in `npm run dev`, with no errors in the browser console (F12).
4. Open `http://localhost:4173/manifest.webmanifest`: it loads. On a phone, **Add to Home Screen** opens the game full-screen.
5. **Crash screen** (dev only): in `npm run dev`, start a mission, open the console and run `nexusCrash()`. A "The signal dropped" screen appears; **Main menu** takes you back and you can play again.
6. **Graphics reset:** in the console run `document.querySelector('canvas').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext()`. A "Graphics were reset" screen with **Reload** appears instead of a frozen picture.
7. After deploying, repeat steps 2–3 on the HTTPS Netlify URL, on a desktop browser and a phone.

---

## Deploying to Netlify

The game is a **static site**: `npm run build` turns the source into plain HTML, CSS and JavaScript files in `dist/`. Netlify serves those files over HTTPS. There's no server code or database: the game runs entirely in the player's browser and saves to their `localStorage`.

`netlify.toml` already configures everything:

| Setting | Value | Why |
|---|---|---|
| Build command | `npm run build` | Vite production build |
| Publish directory | `dist` | Where Vite writes the build |
| Node version | 22 | Current long-term-support release |
| SPA fallback | `/*` → `/index.html` (200) | Any link to the site opens the game instead of a 404 |
| Cache headers | `/assets/*` cached for a year; `index.html` always re-checked | File names in `assets/` change with their content, so new builds reach players immediately |
| Security headers | `nosniff`, `SAMEORIGIN` framing, strict referrer, camera/mic/location off | Sensible defaults for a static game |

### Option A — from GitHub (recommended: redeploys on every push)

1. Put the project on GitHub (see [Publishing to GitHub](#publishing-to-github)).
2. Sign in at [app.netlify.com](https://app.netlify.com) → **Add new site → Import an existing project → GitHub**, and pick the repository.
3. Netlify reads `netlify.toml`, so leave the build settings as they are and click **Deploy**.
4. When it finishes you get an HTTPS address like `https://<random-name>.netlify.app`. Rename it under **Site configuration → Change site name**.

### Option B — drag and drop (no Git needed)

1. Run `npm run check`.
2. Sign in at [app.netlify.com](https://app.netlify.com) → **Add new site → Deploy manually**.
3. Drag the `dist` folder onto the page. It's live in a few seconds. To update, run the check again and drag the new `dist` folder onto **Deploys**.

(Option C, for the command line: `npx netlify-cli deploy --prod --dir=dist` after `npx netlify-cli login`.)

### Why the asset paths work

Vite writes the built files with absolute paths from the site root (`/assets/index-xxxx.js`). That works at any depth (`/`, `/play`, `/a/b/c`) because the browser always looks in `/assets/`. The game assumes it's served from the **root of a domain**, which is what Netlify does. To host it in a sub-folder (e.g. GitHub Pages at `/nexus/`), set `base: '/nexus/'` in `vite.config.js`.

**External requests:** only Google Fonts. If they're blocked, the interface falls back to system fonts and the game still works. Everything else — models, textures, sounds — is generated in code, so there's nothing that can fail to download.

---

## Publishing to GitHub

1. Install Git from [git-scm.com](https://git-scm.com) (it isn't installed by default on Windows).
2. Create an **empty** repository on GitHub (no README or .gitignore — the project has its own).
3. In the `nexus-game` folder:

```bash
git init
git add .
git commit -m "NEXUS: The Last Signal v1.0"
git branch -M main
git remote add origin https://github.com/<your-username>/<repo-name>.git
git push -u origin main
```

`.gitignore` keeps `node_modules/`, `dist/` and `.env` files out of the repository. Netlify rebuilds `dist/` itself.

**Build check on GitHub:** `.github/workflows/build.yml` runs `npm ci` and `npm run check` on every push and pull request, so a broken build shows a red ✗ on GitHub before it reaches Netlify.

**Licence:** the repository has no licence file yet, which means "all rights reserved" by default. If you want others to reuse the code, add one on GitHub (**Add file → Create new file → `LICENSE` → Choose a license template**).

---

## Credits & licensing

Every visual and audio element in this build is generated in code for this project. All names, brands and characters (Halcyon City, Kairos, Vanta//Net, Callsign Vantage) are fictional. Fonts: Syncopate and Chakra Petch from Google Fonts (SIL Open Font License).
