import * as THREE from 'three';
import { createRandom } from './random';

// Procedural textures drawn on a 2D <canvas> and handed to Three.js.
// They cost nothing to download and never "fail to load".

function finish(canvas, { repeat = [1, 1], srgb = true } = {}) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeat[0], repeat[1]);
  texture.anisotropy = 4;
  if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * Building facade: a dark wall with a grid of windows, a few of them lit.
 * Used as an *emissive map*, so lit windows glow (and bloom) at night.
 */
export function createWindowTexture(seed = 1, { cols = 8, rows = 24, litChance = 0.22 } = {}) {
  const rand = createRandom(seed);
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const cellW = canvas.width / cols;
  const cellH = canvas.height / rows;
  const palette = ['#9fdcff', '#bfe9ff', '#5ad8ff', '#7a8cff', '#b48cff', '#ffb27a', '#e8f4ff'];

  for (let y = 0; y < rows; y++) {
    // Whole floors are sometimes dark — reads as an abandoned building.
    const floorDark = rand.chance(0.35);
    for (let x = 0; x < cols; x++) {
      const lit = !floorDark && rand.chance(litChance);
      const px = x * cellW + cellW * 0.18;
      const py = y * cellH + cellH * 0.22;
      const w = cellW * 0.64;
      const h = cellH * 0.56;
      if (lit) {
        ctx.globalAlpha = rand.range(0.45, 1);
        ctx.fillStyle = rand.pick(palette);
      } else {
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#05080f';
      }
      ctx.fillRect(px, py, w, h);
    }
  }
  ctx.globalAlpha = 1;
  return finish(canvas);
}

/** Matching facade colour map: panel seams and subtle grime, no lights. */
export function createFacadeTexture(seed = 2) {
  const rand = createRandom(seed);
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#2a3346';
  ctx.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = `rgba(0,0,0,${rand.range(0.02, 0.12)})`;
    ctx.fillRect(rand.range(0, 256), rand.range(0, 512), rand.range(2, 18), rand.range(2, 40));
  }
  ctx.strokeStyle = 'rgba(8,12,20,0.9)';
  ctx.lineWidth = 2;
  for (let y = 0; y <= 512; y += 512 / 24) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }
  return finish(canvas);
}

/** Ground: dark asphalt with a faint cyan survey grid in the emissive channel. */
export function createGroundTextures() {
  const rand = createRandom(7);
  const size = 512;

  const color = document.createElement('canvas');
  color.width = color.height = size;
  const c = color.getContext('2d');
  c.fillStyle = '#10141d';
  c.fillRect(0, 0, size, size);
  for (let i = 0; i < 4000; i++) {
    const v = Math.floor(rand.range(10, 34));
    c.fillStyle = `rgba(${v},${v + 4},${v + 12},0.5)`;
    c.fillRect(rand.range(0, size), rand.range(0, size), 2, 2);
  }

  const glow = document.createElement('canvas');
  glow.width = glow.height = size;
  const g = glow.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, size, size);
  g.strokeStyle = 'rgba(61,242,255,0.35)';
  g.lineWidth = 2;
  g.strokeRect(1, 1, size - 2, size - 2);
  g.strokeStyle = 'rgba(61,242,255,0.08)';
  g.lineWidth = 1;
  for (let i = 1; i < 4; i++) {
    g.beginPath();
    g.moveTo((i * size) / 4, 0);
    g.lineTo((i * size) / 4, size);
    g.moveTo(0, (i * size) / 4);
    g.lineTo(size, (i * size) / 4);
    g.stroke();
  }

  return {
    map: finish(color, { repeat: [60, 60] }),
    emissiveMap: finish(glow, { repeat: [60, 60] }),
  };
}

/** Road surface with lane markings, tiled along the avenue. */
export function createRoadTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, 256, 256);
  // edge lines
  ctx.fillStyle = 'rgba(61,242,255,0.55)';
  ctx.fillRect(6, 0, 4, 256);
  ctx.fillRect(246, 0, 4, 256);
  // dashed centre line
  ctx.fillStyle = 'rgba(255,138,61,0.7)';
  ctx.fillRect(124, 20, 8, 110);
  return finish(canvas, { repeat: [1, 30] });
}

