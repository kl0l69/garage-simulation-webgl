// drive.js
// The car the player drives: a small bicycle model, a collision push-out
// against the walls and the other cars, and the bay check that decides when
// the car is parked.

import { LAYOUT, BAYS } from './layout.js';

const HALF_LENGTH = 1.25; // the two collision circles sit here
const RADIUS = 1.0;       // and have this radius
const WHEEL_BASE = 2.8;

const MAX_SPEED = 10;
const MAX_REVERSE = 4.5;
const ACCEL = 6.5;
const BRAKE = 12;
const REVERSE_ACCEL = 4.5;
const DRAG = 3.2;
const STEER_MAX = 0.6;

export class PlayerCar {
  constructor() {
    this.onPark = null;
    this.reset();
  }

  reset() {
    this.x = -14.5;
    this.z = 0;
    this.heading = Math.PI / 2; // nose pointing into the garage
    this.speed = 0;
    this.steer = 0;
    this.wheelSpin = 0;
    this.inBay = 0;
    this.parkedBay = 0;
    this.parks = 0;
    this.bump = 0;
    this.hitThisFrame = false;
  }

  update(dt, input, cars) {
    const throttle = input.throttle || 0;

    if (throttle > 0) {
      this.speed += ACCEL * dt;
    } else if (throttle < 0) {
      this.speed -= (this.speed > 0.2 ? BRAKE : REVERSE_ACCEL) * dt;
    } else {
      const drop = DRAG * dt;
      if (Math.abs(this.speed) <= drop) this.speed = 0;
      else this.speed -= Math.sign(this.speed) * drop;
    }
    this.speed = Math.max(-MAX_REVERSE, Math.min(MAX_SPEED, this.speed));

    const steerTarget = (input.steer || 0) * STEER_MAX;
    this.steer += (steerTarget - this.steer) * Math.min(1, dt * 6);

    // Bicycle model: the heading turns around the rear axle, so the car
    // needs speed to turn and cannot spin on the spot.
    this.heading += (this.speed / WHEEL_BASE) * Math.tan(this.steer) * dt;

    this.x += Math.sin(this.heading) * this.speed * dt;
    this.z += Math.cos(this.heading) * this.speed * dt;
    this.wheelSpin += (this.speed * dt) / 0.34;

    this.bump *= Math.exp(-6 * dt);
    this.hitThisFrame = false;
    this.resolve(cars);
    this.checkParking();
  }

  // Push the car out of anything it overlaps. Two circles along the body
  // are enough at these speeds and keep the test cheap.
  resolve(cars) {
    const minX = -LAYOUT.halfWidth + 0.55;
    const maxX = LAYOUT.halfWidth - 0.55;
    const minZ = -LAYOUT.halfDepth + 0.55;
    const maxZ = LAYOUT.halfDepth - 0.55;

    for (const offset of [HALF_LENGTH, -HALF_LENGTH]) {
      let cx = this.x + Math.sin(this.heading) * offset;
      let cz = this.z + Math.cos(this.heading) * offset;

      const clampedX = Math.min(maxX - RADIUS, Math.max(minX + RADIUS, cx));
      const clampedZ = Math.min(maxZ - RADIUS, Math.max(minZ + RADIUS, cz));
      if (clampedX !== cx || clampedZ !== cz) {
        this.x += clampedX - cx;
        this.z += clampedZ - cz;
        cx = clampedX;
        cz = clampedZ;
        this.bumpOff();
      }

      for (const car of cars) {
        const dx = cx - car.pose.x;
        const dz = cz - car.pose.z;
        const distance = Math.hypot(dx, dz);
        const minimum = RADIUS + 1.25;
        if (distance > 1e-4 && distance < minimum) {
          const push = minimum - distance;
          this.x += (dx / distance) * push;
          this.z += (dz / distance) * push;
          cx += (dx / distance) * push;
          cz += (dz / distance) * push;
          this.bumpOff();
        }
      }
    }
  }

  // A bump kills most of the speed and nudges the car back, instead of
  // passing through the obstacle.
  bumpOff() {
    if (this.hitThisFrame) return;
    this.hitThisFrame = true;
    this.bump = Math.min(1, Math.abs(this.speed) / 6);
    this.speed *= -0.18;
  }

  checkParking() {
    let found = 0;
    for (const bay of BAYS) {
      if (Math.abs(this.x - bay.x) > 1.7) continue;
      const side = Math.sign(bay.bayZ);
      const low = Math.min(side * LAYOUT.bayMouth, side * (LAYOUT.halfDepth - 0.7));
      const high = Math.max(side * LAYOUT.bayMouth, side * (LAYOUT.halfDepth - 0.7));
      if (this.z < low || this.z > high) continue;
      found = bay.number;
      break;
    }

    const aligned = Math.abs(Math.cos(this.heading)) > 0.9;
    const stopped = Math.abs(this.speed) < 0.35;

    if (found && aligned && stopped) {
      if (this.inBay !== found) {
        this.inBay = found;
        this.parkedBay = found;
        this.parks += 1;
        if (this.onPark) this.onPark(found, this.parks);
      }
    } else if (!found) {
      this.inBay = 0;
    }
  }
}
