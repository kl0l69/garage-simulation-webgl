// layout.js
// One place for every measurement of the garage, so the geometry, the parking
// bays and the driving routes can never drift apart. All units are metres and
// the floor is the y = 0 plane. x runs left to right, z runs front to back.

export const LAYOUT = {
  halfWidth: 17,        // the building spans x = -17 .. 17
  halfDepth: 10,        // and z = -10 .. 10
  wallHeight: 4.6,
  wallThickness: 0.5,
  gateHeight: 3.6,      // opening height for the entry and exit
  gateHalfWidth: 3,     // opening is 6 m wide

  aisleZ: 0,            // centre line of the driving aisle
  bayMouth: 3.5,        // where a bay starts, measured from the aisle
  bayDepth: 6.5,        // bay runs from z = 3.5 to the wall at z = 10
  bayWidth: 3.6,
  bayPitch: 3.8,
  turnRadius: 3.5,      // quarter circle used to swing into a bay
  parkOffset: 2.6,      // parked centre is this far past the bay mouth

  gateX: 19.5,          // barriers sit just outside the walls
  stopBeforeGate: 2.0,  // a car waits this far in front of a closed barrier
  spawnX: -52,
  exitX: 52,
};

// Six bays on each side of the aisle, numbered 1..12. The numbers are painted
// on the floor, so the order matters.
export const BAYS = [];
const bayXs = [-9.5, -5.7, -1.9, 1.9, 5.7, 9.5];
let number = 1;
for (const side of [-1, 1]) {
  for (const x of bayXs) {
    BAYS.push({
      number: number++,
      x,
      side,
      bayZ: side * LAYOUT.bayMouth,
      parkedZ: side * (LAYOUT.bayMouth + LAYOUT.parkOffset),
      turnX: x - LAYOUT.turnRadius,
      occupied: false,
    });
  }
}

export const ENTRY_GATE = {
  x: -LAYOUT.gateX,
  stopX: -LAYOUT.gateX - LAYOUT.stopBeforeGate,
  pivot: [-LAYOUT.gateX, 1.05, -LAYOUT.gateHalfWidth - 0.2],
  armLength: LAYOUT.gateHalfWidth * 2 + 0.4,
};

export const EXIT_GATE = {
  x: LAYOUT.gateX,
  stopX: LAYOUT.gateX + LAYOUT.stopBeforeGate,
  pivot: [LAYOUT.gateX, 1.05, -LAYOUT.gateHalfWidth - 0.2],
  armLength: LAYOUT.gateHalfWidth * 2 + 0.4,
};
