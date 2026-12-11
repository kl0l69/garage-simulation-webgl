// builder.js
// A tiny geometry builder. Instead of one draw call per box, every primitive
// that shares a material gets baked into one big vertex buffer, so the whole
// garage shell is a single draw call. Each vertex carries its own colour, which
// is why the scene needs no per-object materials at all.

import { compose, transformPoint, transformDirection } from './math.js';

const BOX_FACES = [
  // corners in local space, counter clockwise seen from outside, plus which
  // local axes the face's uv should follow
  { normal: [1, 0, 0], corners: [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]], uvAxes: [2, 1] },
  { normal: [-1, 0, 0], corners: [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]], uvAxes: [2, 1] },
  { normal: [0, 1, 0], corners: [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]], uvAxes: [0, 2] },
  { normal: [0, -1, 0], corners: [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]], uvAxes: [0, 2] },
  { normal: [0, 0, 1], corners: [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]], uvAxes: [0, 1] },
  { normal: [0, 0, -1], corners: [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]], uvAxes: [0, 1] },
];

export class Builder {
  constructor() {
    this.positions = [];
    this.normals = [];
    this.colors = [];
    this.uvs = [];
    this.indices = [];
  }

  get isEmpty() {
    return this.positions.length === 0;
  }

  vertex(position, normal, color, uv) {
    this.positions.push(position[0], position[1], position[2]);
    this.normals.push(normal[0], normal[1], normal[2]);
    this.colors.push(color[0], color[1], color[2]);
    this.uvs.push(uv[0], uv[1]);
  }

