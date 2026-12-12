// main.js
// Ties everything together: creates the WebGL context, builds the scene,
// runs the simulation on a fixed time step and draws three passes
// (shadow map, sky, then the lit scene with its unlit extras).

import {
  compose, identity, lookAt, ortho, multiply, normalMatrix, translation, rotationX, makeRandom,
} from './math.js';
import { createProgram, createMesh, createShadowTarget } from './gl.js';
import {
  depthVertex, depthFragment,
  litVertex, litFragment,
  unlitVertex, unlitFragment,
  skyVertex, skyFragment,
} from './shaders.js';
import { asphaltTexture, concreteTexture, numberAtlas } from './textures.js';
import { buildGarage, Gate } from './garage.js';
import { buildCarBody, buildCarLights, buildWheel, CAR } from './car.js';
import { Builder } from './builder.js';
import { OrbitCamera, VIEWS } from './camera.js';
import { Traffic } from './traffic.js';
import { PlayerCar } from './drive.js';
import { Hud } from './hud.js';

// --- scene constants --------------------------------------------------------
const LIGHT_DIRECTION = normalize([0.46, -0.80, -0.40]); // the way the sunlight travels
const SUN_COLOR = [1.16, 1.07, 0.90];
const SKY_AMBIENT = [0.33, 0.39, 0.49];
const GROUND_AMBIENT = [0.12, 0.11, 0.10];
const FOG_COLOR = [0.76, 0.82, 0.88];
const SKY_TOP = [0.24, 0.45, 0.68];
const SKY_BOTTOM = [0.80, 0.85, 0.89];
const SKY_HORIZON = [0.98, 0.90, 0.78];

const IDENTITY = identity(new Float32Array(16));
const IDENTITY3 = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
const WHITE = [1, 1, 1, 1];

function normalize(vector) {
  const length = Math.hypot(vector[0], vector[1], vector[2]) || 1;
  return [vector[0] / length, vector[1] / length, vector[2] / length];
}

function skyGeometry() {
  const builder = new Builder();
  builder.triangle([-1, -1, 0], [3, -1, 0], [-1, 3, 0], [0, 0, 1], [1, 1, 1]);
  return builder.build();
}

class GarageApp {
  constructor(canvas) {
    this.canvas = canvas;
    const params = new URLSearchParams(window.location.search);
    this.demoMode = params.has('demo');
    // Recording mode: the simulation only advances when the recorder asks it to,
    // so a clip can be captured frame by frame. The interface stays visible
    // unless nohud is passed.
    if (this.demoMode && params.has('nohud')) document.body.classList.add('demo');

    this.paused = false;
    this.timeScale = 1;
    this.shadowsEnabled = true;
    this.simTime = 0;
    this.lastFrame = 0;
    this.fps = 60;
    this.hudTimer = 0;
    this.carMeshes = new Map();

    this.scratch = {
      model: new Float32Array(16),
      wheel: new Float32Array(16),
      temp: new Float32Array(16),
      normal: new Float32Array(9),
    };
  }

  start() {
    try {
      this.init();
    } catch (error) {
      const box = document.getElementById('error');
      box.hidden = false;
      box.textContent = String(error && error.stack ? error.stack : error);
      document.getElementById('loading').classList.add('hidden');
      console.error(error);
      return;
    }
    document.getElementById('loading').classList.add('hidden');
    if (this.demoMode) {
      this.render();
    } else {
      requestAnimationFrame(this.frame);
    }
  }

