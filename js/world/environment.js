import * as THREE from 'three';
import { M, G } from './materials.js';

// GSAP is loaded as a classic script in index.html, so it is available as a global.
const gsap = window.gsap;
import { mulberry32 } from '../util.js';

// Time-of-day and weather environment: sky dome, stars, sun/moon light, clouds, rain, fog.
// Transitions tween a blend between two presets, so colours and intensities move smoothly.

const PRESETS = {
  day: {
    top: 0x2c6fb5, horizon: 0xbcd8ea, bottom: 0x3a4a5c,
    sunElev: 56, sunAz: 210, sunColor: 0xfff1dc, sunInt: 2.6,
    hemiSky: 0xcfe4f5, hemiGround: 0x3b4a3c, hemiInt: 0.9,
    stars: 0, glow: 0.55, nightLights: 0, cloud: 0xffffff, cloudOpacity: 0.85
  },
  dusk: {
    top: 0x2b2f5e, horizon: 0xf2966a, bottom: 0x2d2433,
    sunElev: 7, sunAz: 285, sunColor: 0xffa67a, sunInt: 1.8,
    hemiSky: 0xf0b49a, hemiGround: 0x2a2630, hemiInt: 0.55,
    stars: 0.25, glow: 1.0, nightLights: 0.55, cloud: 0xffc9a8, cloudOpacity: 0.8
  },
  night: {
    top: 0x03060d, horizon: 0x14233d, bottom: 0x05070c,
    sunElev: 38, sunAz: 30, sunColor: 0x9fb8ec, sunInt: 0.9,   // the moon: kept above the horizon
    hemiSky: 0x2a3d63, hemiGround: 0x0a0d14, hemiInt: 0.3,
    stars: 1, glow: 0, nightLights: 1, cloud: 0x3a4658, cloudOpacity: 0.7
  }
};

const WEATHER = {
  clear: { fog: 0.00016, tint: 0x000000, tintAmt: 0, rain: 0, cloudTint: 0, sunMul: 1, hemiMul: 1 },
  rain: { fog: 0.00075, tint: 0x6d7a8a, tintAmt: 0.35, rain: 1, cloudTint: 0.5, sunMul: 0.45, hemiMul: 0.9 },
  fog: { fog: 0.0042, tint: 0xc9d2da, tintAmt: 0.6, rain: 0, cloudTint: 0.2, sunMul: 0.5, hemiMul: 1.3 }
};

const RAIN_COUNT = 7000;
const RAIN_BOX = { x: 900, y: 320, z: 900 };

export class Environment {
  constructor(scene, dirLight, hemiLight) {
    this.scene = scene;
    this.dirLight = dirLight;
    this.hemi = hemiLight;
    this.time = 'day';
    this.weather = 'clear';
    this.center = new THREE.Vector3();
    this.cur = this.snapshot(PRESETS.day, WEATHER.clear);
    this._blend = { t: 1 };

    this.buildSky();
    this.buildStars();
    this.buildClouds();
    this.buildRain();

    scene.fog = new THREE.FogExp2(this.cur.fogColor.clone(), WEATHER.clear.fog);
    this.apply(this.cur);
  }

  /** Captures a preset plus weather into a plain numeric/colour state object. */
  snapshot(p, w) {
    return {
      top: new THREE.Color(p.top), horizon: new THREE.Color(p.horizon), bottom: new THREE.Color(p.bottom),
      sunElev: p.sunElev, sunAz: p.sunAz, sunColor: new THREE.Color(p.sunColor), sunInt: p.sunInt,
      hemiSky: new THREE.Color(p.hemiSky), hemiGround: new THREE.Color(p.hemiGround), hemiInt: p.hemiInt,
      stars: p.stars, glow: p.glow, nightLights: p.nightLights,
      cloud: new THREE.Color(p.cloud), cloudOpacity: p.cloudOpacity,
      fog: w.fog, tint: new THREE.Color(w.tint), tintAmt: w.tintAmt, rain: w.rain,
      cloudTint: w.cloudTint, sunMul: w.sunMul, hemiMul: w.hemiMul,
      fogColor: new THREE.Color(p.horizon)
    };
  }

  lerpState(a, b, t) {
    const out = {};
    for (const k of Object.keys(a)) {
      const va = a[k], vb = b[k];
      if (va instanceof THREE.Color) out[k] = va.clone().lerp(vb, t);
      else if (typeof va === 'number') out[k] = va + (vb - va) * t;
    }
    return out;
  }

  // ---- Builders -----------------------------------------------------------

