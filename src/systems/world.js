import { LEVEL, DOORS } from '../data/level';
import { createCollisionWorld } from './CollisionSystem';

export { NOT_BOUNDARY } from './CollisionSystem';

// The level is static, so its collision world is built once when first imported.
export const collisionWorld = createCollisionWorld(LEVEL.colliders);

// Phase 2: every door starts open so the whole map can be surveyed.
// The MissionSystem (Phase 5) will close and unlock them as objectives progress.
export const doorState = Object.fromEntries(DOORS.map((d) => [d.id, { open: true }]));
DOORS.forEach((d) => collisionWorld.setEnabled(d.id, !doorState[d.id].open));
