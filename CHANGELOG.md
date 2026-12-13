# Changelog

## 1.0.0 — Phase 8: Deployment
- Netlify config: Node 22, SPA fallback, long cache for hashed assets, no-cache for `index.html`, basic security headers.
- Web app manifest (full-screen, landscape) and link-preview meta tags.
- Crash screen (React error boundary) with Main menu / Reload.
- "Graphics were reset" screen when the device drops the WebGL context.
- `npm run check`: builds and verifies `dist/` is complete with no local paths.
- GitHub Actions build check; `.nvmrc`, `.gitattributes`.
- Deployment, GitHub and Phase 8 testing docs.

## 0.7 — Phase 7: Optimisation
- No rendering while paused; HUD and minimap loops idle while paused.
- Operative meshes merged per material (60 → 44); fewer draw calls (328 → 307 at spawn).
- Light, fog and view-distance budgets per graphics preset.
- Unaware far enemies (> 90 m) update every 4th frame.
- Allocation-free per-frame code in input, movement and AI; collision raycasts ~2× faster.
- Memory leak fixed: the previous 3D scene is released when leaving a mission.
- Graphics presets apply live without restarting the mission; automatic Performance mode when the frame rate stays low.
- Keyboard, touch and phone-layout testing.

## 0.6 — Phase 6: UI & experience
- Rotating minimap with enemy and objective markers.
- Score pop-ups, damage ghost bars, shield-break cue, low-health heartbeat.
- Rebindable keys, interface settings (minimap, camera shake), pause confirmations.
- Enemy footsteps, drone hum and adaptive combat music; result count-up and failure tips.

## 0.5 — Phase 5: Gameplay
- Four missions with ordered objectives, interaction, terminals, doors, uplink defence, data logs, checkpoints, score/XP and result screens.

## 0.4 — Phase 4: Combat
- Enemy AI state machine; Scout Drone, Guardian Unit and Heavy Sentinel; projectiles, weak points, pickups.

## 0.3 — Phase 3: Player
- Animated operative, third-person camera, ARC-9 rifle, health/shield, touch controls, tutorial.

## 0.2 — Phase 2: 3D world
- Playable city, collision system, lighting and atmosphere.

## 0.1 — Phase 1: Foundation
- Project setup, design system, main menu, intro, settings and saving.
