// path.js
// Cars do not drive along free curves, they follow a route made of straight
// lines and circular arcs. That is how a real car turns into a parking bay:
// a straight approach, a quarter circle, then a short straight line into the
// spot. Because every piece is either a line or an arc the route has an exact
// length, which lets a car move at a constant speed and stop exactly where the
// bay begins.

export class Path {
  constructor() {
    this.segments = [];
    this.length = 0;
  }

  line(from, to) {
    const dx = to[0] - from[0];
    const dz = to[1] - from[1];
    const length = Math.hypot(dx, dz);
    this.segments.push({
      kind: 'line', from, to, length, start: this.length,
      direction: [dx / length, dz / length],
    });
    this.length += length;
    return this;
  }

  // Arc around `center`, going from startAngle to endAngle (radians, measured
  // in the x/z plane). Angles can run backwards, that just reverses the sweep.
  arc(center, radius, startAngle, endAngle) {
    const sweep = endAngle - startAngle;
    const length = Math.abs(sweep) * radius;
    this.segments.push({
      kind: 'arc', center, radius, startAngle, endAngle, sweep, length, start: this.length,
    });
    this.length += length;
    return this;
  }

  // Cars have to slow down for the corners, so the route can report a speed
  // limit that applies near any arc.
  speedLimit(distance) {
    let limit = Infinity;
    for (const segment of this.segments) {
      if (segment.kind !== 'arc') continue;
      const local = distance - segment.start;
      if (local > -3 && local < segment.length + 3) limit = Math.min(limit, 2.2);
    }
    return limit;
  }

  // Returns position and heading at a distance along the route. Heading is the
  // angle for the car model, which faces +z when its heading is 0:
  // forward = (sin(heading), cos(heading)) in the x/z plane.
  sample(distance) {
    const s = Math.max(0, Math.min(this.length, distance));
    let segment = this.segments[this.segments.length - 1];
    for (const candidate of this.segments) {
      if (s <= candidate.start + candidate.length) {
        segment = candidate;
        break;
      }
    }
    const t = segment.length > 1e-6 ? (s - segment.start) / segment.length : 1;

    if (segment.kind === 'line') {
      const x = segment.from[0] + (segment.to[0] - segment.from[0]) * t;
      const z = segment.from[1] + (segment.to[1] - segment.from[1]) * t;
      return { x, z, heading: Math.atan2(segment.direction[0], segment.direction[1]) };
    }

    const angle = segment.startAngle + segment.sweep * t;
    const x = segment.center[0] + Math.cos(angle) * segment.radius;
    const z = segment.center[1] + Math.sin(angle) * segment.radius;
    const direction = Math.sign(segment.sweep);
    const tx = -Math.sin(angle) * direction;
    const tz = Math.cos(angle) * direction;
    return { x, z, heading: Math.atan2(tx, tz) };
  }
}
