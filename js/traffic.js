// traffic.js
// The simulation itself. Each car is a small state machine: it arrives from the
// street, waits at the barrier, drives to a free bay, parks, waits a while, then
// reverses out and leaves through the exit barrier.
//
// Two rules keep the cars from driving through each other:
//   1. a queue on the approach lane, every car keeps a gap behind the one ahead
//   2. one "mover" at a time inside the garage, so only one car is ever
//      manoeuvring between the two barriers

import { Path } from './path.js';
import { LAYOUT, BAYS, ENTRY_GATE, EXIT_GATE } from './layout.js';
import { CAR_COLORS, CAR } from './car.js';

export const STATE = {
  APPROACH: 'approach',
  WAIT_ENTRY: 'waitEntry',
  DRIVE_IN: 'driveIn',
  PARKED: 'parked',
  REVERSE: 'reverse',
  TO_EXIT: 'toExit',
  LEAVE: 'leave',
  DONE: 'done',
};

const SPEED = { street: 7.5, aisle: 5.0, turn: 2.6, bay: 1.5, reverse: 1.9 };
const ACCEL = 3.0;
const DECEL = 2.3;
const QUEUE_GAP = 7.0;

// Speed a car may still have if it wants to stop exactly at stopS.
function stopCurve(s, stopS) {
  if (!isFinite(stopS)) return Infinity;
  const remaining = stopS - s;
  if (remaining <= 0) return 0;
  return Math.sqrt(2 * DECEL * remaining) + 0.1;
}

function moveToward(value, target, rate, dt) {
  if (value < target) return Math.min(target, value + rate * dt);
  return Math.max(target, value - rate * dt);
}

function buildEntryPath(bay) {
  const path = new Path();
  path.line([LAYOUT.spawnX, LAYOUT.aisleZ], [bay.turnX, LAYOUT.aisleZ]);
  path.arc(
    [bay.turnX, bay.bayZ],
    LAYOUT.turnRadius,
    bay.side < 0 ? Math.PI / 2 : -Math.PI / 2,
    0,
  );
  path.line([bay.x, bay.bayZ], [bay.x, bay.parkedZ]);
  return path;
}

function buildExitPath(bay) {
  const path = new Path();
  path.line([bay.turnX, LAYOUT.aisleZ], [LAYOUT.exitX, LAYOUT.aisleZ]);
  return path;
}

export class Traffic {
  constructor({ gateEntry, gateExit, random }) {
    this.gateEntry = gateEntry;
    this.gateExit = gateExit;
    this.random = random;
    this.cars = [];
    this.mover = null;
    this.nextId = 1;
    this.spawnTimer = 1.2;
    this.exited = 0;
    this.colorCursor = Math.floor(random() * CAR_COLORS.length);
  }

  freeBays() {
    return BAYS.filter((bay) => !bay.occupied);
  }

  // Cars pick the bay closest to the entrance, which is what people actually do.
  pickBay() {
    const free = this.freeBays();
    if (free.length === 0) return null;
    let best = free[0];
    for (const bay of free) if (bay.turnX < best.turnX) best = bay;
    return best;
  }

  nextColor() {
    this.colorCursor = (this.colorCursor + 1) % CAR_COLORS.length;
    return CAR_COLORS[this.colorCursor];
  }

  createCar(bay) {
    bay.occupied = true;
    const pathIn = buildEntryPath(bay);
    const car = {
      id: this.nextId++,
      color: this.nextColor(),
      bay,
      pathIn,
      pathOut: buildExitPath(bay),
      s: 0,
      sOut: 0,
      speed: SPEED.street,
      gateS: ENTRY_GATE.stopX - LAYOUT.spawnX,
      parkS: pathIn.length,
      turnS: bay.turnX - LAYOUT.spawnX,
      exitS: EXIT_GATE.stopX - bay.turnX,
      state: STATE.APPROACH,
      timer: 0,
      wheelSpin: 0,
      blockS: Infinity,
      pose: pathIn.sample(0),
    };
    this.cars.push(car);
    return car;
  }

