// camera.js
// An orbit camera: it looks at a target point and swings around it. Presets are
// just different targets and angles, and the camera eases towards them instead
// of jumping, which looks much better when a button is pressed mid-demo.

import { perspective, lookAt, multiply, clamp, damp, DEG } from './math.js';

export const VIEWS = {
  overview: { target: [-7, 1.4, 2], yaw: 2.40, pitch: 0.52, distance: 46 },
  entrance: { target: [-19, 1.2, 0], yaw: 2.93, pitch: 0.29, distance: 21 },
  aisle: { target: [1, 0.7, -1], yaw: 1.86, pitch: 0.56, distance: 18 },
  top: { target: [0, 0, 0], yaw: 1.57, pitch: 1.38, distance: 46 },
  // Used by the recording script to frame the entrance and the aisle.
  cinematic: { target: [-6, 1.2, 0], yaw: 2.60, pitch: 0.38, distance: 30 },
};

export class OrbitCamera {
  constructor(canvas) {
    this.canvas = canvas;
    this.target = [...VIEWS.overview.target];
    this.goalTarget = [...VIEWS.overview.target];
    this.yaw = VIEWS.overview.yaw;
    this.goalYaw = VIEWS.overview.yaw;
    this.pitch = VIEWS.overview.pitch;
    this.goalPitch = VIEWS.overview.pitch;
    this.distance = VIEWS.overview.distance;
    this.goalDistance = VIEWS.overview.distance;
    this.minDistance = 9;
    this.maxDistance = 90;
    this.eye = [0, 0, 0];
    this.viewProjection = new Float32Array(16);
    this.view = new Float32Array(16);
    this.projection = new Float32Array(16);
    this.autoOrbit = false;

    this.bindInput();
  }

  // Jump straight to the goal instead of easing, used by the demo recorder.
  snap() {
    this.yaw = this.goalYaw;
    this.pitch = this.goalPitch;
    this.distance = this.goalDistance;
    this.target = [...this.goalTarget];
    this.update(0.0001);
  }

  setView(name) {
    const view = VIEWS[name];
    if (!view) return;
    this.goalTarget = [...view.target];
    this.goalYaw = view.yaw;
    this.goalPitch = view.pitch;
    this.goalDistance = view.distance;
  }

  bindInput() {
    const canvas = this.canvas;
    let dragging = false;
    let lastX = 0;
    let lastY = 0;

    canvas.addEventListener('pointerdown', (event) => {
      dragging = true;
      lastX = event.clientX;
      lastY = event.clientY;
      canvas.setPointerCapture(event.pointerId);
    });

    canvas.addEventListener('pointermove', (event) => {
      if (!dragging) return;
      const dx = event.clientX - lastX;
      const dy = event.clientY - lastY;
      lastX = event.clientX;
      lastY = event.clientY;
      this.goalYaw -= dx * 0.006;
      this.goalPitch = clamp(this.goalPitch + dy * 0.005, 0.06, 1.45);
      this.yaw = this.goalYaw;
      this.pitch = this.goalPitch;
    });

    const stop = () => { dragging = false; };
    canvas.addEventListener('pointerup', stop);
    canvas.addEventListener('pointercancel', stop);
    canvas.addEventListener('pointerleave', stop);

    canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      this.goalDistance = clamp(this.goalDistance * (1 + Math.sign(event.deltaY) * 0.09), this.minDistance, this.maxDistance);
    }, { passive: false });
  }

  update(dt) {
    if (this.autoOrbit) this.goalYaw += dt * 0.09;
    this.yaw = damp(this.yaw, this.goalYaw, 6, dt);
    this.pitch = damp(this.pitch, this.goalPitch, 6, dt);
    this.distance = damp(this.distance, this.goalDistance, 6, dt);
    for (let i = 0; i < 3; i++) this.target[i] = damp(this.target[i], this.goalTarget[i], 6, dt);

    const cosPitch = Math.cos(this.pitch);
    this.eye[0] = this.target[0] + Math.cos(this.yaw) * cosPitch * this.distance;
    this.eye[1] = this.target[1] + Math.sin(this.pitch) * this.distance;
    this.eye[2] = this.target[2] + Math.sin(this.yaw) * cosPitch * this.distance;
  }

  getMatrices(aspect, fovDegrees = 48) {
    perspective(this.projection, fovDegrees * DEG, aspect, 0.4, 400);
    lookAt(this.view, this.eye, this.target, [0, 1, 0]);
    multiply(this.viewProjection, this.projection, this.view);
    return this.viewProjection;
  }
}