  quad(a, b, c, d, normal, color, uvs) {
    const base = this.positions.length / 3;
    this.vertex(a, normal, color, uvs[0]);
    this.vertex(b, normal, color, uvs[1]);
    this.vertex(c, normal, color, uvs[2]);
    this.vertex(d, normal, color, uvs[3]);
    this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  triangle(a, b, c, normal, color) {
    const base = this.positions.length / 3;
    this.vertex(a, normal, color, [0, 0]);
    this.vertex(b, normal, color, [0, 0]);
    this.vertex(c, normal, color, [0, 0]);
    this.indices.push(base, base + 1, base + 2);
  }

  // A box of the given size, optionally moved and rotated. Rotations are applied
  // around Z, then X, then Y (same order as compose()).
  box(size, position = [0, 0, 0], rotation = [0, 0, 0], color = [0.8, 0.8, 0.8], options = {}) {
    const { uvScale = 1, topColor = null } = options;
    const matrix = compose(new Float32Array(16), position, rotation);
    const half = [size[0] / 2, size[1] / 2, size[2] / 2];

    for (const face of BOX_FACES) {
      const faceColor = topColor && face.normal[1] === 1 ? topColor : color;
      const worldNormal = transformDirection(matrix, face.normal);
      const normalLength = Math.hypot(worldNormal[0], worldNormal[1], worldNormal[2]) || 1;
      worldNormal[0] /= normalLength;
      worldNormal[1] /= normalLength;
      worldNormal[2] /= normalLength;
      const corners = [];
      const uvs = [];
      for (const corner of face.corners) {
        const local = [corner[0] * half[0], corner[1] * half[1], corner[2] * half[2]];
        corners.push(transformPoint(matrix, local));
        const u = local[face.uvAxes[0]] * uvScale;
        const v = local[face.uvAxes[1]] * uvScale;
        uvs.push([u, v]);
      }
      this.quad(corners[0], corners[1], corners[2], corners[3], worldNormal, faceColor, uvs);
    }
    return this;
  }

  // Cylinder around the local Y axis. Used for wheels, posts, lamps and barrels.
  cylinder(options) {
    const {
      radius = 0.5, radiusTop = null, height = 1,
      position = [0, 0, 0], rotation = [0, 0, 0],
      color = [0.7, 0.7, 0.7], segments = 16, caps = true, smooth = true,
    } = options;
    const top = radiusTop === null ? radius : radiusTop;
    const matrix = compose(new Float32Array(16), position, rotation);
    const halfHeight = height / 2;

    const ring = [];
    for (let i = 0; i <= segments; i++) {
      const angle = (i / segments) * Math.PI * 2;
      const c = Math.cos(angle), s = Math.sin(angle);
      const bottom = transformPoint(matrix, [c * radius, -halfHeight, s * radius]);
      const upper = transformPoint(matrix, [c * top, halfHeight, s * top]);
      // The side normal is radial; for a cone it leans slightly outwards.
      const slope = (radius - top) / height;
      const n = transformDirection(matrix, [c, slope, s]);
      const len = Math.hypot(n[0], n[1], n[2]) || 1;
      ring.push({ bottom, upper, normal: [n[0] / len, n[1] / len, n[2] / len], angle });
    }

    const base = this.positions.length / 3;
    for (const point of ring) {
      this.vertex(point.bottom, point.normal, color, [point.angle / (Math.PI * 2), 0]);
      this.vertex(point.upper, point.normal, color, [point.angle / (Math.PI * 2), 1]);
    }
    for (let i = 0; i < segments; i++) {
      const a = base + i * 2;
      this.indices.push(a, a + 2, a + 3, a, a + 3, a + 1);
    }
    void smooth;

    if (caps) {
      const upNormal = transformDirection(matrix, [0, 1, 0]);
      const downNormal = transformDirection(matrix, [0, -1, 0]);
      const centerTop = transformPoint(matrix, [0, halfHeight, 0]);
      const centerBottom = transformPoint(matrix, [0, -halfHeight, 0]);
      const topBase = this.positions.length / 3;
      this.vertex(centerTop, upNormal, color, [0.5, 0.5]);
      for (const point of ring) this.vertex(point.upper, upNormal, color, [point.angle / (Math.PI * 2), 1]);
      for (let i = 0; i < segments; i++) this.indices.push(topBase, topBase + 1 + i, topBase + 2 + i);

      const bottomBase = this.positions.length / 3;
      this.vertex(centerBottom, downNormal, color, [0.5, 0.5]);
      for (const point of ring) this.vertex(point.bottom, downNormal, color, [point.angle / (Math.PI * 2), 0]);
      for (let i = 0; i < segments; i++) this.indices.push(bottomBase, bottomBase + 2 + i, bottomBase + 1 + i);
    }
    return this;
  }

  // Flat rectangle on the floor plane, handy for painted markings.
  floorRect(x0, z0, x1, z1, y, color) {
    const normal = [0, 1, 0];
    this.quad(
      [x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1],
      normal, color, [[0, 0], [1, 0], [1, 1], [0, 1]],
    );
    return this;
  }

  // Flat quad with explicit uv, used for the number decals.
  texturedFloorRect(x0, z0, x1, z1, y, color, uvRect) {
    const [u0, v0, u1, v1] = uvRect;
    this.quad(
      [x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1],
      [0, 1, 0], color, [[u0, v1], [u1, v1], [u1, v0], [u0, v0]],
    );
    return this;
  }

  // Extrudes an arbitrary 2D outline (list of [x, z] points) into a flat shape
  // at height y. Used for the painted arrows on the floor.
  flatPolygon(points, y, color) {
    const normal = [0, 1, 0];
    const base = this.positions.length / 3;
    for (const point of points) this.vertex([point[0], y, point[1]], normal, color, [0, 0]);
    for (let i = 1; i < points.length - 1; i++) this.indices.push(base, base + i, base + i + 1);
    return this;
  }

  build() {
    return {
      positions: this.positions,
      normals: this.normals,
      colors: this.colors,
      uvs: this.uvs,
      indices: this.indices,
    };
  }
}

// Helper: rgb from a hex string, with a few constants the scene reuses a lot.
export function rgb(hex) {
  const value = parseInt(hex.replace('#', ''), 16);
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

export function shade(color, amount) {
  return [color[0] * amount, color[1] * amount, color[2] * amount];
}