/** Neon sign: glowing text with a soft halo. */
export function createSignTexture(text, color = '#3df2ff', { sub = '', width = 512, height = 160 } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'rgba(3,6,14,0.92)';
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = color;
  ctx.lineWidth = 4;
  ctx.shadowColor = color;
  ctx.shadowBlur = 18;
  ctx.strokeRect(10, 10, width - 20, height - 20);
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${Math.round(height * 0.38)}px "Chakra Petch", "Segoe UI", sans-serif`;
  ctx.fillText(text, width / 2, sub ? height * 0.42 : height / 2);
  if (sub) {
    ctx.shadowBlur = 6;
    ctx.font = `500 ${Math.round(height * 0.14)}px "Chakra Petch", "Segoe UI", sans-serif`;
    ctx.fillText(sub, width / 2, height * 0.76);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * Industrial wall panels. With world-space UVs one tile covers one wall height,
 * so the hazard band sits at floor level and the light strip near the top.
 * Returns { map, emissiveMap }.
 */
export function createPanelTextures(seed = 5, { base = '#323b50', glow = 'rgba(61,242,255,0.9)', hazard = true } = {}) {
  const rand = createRandom(seed);
  const W = 256;
  const H = 256;

  const color = document.createElement('canvas');
  color.width = W;
  color.height = H;
  const c = color.getContext('2d');
  c.fillStyle = base;
  c.fillRect(0, 0, W, H);
  // Panels: 4 columns × 3 rows with dark seams and slight tone variation.
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 3; row++) {
      const v = rand.range(-12, 12);
      c.fillStyle = `rgba(${v > 0 ? 255 : 0},${v > 0 ? 255 : 0},${v > 0 ? 255 : 0},${Math.abs(v) / 255})`;
      c.fillRect(col * 64 + 2, row * 72 + 30, 60, 68);
    }
  }
  c.strokeStyle = 'rgba(6,9,16,0.85)';
  c.lineWidth = 3;
  for (let x = 0; x <= W; x += 64) {
    c.beginPath();
    c.moveTo(x, 28);
    c.lineTo(x, H);
    c.stroke();
  }
  for (let y = 28; y <= H; y += 72) {
    c.beginPath();
    c.moveTo(0, y);
    c.lineTo(W, y);
    c.stroke();
  }
  // Grime streaks running down from the top.
  for (let i = 0; i < 60; i++) {
    c.fillStyle = `rgba(0,0,0,${rand.range(0.05, 0.18)})`;
    c.fillRect(rand.range(0, W), rand.range(20, 120), rand.range(1, 4), rand.range(20, 120));
  }
  // Hazard stripes along the bottom of the wall (bottom of the canvas = floor).
  if (hazard) {
    c.save();
    c.beginPath();
    c.rect(0, H - 18, W, 18);
    c.clip();
    for (let x = -20; x < W + 20; x += 20) {
      c.fillStyle = '#d98a2b';
      c.beginPath();
      c.moveTo(x, H);
      c.lineTo(x + 10, H);
      c.lineTo(x + 28, H - 18);
      c.lineTo(x + 18, H - 18);
      c.fill();
    }
    c.restore();
  }
  // Dark cap band at the top.
  c.fillStyle = '#141924';
  c.fillRect(0, 0, W, 26);

  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = W;
  glowCanvas.height = H;
  const g = glowCanvas.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, H);
  g.fillStyle = glow;
  g.fillRect(0, 20, W, 3); // light strip just below the cap
  // A few small status lights.
  for (let i = 0; i < 3; i++) {
    g.fillStyle = rand.chance(0.3) ? 'rgba(255,138,61,0.9)' : glow;
    g.fillRect(rand.int(0, 3) * 64 + 50, rand.int(0, 2) * 72 + 40, 6, 3);
  }

  return { map: finish(color), emissiveMap: finish(glowCanvas) };
}

/** Metal floor grating for the compound and facility. */
export function createGrateTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const c = canvas.getContext('2d');
  c.fillStyle = '#1a202c';
  c.fillRect(0, 0, 128, 128);
  c.strokeStyle = '#0b0e15';
  c.lineWidth = 2;
  for (let i = 0; i <= 128; i += 16) {
    c.beginPath();
    c.moveTo(i, 0);
    c.lineTo(i, 128);
    c.moveTo(0, i);
    c.lineTo(128, i);
    c.stroke();
  }
  c.strokeStyle = 'rgba(120,150,200,0.12)';
  c.strokeRect(1, 1, 126, 126);
  return finish(canvas);
}

/** Large paving slabs for the plaza and extraction lot. */
export function createPavingTexture() {
  const rand = createRandom(31);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const c = canvas.getContext('2d');
  for (let x = 0; x < 4; x++) {
    for (let y = 0; y < 4; y++) {
      const v = Math.floor(rand.range(26, 40));
      c.fillStyle = `rgb(${v},${v + 4},${v + 12})`;
      c.fillRect(x * 64, y * 64, 64, 64);
    }
  }
  c.strokeStyle = '#0c1018';
  c.lineWidth = 3;
  for (let i = 0; i <= 256; i += 64) {
    c.beginPath();
    c.moveTo(i, 0);
    c.lineTo(i, 256);
    c.moveTo(0, i);
    c.lineTo(256, i);
    c.stroke();
  }
  return finish(canvas);
}

/** Text screen for terminals and consoles. */
export function createScreenTexture(lines, color = '#3df2ff') {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 160;
  const c = canvas.getContext('2d');
  c.fillStyle = '#02060c';
  c.fillRect(0, 0, 256, 160);
  c.fillStyle = color;
  c.shadowColor = color;
  c.shadowBlur = 8;
  c.font = '600 20px "Chakra Petch", monospace';
  lines.forEach((line, i) => c.fillText(line, 14, 34 + i * 28));
  for (let y = 0; y < 160; y += 3) {
    c.fillStyle = 'rgba(0,0,0,0.25)';
    c.fillRect(0, y, 256, 1);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Soft round dot used for particles. */
export function createDotTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.3, 'rgba(255,255,255,0.5)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}