  spawn() {
    // Do not drop a new car on top of one that is still queuing.
    const streetBusy = this.cars.some((car) =>
      (car.state === STATE.APPROACH || car.state === STATE.WAIT_ENTRY) && car.s < 16);
    if (streetBusy) return null;

    const bay = this.pickBay();
    if (!bay) return null;
    const car = this.createCar(bay);
    // Cars start at rest on the street, a little way out of the frame.
    car.s = 2 + this.random() * 5;
    car.speed = 0;
    car.pose = car.pathIn.sample(car.s);
    return car;
  }

  // Fill the garage with cars that are already parked, so the scene does not
  // start empty.
  prefill(count) {
    const bays = [...BAYS];
    for (let i = 0; i < count && bays.length; i++) {
      const index = Math.floor(this.random() * bays.length);
      const bay = bays.splice(index, 1)[0];
      bay.occupied = true;
      const pathIn = buildEntryPath(bay);
      this.cars.push({
        id: this.nextId++,
        color: this.nextColor(),
        bay,
        pathIn,
        pathOut: buildExitPath(bay),
        s: pathIn.length,
        sOut: 0,
        speed: 0,
        gateS: ENTRY_GATE.stopX - LAYOUT.spawnX,
        parkS: pathIn.length,
        turnS: bay.turnX - LAYOUT.spawnX,
        exitS: EXIT_GATE.stopX - bay.turnX,
        state: STATE.PARKED,
        timer: 16 + this.random() * 34,
        wheelSpin: 0,
        blockS: Infinity,
        pose: pathIn.sample(pathIn.length),
      });
    }
  }

