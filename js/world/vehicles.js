import * as THREE from 'three';
import { M, G } from './materials.js';
import { LAYOUT } from './layout.js';
import { PathFollower } from './path.js';
import { angleDelta } from '../util.js';

// Ground service vehicles. Each one follows a path on the apron or roads and turns smoothly.

const VEHICLE_TYPES = {
  bus: { label: 'Apron bus', length: 9, width: 2.6, height: 3.2, body: 'vehicleWhite', accent: 'vehicleAmber', wheels: 4 },
  fuel: { label: 'Fuel bowser', length: 8, width: 2.6, height: 3.4, body: 'vehicleRed', accent: 'vehicleWhite', wheels: 4 },
  baggage: { label: 'Baggage tractor', length: 4.5, width: 1.9, height: 2.2, body: 'vehicleAmber', accent: 'dark', wheels: 4 },
  tug: { label: 'Pushback tug', length: 6, width: 2.8, height: 2.6, body: 'vehicleGreen', accent: 'dark', wheels: 4 }
};

export const VEHICLE_LABELS = Object.fromEntries(Object.entries(VEHICLE_TYPES).map(([k, v]) => [k, v.label]));

function buildVehicle(kind, id) {
  const t = VEHICLE_TYPES[kind];
  const root = new THREE.Group();
  root.name = `vehicle-${id}`;
  root.userData.pick = { type: 'vehicle', id, kind };
  const bodyMat = M[t.body]();
  const accentMat = M[t.accent]();

  // Chassis
  const chassis = new THREE.Mesh(G(`chassis-${kind}`, () => new THREE.BoxGeometry(t.width, 0.7, t.length)), accentMat);
  chassis.position.y = 0.9;
  chassis.castShadow = true;
  root.add(chassis);

  // Main body; buses and fuel tankers are taller and shorter in the cab area.
  const bodyLen = kind === 'bus' ? t.length * 0.92 : t.length * 0.62;
  const body = new THREE.Mesh(G(`body-${kind}`, () => new THREE.BoxGeometry(t.width, t.height - 0.9, bodyLen)), bodyMat);
  body.position.set(0, 0.9 + (t.height - 0.9) / 2, kind === 'bus' ? 0 : -t.length * 0.15);
  body.castShadow = true;
  body.receiveShadow = true;
  root.add(body);

  if (kind !== 'bus') {
    // Cab at the front (+Z).
    const cab = new THREE.Mesh(G(`cab-${kind}`, () => new THREE.BoxGeometry(t.width * 0.92, t.height * 0.9, t.length * 0.3)), bodyMat);
    cab.position.set(0, 0.9 + (t.height * 0.9) / 2, t.length * 0.32);
    cab.castShadow = true;
    root.add(cab);
    const windshield = new THREE.Mesh(G('windshield', () => new THREE.BoxGeometry(t.width * 0.8, t.height * 0.35, 0.1)), M.glass());
    windshield.position.set(0, 0.9 + t.height * 0.6, t.length * 0.47);
    root.add(windshield);
  } else {
    // Bus windows along both sides.
    const win = new THREE.Mesh(G('bus-window', () => new THREE.BoxGeometry(0.05, 0.8, t.length * 0.8)), M.glass());
    for (const s of [-1, 1]) {
      const w = win.clone();
      w.position.set(s * (t.width / 2 + 0.01), 2.2, 0);
      root.add(w);
    }
  }

  // Wheels.
  const wheelGeo = G('vehicle-wheel', () => {
    const g = new THREE.CylinderGeometry(0.55, 0.55, 0.4, 12);
    g.rotateZ(Math.PI / 2);
    return g;
  });
  const zs = [t.length * 0.32, -t.length * 0.32];
  for (const z of zs) {
    for (const x of [-t.width / 2 + 0.1, t.width / 2 - 0.1]) {
      const w = new THREE.Mesh(wheelGeo, M.tyre());
      w.position.set(x, 0.55, z);
      w.userData.spin = true;
      w.castShadow = true;
      root.add(w);
    }
  }

  // Amber beacon.
  const beacon = new THREE.Mesh(
    G('beacon', () => new THREE.SphereGeometry(0.28, 8, 6)),
    G('beacon-mat', () => new THREE.MeshStandardMaterial({ color: 0xffb547, emissive: 0xffb547, emissiveIntensity: 0.8 }))
  );
  beacon.position.set(0, t.height + 0.4, -t.length * 0.15);
  beacon.userData.beacon = true;
  root.add(beacon);

  return root;
}

/**
 * Creates the apron fleet. Returns { list, update(dt, speedScale) } where list holds
 * each vehicle and its path follower.
 */
export function createVehicles(scene) {
  const apronLoop = LAYOUT.apronLoop.map((p) => ({ x: p.x, y: 0, z: p.z }));
  const busRoute = [
    { x: LAYOUT.curbRoad.x0, y: 0, z: LAYOUT.curbRoad.z },
    { x: LAYOUT.curbRoad.x1, y: 0, z: LAYOUT.curbRoad.z }
  ];
  const fuelRoute = [
    { x: -900, y: 0, z: LAYOUT.serviceRoad.z },
    { x: 900, y: 0, z: LAYOUT.serviceRoad.z }
  ];

  const specs = [
    { kind: 'bus', route: busRoute, closed: true, speed: 11, offset: 0 },
    { kind: 'fuel', route: fuelRoute, closed: true, speed: 15, offset: 300 },
    { kind: 'baggage', route: apronLoop, closed: true, speed: 6, offset: 0 },
    { kind: 'baggage', route: apronLoop, closed: true, speed: 6, offset: 220 },
    { kind: 'tug', route: apronLoop, closed: true, speed: 4, offset: 540 }
  ];

  const list = specs.map((s, i) => {
    let points = s.route;
    // Ping-pong routes: go out and back so the vehicle never leaves the road.
    if (s.route.length === 2) {
      points = [s.route[0], s.route[1], s.route[0]];
    }
    const path = new PathFollower(points, { closed: s.closed });
    const obj = buildVehicle(s.kind, `${s.kind.toUpperCase()}-${i + 1}`);
    scene.add(obj);
    return {
      id: obj.userData.pick.id,
      kind: s.kind,
      object: obj,
      path,
      s: s.offset,
      speed: s.speed,
      heading: 0,
      paused: false
    };
  });

  // Start each vehicle at its initial heading, so the first frame has no spin.
  for (const v of list) {
    const p = v.path.sample(v.s);
    v.object.position.set(p.x, 0, p.z);
    v.heading = p.heading;
    v.object.rotation.y = p.heading;
  }

  function update(dt, timeScale) {
    for (const v of list) {
      if (v.paused || timeScale === 0) continue;
      v.s += v.speed * timeScale * dt;
      const p = v.path.sample(v.s);
      const turn = angleDelta(v.heading, p.heading);
      v.heading += turn * Math.min(1, dt * 4 * Math.max(timeScale, 0.5));
      v.object.position.set(p.x, 0, p.z);
      v.object.rotation.y = v.heading;
      v.object.traverse((o) => {
        if (o.userData.spin) o.rotation.x -= v.speed * timeScale * dt / 0.55;
        if (o.userData.beacon) o.material.emissiveIntensity = 0.7 + Math.sin(performance.now() * 0.008) * 0.3;
      });
    }
  }

  return { list, update };
}