  init() {
    const gl = this.canvas.getContext('webgl2', {
      antialias: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    if (!gl) throw new Error('WebGL 2 is not available in this browser.');
    this.gl = gl;

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.disable(gl.CULL_FACE);
    gl.clearColor(0.09, 0.12, 0.16, 1);

    this.programs = {
      lit: createProgram(gl, litVertex, litFragment, 'lit'),
      unlit: createProgram(gl, unlitVertex, unlitFragment, 'unlit'),
      depth: createProgram(gl, depthVertex, depthFragment, 'depth'),
      sky: createProgram(gl, skyVertex, skyFragment, 'sky'),
    };

    this.shadow = createShadowTarget(gl, 2048);

    const atlas = numberAtlas(gl);
    const textures = { asphalt: asphaltTexture(gl), concrete: concreteTexture(gl) };
    this.atlas = atlas;
    this.textures = textures;

    const garage = buildGarage(gl, { ...textures, atlas });
    this.garage = garage;
    this.meshes = {
      ground: createMesh(gl, garage.groundMesh),
      slab: createMesh(gl, garage.slabMesh),
      shell: createMesh(gl, garage.shellMesh),
      markings: createMesh(gl, garage.markingMesh),
      decals: createMesh(gl, garage.decalMesh),
      sign: createMesh(gl, garage.signMesh),
      wheel: createMesh(gl, buildWheel()),
      sky: createMesh(gl, skyGeometry()),
    };

    const [entryArm, exitArm] = garage.gateArms;
    this.gateEntryMesh = createMesh(gl, entryArm.data);
    this.gateExitMesh = createMesh(gl, exitArm.data);
    this.gateEntry = new Gate(entryArm);
    this.gateExit = new Gate(exitArm);

    // The light looks at the garage from a fixed direction. An orthographic
    // projection is right here because sunlight is parallel.
    this.lightViewProjection = new Float32Array(16);
    const lightView = new Float32Array(16);
    const lightProjection = new Float32Array(16);
    const lightEye = [
      -LIGHT_DIRECTION[0] * 80,
      -LIGHT_DIRECTION[1] * 80,
      -LIGHT_DIRECTION[2] * 80,
    ];
    lookAt(lightView, lightEye, [0, 0, 0], [0, 1, 0]);
    ortho(lightProjection, -44, 44, -44, 44, 1, 200);
    multiply(this.lightViewProjection, lightProjection, lightView);

    // Seeded randomness: the same page load always produces the same traffic.
    this.random = makeRandom(20260712);
    this.traffic = new Traffic({
      gateEntry: this.gateEntry,
      gateExit: this.gateExit,
      random: this.random,
    });
    this.traffic.prefill(6);

    // The car Mohammed drives, plus its meshes. It is drawn like the
    // simulated cars but it is not part of the traffic system.
    this.player = new PlayerCar();
    this.driving = false;
    this.chaseCamera = true;
    this.driveInput = { throttle: 0, steer: 0 };
    this.padInput = { up: false, down: false, left: false, right: false };
    this.keysDown = new Set();
    this.playerMeshes = {
      body: createMesh(gl, buildCarBody('#e2571f')),
      lights: createMesh(gl, buildCarLights()),
    };
    this.player.onPark = (bay, parks) => {
      this.hud.setParks(parks);
      this.hud.showParked(bay, parks);
    };
    window.addEventListener('keydown', (event) => this.onKey(event, true));
    window.addEventListener('keyup', (event) => this.onKey(event, false));

    this.camera = new OrbitCamera(this.canvas);
    const requestedView = new URLSearchParams(window.location.search).get('view');
    this.camera.setView(requestedView && VIEWS[requestedView] ? requestedView : 'overview');
    this.camera.snap();

    this.hud = new Hud({
      onView: (name) => this.camera.setView(name),
      onPause: () => {
        this.paused = !this.paused;
        this.hud.setPaused(this.paused);
      },
      onSpeed: () => {
        this.timeScale = this.timeScale === 1 ? 2 : this.timeScale === 2 ? 4 : 1;
        this.hud.setSpeed(this.timeScale);
      },
      onSpawn: () => this.traffic.spawn(),
      onOrbit: () => {
        this.camera.autoOrbit = !this.camera.autoOrbit;
        this.hud.setOrbit(this.camera.autoOrbit);
      },
      onShadows: () => {
        this.shadowsEnabled = !this.shadowsEnabled;
        this.hud.setShadows(this.shadowsEnabled);
      },
      onDrive: () => this.toggleDriving(),
      onCamera: () => this.toggleChase(),
      onDrivePad: (direction, pressed) => {
        this.padInput[direction] = pressed;
        this.updateDriveInput();
      },
    });

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  // --- driving --------------------------------------------------------------

  onKey(event, down) {
    const code = event.code;
    if (down && code === 'KeyE') {
      this.toggleDriving();
      event.preventDefault();
      return;
    }
    if (down && code === 'KeyC' && this.driving) {
      this.toggleChase();
      event.preventDefault();
      return;
    }
    if (!this.driving) return;
    const drivingKeys = [
      'KeyW', 'KeyS', 'KeyA', 'KeyD',
      'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
    ];
    if (drivingKeys.indexOf(code) === -1) return;
    event.preventDefault();
    if (down) this.keysDown.add(code);
    else this.keysDown.delete(code);
    this.updateDriveInput();
  }

  updateDriveInput() {
    const keys = this.keysDown;
    const forward = keys.has('KeyW') || keys.has('ArrowUp') || this.padInput.up;
    const back = keys.has('KeyS') || keys.has('ArrowDown') || this.padInput.down;
    const left = keys.has('KeyA') || keys.has('ArrowLeft') || this.padInput.left;
    const right = keys.has('KeyD') || keys.has('ArrowRight') || this.padInput.right;
    this.driveInput.throttle = (forward ? 1 : 0) - (back ? 1 : 0);
    this.driveInput.steer = (left ? 1 : 0) - (right ? 1 : 0);
  }

  toggleDriving() {
    this.driving = !this.driving;
    this.keysDown.clear();
    this.padInput = { up: false, down: false, left: false, right: false };
    this.updateDriveInput();
    this.hud.setDriving(this.driving);
    if (this.driving) {
      this.player.reset();
      this.chaseCamera = true;
      this.hud.setChaseCamera(true);
    } else {
      this.camera.setView('overview');
    }
  }

  toggleChase() {
    if (!this.driving) return;
    this.chaseCamera = !this.chaseCamera;
    this.hud.setChaseCamera(this.chaseCamera);
    if (!this.chaseCamera) this.camera.setView('aisle');
  }

  resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.floor(this.canvas.clientWidth * ratio));
    const height = Math.max(1, Math.floor(this.canvas.clientHeight * ratio));
    if (width !== this.canvas.width || height !== this.canvas.height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
  }

  frame = (now) => {
    const seconds = now / 1000;
    let dt = this.lastFrame ? seconds - this.lastFrame : 1 / 60;
    this.lastFrame = seconds;
    dt = Math.min(dt, 0.1);
    this.fps = this.fps * 0.9 + (1 / Math.max(dt, 1e-4)) * 0.1;

    if (!this.paused) this.step(dt * this.timeScale);

    if (this.driving) {
      this.player.update(dt * this.timeScale, this.driveInput, this.traffic.cars);
      if (this.chaseCamera) {
        const car = this.player;
        this.camera.autoOrbit = false;
        this.camera.goalTarget = [car.x, 1.2, car.z];
        this.camera.goalYaw = Math.atan2(-Math.cos(car.heading), -Math.sin(car.heading));
        this.camera.goalPitch = 0.34;
        this.camera.goalDistance = 9.5;
      }
    }

    this.camera.update(dt);
    this.render();

    this.hudTimer += dt;
    if (this.hudTimer > 0.15) {
      this.hudTimer = 0;
      this.hud.setStats(this.traffic.stats, this.simTime);
      this.hud.setFps(this.fps);
    }
    requestAnimationFrame(this.frame);
  };

  // Fixed sub steps keep the physics stable no matter the frame rate, and make
  // the simulation repeatable for the demo recordings.
  step(dt) {
    const maxStep = 1 / 60;
    let remaining = dt;
    let guard = 0;
    while (remaining > 1e-6 && guard++ < 40) {
      const slice = Math.min(maxStep, remaining);
      this.traffic.update(slice);
      this.simTime += slice;
      remaining -= slice;
    }
  }

  simulateTo(target) {
    const maxStep = 1 / 60;
    let guard = 0;
    while (this.simTime < target - 1e-6 && guard++ < 40000) {
      const slice = Math.min(maxStep, target - this.simTime);
      this.traffic.update(slice);
      this.simTime += slice;
    }
    this.render();
  }

  // --- drawing helpers ------------------------------------------------------
  drawMesh(mesh) {
    const gl = this.gl;
    gl.bindVertexArray(mesh.vao);
    gl.drawElements(gl.TRIANGLES, mesh.indexCount, gl.UNSIGNED_SHORT, 0);
  }

  gateModel(gate, out) {
    translation(out, gate.pivot[0], gate.pivot[1], gate.pivot[2]);
    rotationX(this.scratch.temp, gate.angle);
    multiply(out, out, this.scratch.temp);
    return out;
  }

  carMeshesFor(car) {
    let meshes = this.carMeshes.get(car.id);
    if (!meshes) {
      const gl = this.gl;
      meshes = {
        body: createMesh(gl, buildCarBody(car.color)),
        lights: createMesh(gl, buildCarLights()),
      };
      this.carMeshes.set(car.id, meshes);
    }
    return meshes;
  }

  pruneCarMeshes() {
    if (this.carMeshes.size < 24) return;
    const live = new Set(this.traffic.cars.map((car) => car.id));
    for (const [id, meshes] of this.carMeshes) {
      if (live.has(id)) continue;
      this.gl.deleteVertexArray(meshes.body.vao);
      this.gl.deleteVertexArray(meshes.lights.vao);
      this.carMeshes.delete(id);
    }
  }

  setLitUniforms(viewProjection) {
    const gl = this.gl;
    const u = this.programs.lit.uniforms;
    gl.uniformMatrix4fv(u.uViewProj, false, viewProjection);
    gl.uniformMatrix4fv(u.uLightViewProj, false, this.lightViewProjection);
    gl.uniform3fv(u.uCameraPos, this.camera.eye);
    gl.uniform3fv(u.uLightDir, LIGHT_DIRECTION);
    gl.uniform3fv(u.uSunColor, SUN_COLOR);
    gl.uniform3fv(u.uSkyColor, SKY_AMBIENT);
    gl.uniform3fv(u.uGroundColor, GROUND_AMBIENT);
    gl.uniform3fv(u.uFogColor, FOG_COLOR);
    gl.uniform1f(u.uFogDensity, 0.000035);
    gl.uniform1f(u.uShadowStrength, this.shadowsEnabled ? 0.82 : 0.0);
    gl.uniform1f(u.uAlpha, 1.0);
    gl.uniform1f(u.uTexRepeat, 1.0);
    gl.uniform1i(u.uShadowMap, 0);
    gl.uniform1i(u.uTexture, 1);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.shadow.texture);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  drawLit(mesh, { texture = null, specular = 0.2, shininess = 24 } = {}) {
    const gl = this.gl;
    const u = this.programs.lit.uniforms;
    if (texture) {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.uniform1f(u.uUseTexture, 1.0);
    } else {
      gl.uniform1f(u.uUseTexture, 0.0);
    }
    gl.uniform1f(u.uSpecular, specular);
    gl.uniform1f(u.uShininess, shininess);
    this.drawMesh(mesh);
  }

  render() {
    const gl = this.gl;
    if (!gl) return;
    const width = this.canvas.width;
    const height = this.canvas.height;
    if (!width || !height) return;

    this.pruneCarMeshes();
    for (const car of this.traffic.cars) this.carMeshesFor(car);

    const viewProjection = this.camera.getMatrices(width / height);
    const { model, wheel, normal } = this.scratch;

    // ---- pass 1: depth from the light -------------------------------------
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadow.framebuffer);
    gl.viewport(0, 0, this.shadow.size, this.shadow.size);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    // Rendering only the back faces into the shadow map means the stored depth
    // is always the far side of a solid, so a lit face can never shadow itself.
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.FRONT);

    const depth = this.programs.depth;
    gl.useProgram(depth.program);
    gl.uniformMatrix4fv(depth.uniforms.uLightViewProj, false, this.lightViewProjection);
    gl.uniformMatrix4fv(depth.uniforms.uModel, false, IDENTITY);
    this.drawMesh(this.meshes.shell);

    for (const car of this.traffic.cars) {
      compose(model, [car.pose.x, 0, car.pose.z], [0, car.pose.heading, 0]);
      gl.uniformMatrix4fv(depth.uniforms.uModel, false, model);
      this.drawMesh(this.carMeshes.get(car.id).body);
    }

    compose(model, [this.player.x, 0, this.player.z], [0, this.player.heading, 0]);
    gl.uniformMatrix4fv(depth.uniforms.uModel, false, model);
    this.drawMesh(this.playerMeshes.body);

    for (const [gate, mesh] of [[this.gateEntry, this.gateEntryMesh], [this.gateExit, this.gateExitMesh]]) {
      gl.uniformMatrix4fv(depth.uniforms.uModel, false, this.gateModel(gate, model));
      this.drawMesh(mesh);
    }
    gl.disable(gl.CULL_FACE);

    // ---- pass 2: sky -------------------------------------------------------
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, width, height);
    gl.clearColor(0.09, 0.12, 0.16, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    const sky = this.programs.sky;
    gl.useProgram(sky.program);
    gl.uniform3fv(sky.uniforms.uTopColor, SKY_TOP);
    gl.uniform3fv(sky.uniforms.uBottomColor, SKY_BOTTOM);
    gl.uniform3fv(sky.uniforms.uHorizonColor, SKY_HORIZON);
    this.drawMesh(this.meshes.sky);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);