  update(dt) {
    this.gateEntry.update(dt);
    this.gateExit.update(dt);

    // 1. queue: sort the cars still on the approach lane by how far along they are
    const lane = this.cars
      .filter((car) => car.state === STATE.APPROACH || car.state === STATE.WAIT_ENTRY || car.state === STATE.DRIVE_IN)
      .sort((a, b) => b.s - a.s);
    lane.forEach((car, index) => {
      car.blockS = index === 0 ? Infinity : lane[index - 1].s - QUEUE_GAP;
    });

    // Only one car may manoeuvre inside the garage at a time. The claim is made
    // here, before any car moves, and in a fixed order (cars leaving first, then
    // the oldest waiting car) so that no car can be starved of the aisle.
    if (this.mover === null) {
      let next = null;
      for (const car of this.cars) {
        if (car.state === STATE.REVERSE && (!next || car.id < next.id)) next = car;
      }
      if (!next) {
        for (const car of this.cars) {
          if (car.state !== STATE.WAIT_ENTRY || car.blockS < car.gateS - 0.5) continue;
          if (!next || car.id < next.id) next = car;
        }
      }
      if (next) {
        this.mover = next;
        if (next.state === STATE.WAIT_ENTRY) this.gateEntry.requestOpen();
      }
    }

    for (const car of this.cars) {
      if (car.state !== STATE.DONE) this.updateCar(car, dt);
    }

    this.cars = this.cars.filter((car) => car.state !== STATE.DONE);

    // 2. send in new cars while there is somewhere to park them
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      if (this.freeBays().length > 0 && this.cars.length < 16) this.spawn();
      this.spawnTimer = 2.4 + this.random() * 3.6;
    }
  }

  updateCar(car, dt) {
    const previousS = car.state === STATE.TO_EXIT || car.state === STATE.LEAVE ? car.sOut : car.s;

    switch (car.state) {
      case STATE.APPROACH: {
        const stopS = Math.min(car.gateS, car.blockS);
        let limit = Math.min(SPEED.street, car.pathIn.speedLimit(car.s), stopCurve(car.s, stopS));
        if (car.s > car.turnS - 10) limit = Math.min(limit, SPEED.aisle);
        car.speed = moveToward(car.speed, Math.max(0, limit), car.speed < limit ? ACCEL : DECEL, dt);
        car.s += car.speed * dt;
        if (car.s >= stopS) {
          car.s = stopS;
          car.speed = 0;
        }
        if (car.s >= car.gateS - 0.06 && car.speed < 0.08) {
          car.s = Math.max(car.s, car.gateS);
          car.speed = 0;
          car.state = STATE.WAIT_ENTRY;
        }
        break;
      }

      case STATE.WAIT_ENTRY: {
        car.speed = 0;
        if (this.mover === car && this.gateEntry.isOpen) car.state = STATE.DRIVE_IN;
        break;
      }

      case STATE.DRIVE_IN: {
        const limit = Math.min(SPEED.aisle, car.pathIn.speedLimit(car.s), stopCurve(car.s, car.parkS));
        car.speed = moveToward(car.speed, Math.max(0, limit), car.speed < limit ? ACCEL : DECEL, dt);
        car.s += car.speed * dt;
        if (car.s > car.gateS + 4.5) this.gateEntry.requestClose();
        if (car.s >= car.parkS - 0.04 && car.speed < 0.06) {
          car.s = car.parkS;
          car.speed = 0;
          car.state = STATE.PARKED;
          car.timer = 9 + this.random() * 18;
          this.mover = null;
        }
        break;
      }

      case STATE.PARKED: {
        car.speed = 0;
        car.timer -= dt;
        if (car.timer <= 0) car.state = STATE.REVERSE;
        break;
      }

      case STATE.REVERSE: {
        // Wait for the aisle to clear, then back out in one smooth movement.
        if (this.mover !== car) break;
        car.speed = moveToward(car.speed, SPEED.reverse, ACCEL, dt);
        car.s -= car.speed * dt;
        if (car.s <= car.turnS + 0.02) {
          car.s = car.turnS;
          car.speed = 0;
          car.bay.occupied = false;
          car.state = STATE.TO_EXIT;
          car.sOut = 0;
          this.gateExit.requestOpen();
        }
        break;
      }

      case STATE.TO_EXIT: {
        // The exit barrier is already lifting by the time a car gets here, so it
        // only has to stop if the arm is somehow still down. Once it is past the
        // line it keeps going: the barrier closes behind it.
        const exitClear = this.gateExit.progress > 0.5 || car.sOut >= car.exitS - 0.1;
        const limit = Math.min(SPEED.aisle, stopCurve(car.sOut, exitClear ? Infinity : car.exitS));
        car.speed = moveToward(car.speed, Math.max(0, limit), car.speed < limit ? ACCEL : DECEL, dt);
        car.sOut += car.speed * dt;
        if (car.sOut > car.exitS + 6 && this.mover === car) this.mover = null;
        if (car.sOut >= car.pathOut.length) {
          car.state = STATE.DONE;
          this.exited += 1;
          if (this.mover === car) this.mover = null;
        }
        break;
      }

      default:
        break;
    }

    // Close the exit barrier once the car is clear of it.
    if (car.state === STATE.TO_EXIT && car.sOut > car.exitS + 5) this.gateExit.requestClose();

    // Pose for rendering, plus wheel rotation from the distance covered.
    const currentS = car.state === STATE.TO_EXIT || car.state === STATE.LEAVE ? car.sOut : car.s;
    const distance = currentS - previousS;
    car.wheelSpin += distance / CAR.wheelRadius;
    car.pose = car.state === STATE.TO_EXIT || car.state === STATE.LEAVE
      ? car.pathOut.sample(car.sOut)
      : car.pathIn.sample(car.s);
  }

  get stats() {
    let parked = 0;
    let waiting = 0;
    let inside = 0;
    for (const car of this.cars) {
      if (car.state === STATE.PARKED) parked += 1;
      if (car.state === STATE.APPROACH || car.state === STATE.WAIT_ENTRY) waiting += 1;
      if (car.state !== STATE.APPROACH && car.state !== STATE.WAIT_ENTRY) inside += 1;
    }
    return {
      parked,
      waiting,
      inside,
      free: this.freeBays().length,
      capacity: BAYS.length,
      exited: this.exited,
      total: this.cars.length,
    };
  }
}
