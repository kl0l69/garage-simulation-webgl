// textures.js
// All textures are generated in code with a 2D canvas, so the project has no
// image files to download and still shows real texture mapping (tiling,
// mipmaps, uv coordinates) instead of flat colours everywhere.

import { createTexture } from './gl.js';

function makeCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function noiseFill(ctx, width, height, base, spread, speckles) {
  const image = ctx.createImageData(width, height);
  const data = image.data;
  for (let i = 0; i < width * height; i++) {
    const n = (Math.random() - 0.5) * spread;
    data[i * 4 + 0] = Math.max(0, Math.min(255, base[0] + n));
    data[i * 4 + 1] = Math.max(0, Math.min(255, base[1] + n));
    data[i * 4 + 2] = Math.max(0, Math.min(255, base[2] + n));
    data[i * 4 + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);

  for (let i = 0; i < speckles; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = Math.random() * 2.2 + 0.4;
    const bright = Math.random() > 0.5 ? 26 : -26;
    ctx.fillStyle = `rgba(${bright > 0 ? 255 : 0}, ${bright > 0 ? 255 : 0}, ${bright > 0 ? 255 : 0}, ${Math.abs(bright) / 255})`;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function asphaltTexture(gl) {
  const size = 512;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  noiseFill(ctx, size, size, [60, 62, 66], 22, 700);

  // A few darker patches so the tiling is less obvious from a distance.
  for (let i = 0; i < 14; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = 30 + Math.random() * 70;
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, r);
    gradient.addColorStop(0, 'rgba(0,0,0,0.16)');
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  return createTexture(gl, canvas);
}

export function concreteTexture(gl) {
  const size = 512;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  noiseFill(ctx, size, size, [116, 116, 110], 13, 380);

  // Slight stains, the kind a real garage floor collects.
  for (let i = 0; i < 10; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = 20 + Math.random() * 60;
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, r);
    gradient.addColorStop(0, 'rgba(90,85,80,0.18)');
    gradient.addColorStop(1, 'rgba(90,85,80,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  return createTexture(gl, canvas);
}

export function metalTexture(gl) {
  const size = 128;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#8d939b';
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 4) {
    ctx.fillStyle = `rgba(255,255,255,${0.03 + Math.random() * 0.05})`;
    ctx.fillRect(0, y, size, 1);
  }
  return createTexture(gl, canvas);
}

// Numbers 1..12 in a 4 x 3 atlas. Each parking spot gets a quad that samples
// one cell of this texture, so twelve painted numbers cost one texture.
export function numberAtlas(gl) {
  const columns = 4;
  const rows = 3;
  const cell = 256;
  const canvas = makeCanvas(columns * cell, rows * cell);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.font = `bold ${cell * 0.62}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(255,255,255,0.92)';

  for (let i = 0; i < columns * rows; i++) {
    const column = i % columns;
    const row = Math.floor(i / columns);
    ctx.fillText(String(i + 1), column * cell + cell / 2, row * cell + cell / 2);
  }

  const texture = createTexture(gl, canvas, { repeat: false });
  return {
    texture,
    uvFor(index) {
      const column = index % columns;
      const row = Math.floor(index / columns);
      const u0 = column / columns;
      const u1 = (column + 1) / columns;
      // Canvas rows run downwards, texture v runs upwards.
      const v1 = 1 - row / rows;
      const v0 = 1 - (row + 1) / rows;
      return [u0, v0, u1, v1];
    },
  };
}
