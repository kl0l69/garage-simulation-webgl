// garage.js
// Builds the building itself: the ground, the concrete slab, the walls with
// their two openings, the barriers, the guard booth, the lamps and all the
// painted lines on the floor.

import { Builder, rgb, shade } from './builder.js';
import { LAYOUT, BAYS, ENTRY_GATE, EXIT_GATE } from './layout.js';
import { createTexture } from './gl.js';

const WALL = rgb('#b9b6ad');
const WALL_DARK = rgb('#8e8b83');
const TRIM = rgb('#4a5560');
const POST = rgb('#3b4650');
const KERB = rgb('#cfc9bd');
const PAINT = rgb('#f2f2ee');
const PAINT_YELLOW = rgb('#e8c33a');
const RED = rgb('#c0392b');
const LAMP = rgb('#ffe9b0');

function signTexture(gl, text) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#16212b';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#39d0a3';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, canvas.width - 20, canvas.height - 20);
  ctx.fillStyle = '#f2f7f5';
  ctx.font = 'bold 92px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 4);
  return createTexture(gl, canvas, { repeat: false });
}

export class Gate {
  constructor({ mesh, pivot, armLength, closedAngle = 0, openAngle = -Math.PI / 2 }) {
    this.mesh = mesh;
    this.pivot = pivot;
    this.armLength = armLength;
    this.closedAngle = closedAngle;
    this.openAngle = openAngle;
    this.progress = 0;   // 0 = down, 1 = fully up
    this.target = 0;
    this.speed = 0.9;    // full travel in about a second
  }

  get isOpen() {
    return this.progress > 0.96;
  }

  get isClosed() {
    return this.progress < 0.04;
  }

  requestOpen() {
    this.target = 1;
  }

  requestClose() {
    this.target = 0;
  }

  update(dt) {
    const step = this.speed * dt;
    if (this.progress < this.target) this.progress = Math.min(this.target, this.progress + step);
    else if (this.progress > this.target) this.progress = Math.max(this.target, this.progress - step);
  }

  // Ease the swing a little so the arm does not start and stop instantly.
  get angle() {
    const t = this.progress * this.progress * (3 - 2 * this.progress);
    return this.closedAngle + (this.openAngle - this.closedAngle) * t;
  }
}