    // ---- pass 3: lit scene -------------------------------------------------
    const lit = this.programs.lit;
    gl.useProgram(lit.program);
    this.setLitUniforms(viewProjection);
    gl.uniformMatrix4fv(lit.uniforms.uModel, false, IDENTITY);
    gl.uniformMatrix3fv(lit.uniforms.uNormalMat, false, IDENTITY3);

    this.drawLit(this.meshes.ground, { texture: this.textures.asphalt, specular: 0.06, shininess: 8 });
    this.drawLit(this.meshes.slab, { texture: this.textures.concrete, specular: 0.1, shininess: 12 });
    this.drawLit(this.meshes.shell, { specular: 0.22, shininess: 26 });

    for (const car of this.traffic.cars) {
      const meshes = this.carMeshes.get(car.id);
      compose(model, [car.pose.x, 0, car.pose.z], [0, car.pose.heading, 0]);
      normalMatrix(normal, model);
      gl.uniformMatrix4fv(lit.uniforms.uModel, false, model);
      gl.uniformMatrix3fv(lit.uniforms.uNormalMat, false, normal);
      gl.uniform1f(lit.uniforms.uUseTexture, 0.0);
      gl.uniform1f(lit.uniforms.uSpecular, 0.85);
      gl.uniform1f(lit.uniforms.uShininess, 46);
      this.drawMesh(meshes.body);

      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          translation(this.scratch.temp, sx * CAR.track, CAR.wheelRadius, sz * CAR.wheelBase);
          multiply(wheel, model, this.scratch.temp);
          rotationX(this.scratch.temp, car.wheelSpin);
          multiply(wheel, wheel, this.scratch.temp);
          normalMatrix(normal, wheel);
          gl.uniformMatrix4fv(lit.uniforms.uModel, false, wheel);
          gl.uniformMatrix3fv(lit.uniforms.uNormalMat, false, normal);
          gl.uniform1f(lit.uniforms.uSpecular, 0.3);
          gl.uniform1f(lit.uniforms.uShininess, 18);
          this.drawMesh(this.meshes.wheel);
        }
      }
    }

    // The player's car, drawn with the same materials as the others.
    compose(model, [this.player.x, 0, this.player.z], [0, this.player.heading, 0]);
    normalMatrix(normal, model);
    gl.uniformMatrix4fv(lit.uniforms.uModel, false, model);
    gl.uniformMatrix3fv(lit.uniforms.uNormalMat, false, normal);
    gl.uniform1f(lit.uniforms.uUseTexture, 0.0);
    gl.uniform1f(lit.uniforms.uSpecular, 0.85);
    gl.uniform1f(lit.uniforms.uShininess, 46);
    this.drawMesh(this.playerMeshes.body);

    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        translation(this.scratch.temp, sx * CAR.track, CAR.wheelRadius, sz * CAR.wheelBase);
        multiply(wheel, model, this.scratch.temp);
        rotationX(this.scratch.temp, this.player.wheelSpin);
        multiply(wheel, wheel, this.scratch.temp);
        normalMatrix(normal, wheel);
        gl.uniformMatrix4fv(lit.uniforms.uModel, false, wheel);
        gl.uniformMatrix3fv(lit.uniforms.uNormalMat, false, normal);
        gl.uniform1f(lit.uniforms.uSpecular, 0.3);
        gl.uniform1f(lit.uniforms.uShininess, 18);
        this.drawMesh(this.meshes.wheel);
      }
    }

    gl.uniformMatrix3fv(lit.uniforms.uNormalMat, false, IDENTITY3);
    gl.uniform1f(lit.uniforms.uSpecular, 0.3);
    gl.uniform1f(lit.uniforms.uShininess, 24);
    for (const [gate, mesh] of [[this.gateEntry, this.gateEntryMesh], [this.gateExit, this.gateExitMesh]]) {
      gl.uniformMatrix4fv(lit.uniforms.uModel, false, this.gateModel(gate, model));
      this.drawMesh(mesh);
    }

    // ---- pass 4: unlit extras ---------------------------------------------
    const unlit = this.programs.unlit;
    gl.useProgram(unlit.program);
    gl.uniformMatrix4fv(unlit.uniforms.uViewProj, false, viewProjection);
    gl.uniformMatrix4fv(unlit.uniforms.uModel, false, IDENTITY);
    gl.uniform1i(unlit.uniforms.uTexture, 1);
    gl.uniform1f(unlit.uniforms.uUseTexture, 0.0);
    gl.uniform4fv(unlit.uniforms.uTint, WHITE);
    this.drawMesh(this.meshes.markings);

    for (const car of this.traffic.cars) {
      const meshes = this.carMeshes.get(car.id);
      compose(model, [car.pose.x, 0, car.pose.z], [0, car.pose.heading, 0]);
      gl.uniformMatrix4fv(unlit.uniforms.uModel, false, model);
      this.drawMesh(meshes.lights);
    }

    compose(model, [this.player.x, 0, this.player.z], [0, this.player.heading, 0]);
    gl.uniformMatrix4fv(unlit.uniforms.uModel, false, model);
    this.drawMesh(this.playerMeshes.lights);

    gl.uniformMatrix4fv(unlit.uniforms.uModel, false, IDENTITY);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.garage.signTexture);
    gl.uniform1f(unlit.uniforms.uUseTexture, 1.0);
    this.drawMesh(this.meshes.sign);

    // Painted bay numbers sit a couple of centimetres above the slab, so they
    // are drawn last with blending and a polygon offset to stop them flickering.
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(-1, -2);
    gl.bindTexture(gl.TEXTURE_2D, this.atlas.texture);
    this.drawMesh(this.meshes.decals);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.depthMask(true);
    gl.disable(gl.BLEND);

    gl.bindVertexArray(null);

    // In recording mode there is no animation loop, so refresh the interface here.
    if (this.demoMode) {
      this.hud.setStats(this.traffic.stats, this.simTime);
      this.hud.setFps(60);
    }
  }
}

const canvas = document.getElementById('scene');
const app = new GarageApp(canvas);
app.start();
window.garageApp = app;
