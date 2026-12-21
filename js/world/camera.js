import * as THREE from 'three';
import { clamp, angleDelta } from '../util.js';

// Orbit camera rig with WASD panning, zoom, drag, and GSAP-tweened view presets.
// The rig keeps two states: `target` (what the user or a preset asked for) and `current`
// (what is on screen). `current` eases towards `target` every frame, so tweens and user
// input both stay smooth.

const gsap = window.gsap;

export const CAMERA_PRESETS = {
  orbit: { center: new THREE.Vector3(0, 0, 0), radius: 1750, phi: 0.98, theta: 0.6 },
  // View from the control tower's cab across the apron.
  // Placed just outside the cab, 55 m west of the tower, so the camera never sits inside geometry.
  tower: { center: new THREE.Vector3(-40, 20, 60), radius: 545, phi: 1.494, theta: -1.744 },
  // Low view over the stands from the south.
  apron: { center: new THREE.Vector3(0, 0, 70), radius: 430, phi: 1.1, theta: 0.0 },
  // Follow is computed each frame from the selected aircraft.
  follow: { radius: 110, phi: 1.2 }
};

const MIN_RADIUS = 30;
const MAX_RADIUS = 2600;

export class CameraRig {
  constructor(camera, dom) {
    this.camera = camera;
    this.dom = dom;
    this.mode = 'orbit';
    const p = CAMERA_PRESETS.orbit;
    this.target = { center: p.center.clone(), radius: p.radius, phi: p.phi, theta: p.theta };
    this.current = { center: p.center.clone(), radius: p.radius, phi: p.phi, theta: p.theta };
    this.keys = new Set();
    this.drag = null;
    this.followRec = null;
    this.tween = null;
    this.onModeChange = null;
    this.onPick = null;      // called with the pointer position for a click (not a drag)
    this.onHover = null;

    this.bind();
  }

