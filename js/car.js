// car.js
// The car model is assembled from boxes and cylinders: a lower body, a cabin,
// a roof, glass, bumpers, lights and four wheels. Every car gets its own body
// mesh because the colour is baked into the vertices, but they all share one
// wheel mesh which is drawn four times with its own rotation.

import { Builder, rgb, shade } from './builder.js';

export const CAR = {
  width: 1.82,
  length: 4.3,
  wheelRadius: 0.34,
  wheelWidth: 0.24,
  wheelBase: 1.4,   // distance from the centre to each axle
  track: 0.88,      // half the distance between the left and right wheels
};

const GLASS = rgb('#2a3a45');
const DARK = rgb('#20242a');
const CHROME = rgb('#b9c0c7');
const TIRE = rgb('#181a1d');
const RIM = rgb('#c8ced4');

export const CAR_COLORS = [
  '#d94f4f', '#3f6fb5', '#e8e8ea', '#2f3a45', '#4d9e6a',
  '#e0a13c', '#8b5cb8', '#c9ccd1', '#b5382f', '#2b7f96',
];

export function buildCarBody(colorHex) {
  const color = rgb(colorHex);
  const builder = new Builder();
  const { width, length } = CAR;
  const halfWidth = width / 2;

  // Lower body, slightly narrower at the bottom to fake the tumblehome.
  builder.box([width, 0.62, length], [0, 0.63, 0], [0, 0, 0], color);
  builder.box([width - 0.16, 0.22, length - 0.3], [0, 0.34, 0], [0, 0, 0], shade(color, 0.72));

  // Bonnet and boot sit a little higher than the body sides.
  builder.box([width - 0.12, 0.1, 1.15], [0, 0.95, 1.42], [0, 0, 0], color);
  builder.box([width - 0.12, 0.1, 0.85], [0, 0.95, -1.6], [0, 0, 0], color);

  // Cabin, then the roof plate on top of it.
  builder.box([width - 0.2, 0.5, 2.15], [0, 1.19, -0.12], [0, 0, 0], color);
  builder.box([width - 0.34, 0.1, 1.85], [0, 1.47, -0.2], [0, 0, 0], shade(color, 0.94));

  // Glass: windscreen and rear window are tilted boxes, the side windows are
  // thin panels pushed just outside the cabin.
  builder.box([width - 0.3, 0.62, 0.07], [0, 1.19, 0.92], [-0.62, 0, 0], GLASS);
  builder.box([width - 0.3, 0.56, 0.07], [0, 1.19, -1.16], [0.58, 0, 0], GLASS);
  builder.box([0.04, 0.34, 1.55], [halfWidth - 0.075, 1.22, -0.16], [0, 0, 0], GLASS);
  builder.box([0.04, 0.34, 1.55], [-halfWidth + 0.075, 1.22, -0.16], [0, 0, 0], GLASS);

  // Bumpers, grille and the trim strip along the doors.
  builder.box([width + 0.02, 0.26, 0.2], [0, 0.5, length / 2 - 0.02], [0, 0, 0], DARK);
  builder.box([width + 0.02, 0.26, 0.2], [0, 0.5, -length / 2 + 0.02], [0, 0, 0], DARK);
  builder.box([0.94, 0.16, 0.06], [0, 0.72, length / 2 + 0.03], [0, 0, 0], DARK);
  builder.box([width + 0.01, 0.05, length - 1.1], [0, 0.72, 0], [0, 0, 0], shade(color, 0.6));

  // Wing mirrors.
  builder.box([0.2, 0.09, 0.09], [halfWidth + 0.06, 1.06, 0.72], [0, 0, 0], shade(color, 0.85));
  builder.box([0.2, 0.09, 0.09], [-halfWidth - 0.06, 1.06, 0.72], [0, 0, 0], shade(color, 0.85));

  // Exhaust and number plate, small details that make the silhouette read as a car.
  builder.box([0.1, 0.1, 0.14], [0.5, 0.36, -length / 2 - 0.02], [0, 0, 0], CHROME);
  builder.box([0.42, 0.13, 0.04], [0, 0.52, -length / 2 - 0.11], [0, 0, 0], rgb('#e6e6d8'));

  return builder.build();
}

// Lights are drawn with the unlit shader so they stay bright in shadow, which
// is what makes them read as lamps rather than painted plastic.
export function buildCarLights() {
  const builder = new Builder();
  const { width, length } = CAR;
  const halfWidth = width / 2;

  builder.box([0.44, 0.15, 0.07], [0.58, 0.83, length / 2 + 0.04], [0, 0, 0], rgb('#fff3d0'));
  builder.box([0.44, 0.15, 0.07], [-0.58, 0.83, length / 2 + 0.04], [0, 0, 0], rgb('#fff3d0'));
  builder.box([0.4, 0.13, 0.07], [halfWidth - 0.32, 0.86, -length / 2 - 0.04], [0, 0, 0], rgb('#d83b2f'));
  builder.box([0.4, 0.13, 0.07], [-halfWidth + 0.32, 0.86, -length / 2 - 0.04], [0, 0, 0], rgb('#d83b2f'));

  return builder.build();
}

export function buildWheel() {
  const builder = new Builder();
  const radius = CAR.wheelRadius;
  const width = CAR.wheelWidth;
  const rotation = [0, 0, Math.PI / 2]; // lay the cylinder on its side, axis along x

  builder.cylinder({ radius, height: width, rotation, color: TIRE, segments: 18 });
  builder.cylinder({ radius: radius * 0.58, height: width + 0.02, rotation, color: RIM, segments: 12 });
  // Five spokes so the rotation is actually visible when the wheel spins.
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2;
    builder.box(
      [width + 0.04, 0.06, radius * 0.95],
      [0, Math.sin(angle) * radius * 0.5, Math.cos(angle) * radius * 0.5],
      [angle, 0, 0],
      shade(RIM, 0.82),
    );
  }
  return builder.build();
}