export function buildGarage(gl, { asphalt, concrete, atlas }) {
  const { halfWidth, halfDepth, wallHeight, wallThickness, gateHeight, gateHalfWidth } = LAYOUT;
  const shell = new Builder();
  const markings = new Builder();
  const textured = new Builder();

  // --- ground and floor -----------------------------------------------------
  const ground = new Builder();
  ground.box([420, 0.3, 420], [0, -0.17, 0], [0, 0, 0], [1, 1, 1], { uvScale: 0.25 });
  const groundMesh = ground.build();

  textured.box(
    [halfWidth * 2, 0.3, halfDepth * 2], [0, -0.15, 0], [0, 0, 0],
    rgb('#ffffff'), { uvScale: 0.22 },
  );
  // A painted kerb around the slab.
  shell.box([halfWidth * 2 + 0.5, 0.22, 0.35], [0, 0.05, -halfDepth - 0.15], [0, 0, 0], KERB);
  shell.box([halfWidth * 2 + 0.5, 0.22, 0.35], [0, 0.05, halfDepth + 0.15], [0, 0, 0], KERB);

  // --- walls ----------------------------------------------------------------
  const wallY = wallHeight / 2;
  shell.box([halfWidth * 2 + wallThickness, wallHeight, wallThickness], [0, wallY, -halfDepth - wallThickness / 2], [0, 0, 0], WALL);
  shell.box([halfWidth * 2 + wallThickness, wallHeight, wallThickness], [0, wallY, halfDepth + wallThickness / 2], [0, 0, 0], WALL);

  // Side walls are split around the 6 m opening, with a lintel above it.
  for (const side of [-1, 1]) {
    const x = side * (halfWidth + wallThickness / 2);
    const outer = halfDepth + wallThickness;
    const segment = outer - gateHalfWidth;
    shell.box([wallThickness, wallHeight, segment], [x, wallY, -(gateHalfWidth + outer) / 2], [0, 0, 0], WALL);
    shell.box([wallThickness, wallHeight, segment], [x, wallY, (gateHalfWidth + outer) / 2], [0, 0, 0], WALL);
    shell.box([wallThickness, wallHeight - gateHeight, gateHalfWidth * 2],
      [x, gateHeight + (wallHeight - gateHeight) / 2, 0], [0, 0, 0], WALL);

    // Opening frame, a darker band so the doorway reads clearly.
    shell.box([wallThickness + 0.16, 0.28, gateHalfWidth * 2 + 0.3], [x, gateHeight, 0], [0, 0, 0], TRIM);
    for (const zSide of [-1, 1]) {
      shell.box([wallThickness + 0.16, gateHeight, 0.28], [x, gateHeight / 2, zSide * (gateHalfWidth + 0.1)], [0, 0, 0], TRIM);
    }
  }

  // Fascia band along the top of every wall, and corner columns.
  for (const side of [-1, 1]) {
    shell.box([halfWidth * 2 + 1.2, 0.45, 0.6], [0, wallHeight + 0.1, side * (halfDepth + 0.1)], [0, 0, 0], WALL_DARK);
  }
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      shell.box([0.7, wallHeight + 0.2, 0.7], [sx * (halfWidth - 0.1), (wallHeight + 0.2) / 2, sz * (halfDepth - 0.1)], [0, 0, 0], WALL_DARK);
    }
  }

  // --- barriers -------------------------------------------------------------
  const gateArms = [];
  for (const gate of [ENTRY_GATE, EXIT_GATE]) {
    // Post and motor housing at the pivot end of the arm.
    shell.box([0.42, 1.1, 0.42], [gate.pivot[0], 0.55, gate.pivot[2] - 0.25], [0, 0, 0], POST);
    shell.box([0.34, 0.34, 0.5], [gate.pivot[0], 1.0, gate.pivot[2] - 0.1], [0, 0, 0], shade(POST, 1.35));

    // The arm is built in its own space, hinged at the origin, so a single
    // rotation about x raises it.
    const arm = new Builder();
    const segments = 7;
    const piece = gate.armLength / segments;
    for (let i = 0; i < segments; i++) {
      const color = i % 2 === 0 ? RED : PAINT;
      arm.box([0.16, 0.16, piece], [0, 0, piece * (i + 0.5)], [0, 0, 0], color);
    }
    arm.box([0.24, 0.24, 0.2], [0, 0, gate.armLength + 0.1], [0, 0, 0], POST);
    gateArms.push({ data: arm.build(), pivot: gate.pivot, armLength: gate.armLength });
  }

  // --- guard booth ----------------------------------------------------------
  const boothX = ENTRY_GATE.x - 2.6;
  const boothZ = 6.4;
  shell.box([3.0, 0.16, 3.0], [boothX, 0.08, boothZ], [0, 0, 0], KERB);
  shell.box([2.7, 2.5, 2.7], [boothX, 1.3, boothZ], [0, 0, 0], rgb('#e6e2d8'));
  shell.box([2.78, 0.75, 2.78], [boothX, 1.85, boothZ], [0, 0, 0], rgb('#2b3b47'));
  shell.box([3.1, 0.16, 3.1], [boothX, 2.62, boothZ], [0, 0, 0], TRIM);

  // --- lamps ----------------------------------------------------------------
  const lampPositions = [
    [ENTRY_GATE.x - 4.5, -5.5], [ENTRY_GATE.x - 4.5, 5.5],
    [EXIT_GATE.x + 4.5, -5.5], [EXIT_GATE.x + 4.5, 5.5],
  ];
  for (const [x, z] of lampPositions) {
    shell.box([0.22, 6.2, 0.22], [x, 3.1, z], [0, 0, 0], POST);
    shell.box([0.9, 0.18, 0.9], [x, 6.15, z], [0, 0, 0], POST);
  }
  for (const [x, z] of lampPositions) {
    markings.box([0.7, 0.12, 0.7], [x, 6.0, z], [0, 0, 0], LAMP);
  }

  // --- painted lines --------------------------------------------------------
  const paintY = 0.012;
  // Aisle edge lines along both rows of bays.
  for (const side of [-1, 1]) {
    markings.floorRect(-halfWidth, side * LAYOUT.bayMouth - 0.06, halfWidth, side * LAYOUT.bayMouth + 0.06, paintY, PAINT);
  }
  // Bay dividers and numbers.
  for (const bay of BAYS) {
    const halfBay = LAYOUT.bayWidth / 2;
    for (const edge of [-halfBay, halfBay]) {
      const x0 = bay.x + edge - 0.05;
      const x1 = bay.x + edge + 0.05;
      const z0 = bay.side < 0 ? -halfDepth : LAYOUT.bayMouth;
      const z1 = bay.side < 0 ? -LAYOUT.bayMouth : halfDepth;
      markings.floorRect(x0, z0, x1, z1, paintY, PAINT);
    }
  }
  // Dashed centre line down the aisle.
  for (let x = -halfWidth + 1; x < halfWidth; x += 3.2) {
    markings.floorRect(x, -0.07, x + 1.7, 0.07, paintY, PAINT_YELLOW);
  }
  // Direction arrows in the aisle, both pointing the way traffic flows.
  for (const x of [-13.5, -3, 7.5]) {
    markings.flatPolygon([[x, -0.9], [x + 1.8, 0], [x, 0.9], [x + 0.6, 0]], paintY, PAINT);
  }
  // Stop lines in front of both barriers.
  markings.floorRect(ENTRY_GATE.stopX - 0.15, -2.4, ENTRY_GATE.stopX + 0.15, 2.4, paintY, PAINT);
  markings.floorRect(EXIT_GATE.stopX - 0.15, -2.4, EXIT_GATE.stopX + 0.15, 2.4, paintY, PAINT);
  // Hatched keep-clear area outside the entrance.
  for (let i = 0; i < 6; i++) {
    markings.floorRect(ENTRY_GATE.x - 9 + i * 1.4, 4.2, ENTRY_GATE.x - 8.4 + i * 1.4, 5.6, paintY, PAINT_YELLOW);
  }

  // --- number decals --------------------------------------------------------
  const decals = new Builder();
  for (const bay of BAYS) {
    const z = bay.side * (halfDepth - 1.15);
    decals.texturedFloorRect(bay.x - 0.85, z - 0.85, bay.x + 0.85, z + 0.85, 0.02, [1, 1, 1], atlas.uvFor(bay.number - 1));
  }

  // --- sign above the front wall --------------------------------------------
  const signBuilder = new Builder();
  const signZ = halfDepth + wallThickness + 0.02;
  signBuilder.quad(
    [-6, 3.15, signZ], [6, 3.15, signZ], [6, 4.45, signZ], [-6, 4.45, signZ],
    [0, 0, 1], [1, 1, 1], [[0, 0], [1, 0], [1, 1], [0, 1]],
  );

  return {
    groundMesh,
    slabMesh: textured.build(),
    shellMesh: shell.build(),
    markingMesh: markings.build(),
    decalMesh: decals.build(),
    gateArms,
    signMesh: signBuilder.build(),
    signTexture: signTexture(gl, 'SMART GARAGE'),
    decalTexture: atlas.texture,
  };
}