  bind() {
    const el = this.dom;
    el.addEventListener('contextmenu', (e) => e.preventDefault());

    el.addEventListener('pointerdown', (e) => {
      el.setPointerCapture(e.pointerId);
      this.drag = {
        x: e.clientX, y: e.clientY, moved: 0,
        pan: e.button === 2 || e.shiftKey || e.button === 1
      };
    });

    el.addEventListener('pointermove', (e) => {
      if (!this.drag) {
        this.onHover?.(e);
        return;
      }
      const dx = e.clientX - this.drag.x;
      const dy = e.clientY - this.drag.y;
      this.drag.x = e.clientX;
      this.drag.y = e.clientY;
      this.drag.moved += Math.abs(dx) + Math.abs(dy);
      if (this.drag.moved < 4) return;
      el.classList.add('is-dragging');
      if (this.drag.pan) {
        // Pan: the ground moves with the pointer.
        const s = this.target.radius * 0.0016;
        const th = this.target.theta;
        const right = new THREE.Vector3(Math.cos(th), 0, -Math.sin(th));
        const fwd = new THREE.Vector3(-Math.sin(th), 0, -Math.cos(th));
        this.target.center.addScaledVector(right, -dx * s);
        this.target.center.addScaledVector(fwd, dy * s);
        this.leaveFollow();
      } else {
        this.target.theta -= dx * 0.005;
        this.target.phi = clamp(this.target.phi - dy * 0.004, 0.12, 1.5);
        this.leaveFollow();
      }
    });

    const end = (e) => {
      if (this.drag && this.drag.moved < 4 && e.type === 'pointerup') this.onPick?.(e);
      this.drag = null;
      el.classList.remove('is-dragging');
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);

    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      const factor = Math.exp(e.deltaY * 0.0012);
      this.target.radius = clamp(this.target.radius * factor, MIN_RADIUS, MAX_RADIUS);
    }, { passive: false });

    this._onKeyDown = (e) => {
      if (e.target.closest?.('input, textarea')) return;
      const k = e.key.toLowerCase();
      if (['w', 'a', 's', 'd', 'shift'].includes(k)) this.keys.add(k);
    };
    this._onKeyUp = (e) => this.keys.delete(e.key.toLowerCase());
    this._onBlur = () => this.keys.clear();
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
  }

  dispose() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
    gsap.killTweensOf(this.target);
  }

  /** Drops follow mode without moving the view, used when the user takes control. */
  leaveFollow() {
    if (this.mode === 'orbit') return;
    gsap.killTweensOf(this.target.center);
    gsap.killTweensOf(this.target);
    this.mode = 'orbit';
    this.followRec = null;
    this.onModeChange?.('orbit');
  }

  /** Switch view. `follow` needs an aircraft record. */
  setMode(mode, animate = true, followRec = null) {
    this.mode = mode;
    this.followRec = mode === 'follow' ? followRec : null;
    this.onModeChange?.(mode);
    if (mode === 'follow') {
      if (!this.followRec) return;
      const pos = this.followRec.object.position;
      this.tweenTo({
        center: pos.clone(),
        radius: CAMERA_PRESETS.follow.radius,
        phi: CAMERA_PRESETS.follow.phi,
        theta: this.followRec.heading + Math.PI
      }, animate);
      return;
    }
    const p = CAMERA_PRESETS[mode];
    if (!p) return;
    this.tweenTo({ center: p.center.clone(), radius: p.radius, phi: p.phi, theta: p.theta }, animate);
  }

  /** Eases the target towards values over 1.8s, leaving user-driven changes to follow. */
  tweenTo(v, animate) {
    if (!animate) {
      this.target.center.copy(v.center);
      this.target.radius = v.radius; this.target.phi = v.phi; this.target.theta = v.theta;
      this.current.center.copy(v.center);
      this.current.radius = v.radius; this.current.phi = v.phi; this.current.theta = v.theta;
      return;
    }
    gsap.killTweensOf(this.target);
    gsap.killTweensOf(this.target.center);
    gsap.to(this.target.center, { x: v.center.x, y: v.center.y, z: v.center.z, duration: 1.8, ease: 'power3.inOut' });
    gsap.to(this.target, {
      radius: v.radius,
      phi: v.phi,
      theta: this.target.theta + angleDelta(this.target.theta, v.theta),
      duration: 1.8,
      ease: 'power3.inOut'
    });
  }

  /** Per-frame update. Call once per rendered frame. */
  update(dt) {
    const t = this.target, c = this.current;

    // Keyboard panning. Typing W/A/S/D always moves the view, so it leaves follow mode.
    const pan = this.keys.size ? 1 : 0;
    if (pan) {
      const speed = c.radius * (this.keys.has('shift') ? 1.2 : 0.55) * dt;
      const s = Math.sin(t.theta), co = Math.cos(t.theta);
      const fwd = new THREE.Vector3(-s, 0, -co);
      const right = new THREE.Vector3(co, 0, -s);
      let move = new THREE.Vector3();
      if (this.keys.has('w')) move.add(fwd);
      if (this.keys.has('s')) move.sub(fwd);
      if (this.keys.has('d')) move.add(right);
      if (this.keys.has('a')) move.sub(right);
      if (move.lengthSq() > 0) {
        move.normalize().multiplyScalar(speed);
        t.center.add(move);
        this.leaveFollow();
      }
    }

    // Follow mode tracks the aircraft every frame.
    if (this.mode === 'follow' && this.followRec?.object) {
      const pos = this.followRec.object.position;
      t.center.lerp(pos, 1 - Math.exp(-dt * 6));
      t.theta += angleDelta(t.theta, this.followRec.heading + Math.PI) * (1 - Math.exp(-dt * 1.5));
    }

    // Ease the current state towards the target.
    const k = 1 - Math.exp(-dt * 7);
    c.center.lerp(t.center, k);
    c.radius += (t.radius - c.radius) * k;
    c.phi += (t.phi - c.phi) * k;
    c.theta += angleDelta(c.theta, t.theta) * k;

    const sp = Math.sin(c.phi);
    this.camera.position.set(
      c.center.x + c.radius * sp * Math.sin(c.theta),
      c.center.y + c.radius * Math.cos(c.phi),
      c.center.z + c.radius * sp * Math.cos(c.theta)
    );
    this.camera.lookAt(c.center);
    // Keep the camera above the ground even when zooming close to a hill.
    if (this.camera.position.y < 2) this.camera.position.y = 2;
  }
}
