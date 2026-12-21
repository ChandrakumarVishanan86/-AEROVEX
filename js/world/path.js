// Polyline path with arc-length sampling. Used by ground vehicles and by aircraft
// in the flight simulation.
//
// Each point is {x, y?, z, v?, reverse?, label?}:
//   v        target speed (m/s) at this point; interpolated along the segment that follows
//   reverse  the aircraft moves tail-first on the segment that starts here (pushback)
//   label    phase name for the segment that starts here

export class PathFollower {
  /**
   * @param {Array<object>} points
   * @param {{closed?: boolean}} [opts] closed paths wrap around at the end
   */
  constructor(points, opts = {}) {
    if (points.length < 2) throw new Error('PathFollower needs at least two points');
    const pts = points.map((p) => ({ x: p.x, y: p.y ?? 0, z: p.z }));
    this.speeds = points.map((p) => p.v ?? null);
    this.flags = points.map((p) => !!p.reverse);
    this.labels = points.map((p) => p.label ?? null);
    if (opts.closed) {
      pts.push({ ...pts[0] });
      this.speeds.push(this.speeds[0]);
      this.flags.push(this.flags[0]);
      this.labels.push(this.labels[0]);
    }
    this.points = pts;
    this.closed = !!opts.closed;
    this.cum = [0];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      this.cum.push(this.cum[i - 1] + Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z));
    }
    this.total = this.cum[this.cum.length - 1];
    this.out = { x: 0, y: 0, z: 0, heading: 0, pitch: 0, seg: 0, t: 0, v: null, reverse: false, label: null };
  }

  /** Sample the path at arc length s. Returns a shared object; copy it if you keep it. */
  sample(s) {
    if (this.closed) s = ((s % this.total) + this.total) % this.total;
    else s = Math.min(Math.max(0, s), this.total);

    // Binary search for the segment that contains s.
    let lo = 0, hi = this.cum.length - 2;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.cum[mid] <= s) lo = mid; else hi = mid - 1;
    }
    const i = lo;
    const a = this.points[i], b = this.points[i + 1];
    const segLen = this.cum[i + 1] - this.cum[i] || 1e-6;
    const t = (s - this.cum[i]) / segLen;
    const o = this.out;
    o.x = a.x + (b.x - a.x) * t;
    o.y = a.y + (b.y - a.y) * t;
    o.z = a.z + (b.z - a.z) * t;
    o.heading = Math.atan2(b.x - a.x, b.z - a.z);
    const horiz = Math.hypot(b.x - a.x, b.z - a.z) || 1e-6;
    o.pitch = Math.atan2(b.y - a.y, horiz);
    o.seg = i;
    o.t = t;
    const va = this.speeds[i], vb = this.speeds[i + 1];
    o.v = va != null && vb != null ? va + (vb - va) * t : (va ?? vb ?? null);
    o.reverse = this.flags[i];
    o.label = this.labels[i];
    return o;
  }
}