  buildSky() {
    const uniforms = {
      top: { value: this.cur.top.clone() },
      horizon: { value: this.cur.horizon.clone() },
      bottom: { value: this.cur.bottom.clone() },
      sunDir: { value: new THREE.Vector3(0, 0.5, 0) },
      glow: { value: 0.5 },
      sunColor: { value: this.cur.sunColor.clone() }
    };
    this.skyUniforms = uniforms;
    const mat = new THREE.ShaderMaterial({
      uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          vec4 p = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * p;
        }`,
      fragmentShader: `
        uniform vec3 top; uniform vec3 horizon; uniform vec3 bottom;
        uniform vec3 sunDir; uniform float glow; uniform vec3 sunColor;
        varying vec3 vDir;
        void main() {
          float h = vDir.y;
          vec3 col = h >= 0.0
            ? mix(horizon, top, pow(clamp(h, 0.0, 1.0), 0.55))
            : mix(horizon, bottom, pow(clamp(-h * 4.0, 0.0, 1.0), 0.6));
          float s = max(dot(normalize(vDir), normalize(sunDir)), 0.0);
          col += sunColor * (pow(s, 10.0) * 0.35 + pow(s, 80.0) * 0.8) * glow;
          gl_FragColor = vec4(col, 1.0);
        }`
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(6000, 32, 16), mat);
    sky.name = 'sky';
    sky.frustumCulled = false;
    this.scene.add(sky);
    this.sky = sky;
  }

  buildStars() {
    const rand = mulberry32(99);
    const count = 1600;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const theta = rand() * Math.PI * 2;
      const phi = Math.acos(rand() * 0.95 + 0.05);   // upper hemisphere
      const r = 5800;
      pos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      pos[i * 3 + 1] = r * Math.cos(phi);
      pos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.stars = new THREE.Points(geo, new THREE.PointsMaterial({
      color: 0xdfe9ff, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false
    }));
    this.scene.add(this.stars);
  }

  buildClouds() {
    const rand = mulberry32(2026);
    this.cloudMat = new THREE.MeshStandardMaterial({
      color: 0xffffff, roughness: 1, transparent: true, opacity: 0.85, depthWrite: false
    });
    this.clouds = new THREE.Group();
    this.cloudList = [];
    const puff = G('cloud-puff', () => new THREE.SphereGeometry(1, 14, 10));
    for (let i = 0; i < 26; i++) {
      const cloud = new THREE.Group();
      const puffs = 4 + Math.floor(rand() * 4);
      const scale = 20 + rand() * 18;
      for (let p = 0; p < puffs; p++) {
        const m = new THREE.Mesh(puff, this.cloudMat);
        m.position.set((rand() - 0.5) * 2.2, (rand() - 0.5) * 0.4, (rand() - 0.5) * 1.1);
        m.scale.set(0.6 + rand() * 0.5, 0.35 + rand() * 0.2, 0.6 + rand() * 0.5);
        m.scale.multiplyScalar(scale);
        m.position.multiplyScalar(scale * 1.1);
        cloud.add(m);
      }
      cloud.position.set((rand() - 0.5) * 5000, 1100 + rand() * 400, (rand() - 0.5) * 3600);
      cloud.userData.speed = 0.6 + rand() * 0.8;
      this.clouds.add(cloud);
      this.cloudList.push(cloud);
    }
    this.scene.add(this.clouds);
  }

  buildRain() {
    const rand = mulberry32(555);
    const pos = new Float32Array(RAIN_COUNT * 3);
    for (let i = 0; i < RAIN_COUNT; i++) {
      pos[i * 3] = (rand() - 0.5) * RAIN_BOX.x;
      pos[i * 3 + 1] = rand() * RAIN_BOX.y;
      pos[i * 3 + 2] = (rand() - 0.5) * RAIN_BOX.z;
    }
    this.rainPos = pos;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.rain = new THREE.Points(geo, new THREE.PointsMaterial({
      color: 0xa9cdef, size: 1.3, transparent: true, opacity: 0.0, depthWrite: false, fog: true
    }));
    this.rain.frustumCulled = false;
    this.rain.visible = false;
    this.scene.add(this.rain);
  }

  // ---- State application --------------------------------------------------

  apply(s) {
    const u = this.skyUniforms;
    u.top.value.copy(s.top);
    u.horizon.value.copy(s.horizon);
    u.bottom.value.copy(s.bottom);
    u.glow.value = s.glow;
    u.sunColor.value.copy(s.sunColor);

    // Sun direction from elevation and azimuth. Negative elevation is the moon position.
    const e = THREE.MathUtils.degToRad(s.sunElev);
    const a = THREE.MathUtils.degToRad(s.sunAz);
    const dir = new THREE.Vector3(Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a));
    u.sunDir.value.copy(dir.clone().setY(Math.max(dir.y, 0.02)));
    this.dirLight.position.copy(dir).multiplyScalar(1200).add(this.center);
    this.dirLight.target.position.copy(this.center);
    this.dirLight.target.updateMatrixWorld();
    this.dirLight.color.copy(s.sunColor);
    this.dirLight.intensity = Math.max(0.05, s.sunInt * s.sunMul);

    this.hemi.color.copy(s.hemiSky);
    this.hemi.groundColor.copy(s.hemiGround);
    this.hemi.intensity = s.hemiInt * s.hemiMul;

    // Stars and night-time emissive materials.
    this.stars.material.opacity = s.stars;
    M.glass().emissiveIntensity = s.nightLights * 0.9;
    M.towerCab().emissiveIntensity = s.nightLights * 0.9;
    M.window().emissiveIntensity = s.nightLights * 0.9;
    M.runwayLight().emissiveIntensity = s.nightLights * 2.4;
    M.runwayLight().color.setHex(s.nightLights > 0.5 ? 0xfff0c8 : 0xffffff);

    // Clouds, tinted towards grey when weather is poor.
    this.cloudMat.color.copy(s.cloud).lerp(new THREE.Color(0x7d8794), s.cloudTint);
    this.cloudMat.opacity = s.cloudOpacity;

    // Sky tint for rain or fog.
    u.top.value.lerp(s.tint, s.tintAmt);
    u.horizon.value.lerp(s.tint, s.tintAmt);
    u.bottom.value.lerp(s.tint, s.tintAmt * 0.5);

    // Fog takes the horizon colour, shifted by weather.
    const fogCol = s.horizon.clone().lerp(s.tint, s.tintAmt);
    this.scene.fog.color.copy(fogCol);
    this.scene.fog.density = s.fog;
    this.scene.background = null;

    this.rain.visible = s.rain > 0.01;
    this.rain.material.opacity = 0.55 * s.rain;
    this.rainStrength = s.rain;
  }

  /** Eases to a time-of-day preset over `duration` seconds. */
  setTime(name, duration = 2.2) {
    if (!PRESETS[name]) return;
    this.time = name;
    this.transitionTo(PRESETS[name], WEATHER[this.weather], duration);
  }

  /** Eases to a weather state, keeping the current time of day. */
  setWeather(name, duration = 2.0) {
    if (!WEATHER[name]) return;
    this.weather = name;
    this.transitionTo(PRESETS[this.time], WEATHER[name], duration);
  }

  transitionTo(preset, weather, duration) {
    const from = this.cur;
    const to = this.snapshot(preset, weather);
    gsap.killTweensOf(this._blend);
    this._blend.t = 0;
    gsap.to(this._blend, {
      t: 1,
      duration,
      ease: 'power2.inOut',
      onUpdate: () => {
        this.cur = this.lerpState(from, to, this._blend.t);
        this.apply(this.cur);
      },
      onComplete: () => { this.cur = to; this.apply(to); }
    });
  }

  /** Per-frame motion: clouds drift, rain falls, stars and rain follow the camera focus. */
  update(dt, timeScale, centerXZ) {
    if (centerXZ) this.center.copy(centerXZ);
    const step = dt * timeScale;
    const wind = 6;
    for (const c of this.cloudList) {
      c.position.x += c.userData.speed * wind * step;
      if (c.position.x > 2600) c.position.x = -2600;
    }
    if (this.rain.visible && timeScale > 0) {
      const pos = this.rainPos;
      const fall = 180 * step;
      const drift = 14 * step;
      for (let i = 0; i < RAIN_COUNT; i++) {
        const j = i * 3;
        pos[j + 1] -= fall;
        pos[j] += drift;
        if (pos[j + 1] < 0) {
          pos[j + 1] += RAIN_BOX.y;
          pos[j] = (Math.random() - 0.5) * RAIN_BOX.x;
          pos[j + 2] = (Math.random() - 0.5) * RAIN_BOX.z;
        }
        if (pos[j] > RAIN_BOX.x / 2) pos[j] -= RAIN_BOX.x;
      }
      this.rain.geometry.attributes.position.needsUpdate = true;
    }
    // Rain box follows the camera focus so particles are always nearby.
    this.rain.position.set(this.center.x, 0, this.center.z);
    this.stars.position.copy(this.center);
  }
}

export { PRESETS, WEATHER };
