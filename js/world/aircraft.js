import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/three/GLTFLoader.js';
import { AIRCRAFT_TYPES } from '../data/fleet.js';
import { M, G } from './materials.js';

// Aircraft are built with +Z as forward and the wheels touching y = 0.
// Each aircraft is a group. Procedural geometry is shared through G(); materials are shared
// through M(). Despawning removes the group from the scene; the shared assets stay cached.

const glbTemplates = new Map();   // type code -> Object3D template, when a GLB file exists

/** Derived dimensions for a type so every part shares one set of numbers. */
function dims(spec) {
  const R = spec.radius;
  const wr = 0.45 + R * 0.22;            // wheel radius
  const gearLift = wr * 2 + 0.5;         // fuselage axis height above ground
  const center = gearLift + R;
  return { R, wr, center, wz: -spec.length * 0.03 };
}

/** Fuselage: lathe profile from nose (top) to tail (bottom), axis rotated to +Z. */
function fuselageGeometry(spec) {
  return G(`fuselage-${spec.code}`, () => {
    const L = spec.length, R = spec.radius;
    const pts = [];
    const steps = 48;
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      let f = 1;
      if (u < 0.12) f = Math.sqrt(Math.max(0, 1 - Math.pow((0.12 - u) / 0.12, 2)));
      else if (u > 0.78) f = Math.sqrt(Math.max(0, 1 - Math.pow((u - 0.78) / 0.22, 2)));
      const r = Math.max(0.02, R * f);
      pts.push(new THREE.Vector2(r, L / 2 - u * L));
    }
    const geo = new THREE.LatheGeometry(pts, 28);
    geo.rotateX(Math.PI / 2);
    return geo;
  });
}

/** Planform wing or tailplane as an extruded polygon lying flat. */
function planformGeometry(key, span, rootChord, tipChord, sweep, thick, zCenter) {
  return G(key, () => {
    const rc = rootChord, tc = tipChord, h = span / 2;
    const leRoot = zCenter + rc / 2;
    const leTip = leRoot - sweep;
    const teTip = leTip - tc;
    const teRoot = zCenter - rc / 2;
    // Shape coordinates are (x, -z) so the extruded shape rotates to lie flat with the
    // leading edge towards +Z.
    const shape = new THREE.Shape([
      new THREE.Vector2(0, -leRoot),
      new THREE.Vector2(h, -leTip),
      new THREE.Vector2(h, -teTip),
      new THREE.Vector2(0, -teRoot),
      new THREE.Vector2(-h, -teTip),
      new THREE.Vector2(-h, -leTip)
    ]);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false, steps: 1 });
    geo.translate(0, 0, -thick / 2);
    geo.rotateX(-Math.PI / 2);
    return geo;
  });
}

/** Vertical fin in the (z, y) plane. */
function finGeometry(spec, thick) {
  return G(`fin-${spec.code}`, () => {
    const L = spec.length, H = spec.finHeight;
    const shape = new THREE.Shape([
      new THREE.Vector2(L * 0.30, 0),
      new THREE.Vector2(L * 0.42, H),
      new THREE.Vector2(L * 0.50, H),
      new THREE.Vector2(L * 0.44, 0)
    ]);
    // Shape x holds the negated z position: rotateY(+PI/2) maps z' = -x, so the fin ends
    // up aft of the centre as intended.
    const geo = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false, steps: 1 });
    geo.translate(0, 0, -thick / 2);
    geo.rotateY(Math.PI / 2);
    return geo;
  });
}

/** Passenger window instances along both sides of the fuselage. */
function windowMesh(spec, d) {
  const count = Math.max(0, Math.floor((spec.length * 0.6) / 1.6)) * 2;
  if (!count) return null;
  const mesh = new THREE.InstancedMesh(G('window-box', () => new THREE.BoxGeometry(0.08, 0.55, 1.05)), M.window(), count);
  const m = new THREE.Matrix4();
  let k = 0;
  const perSide = count / 2;
  for (const side of [-1, 1]) {
    for (let i = 0; i < perSide; i++) {
      const z = spec.length * 0.14 + i * 1.6;
      if (z > spec.length * 0.68) break;
      m.makeTranslation(side * (d.R * 0.985), d.center + d.R * 0.18, z - spec.length * 0.04);
      mesh.setMatrixAt(k++, m);
    }
  }
  mesh.count = k;
  mesh.castShadow = false;
  return mesh;
}

/**
 * Builds one aircraft. `livery` is a hex colour for fin and engines. `flightId` goes into
 * userData so the picker can report it.
 */
export function createAircraft(typeCode, airline, flightId) {
  const spec = AIRCRAFT_TYPES[typeCode];
  if (!spec) throw new Error(`Unknown aircraft type ${typeCode}`);

  const glb = glbTemplates.get(typeCode);
  if (glb) {
    const clone = glb.clone(true);
    clone.userData.pick = { type: 'aircraft', id: flightId, typeCode };
    clone.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    return { object: clone, spec, procedural: false };
  }

  const d = dims(spec);
  const root = new THREE.Group();
  root.name = `aircraft-${flightId}`;
  root.userData.pick = { type: 'aircraft', id: flightId, typeCode };
  const liveryMat = M.livery(airline.color);
  const body = new THREE.Group();
  body.position.y = d.center;
  root.add(body);

  // Fuselage.
  const fuse = new THREE.Mesh(fuselageGeometry(spec), M.body());
  fuse.castShadow = true;
  fuse.receiveShadow = true;
  body.add(fuse);

  // Windows.
  const windows = windowMesh(spec, d);
  if (windows) body.add(windows);

  // Wings.
  const wingT = Math.max(0.25, d.R * 0.12);
  const wingGeo = planformGeometry(
    `wing-${spec.code}`, spec.span, spec.rootChord, spec.tipChord, spec.sweep, wingT, d.wz
  );
  const wing = new THREE.Mesh(wingGeo, M.wing());
  wing.position.y = spec.wingY;
  wing.castShadow = true;
  wing.receiveShadow = true;
  body.add(wing);

  // Tailplane.
  const tailGeo = planformGeometry(
    `tail-${spec.code}`, spec.span * 0.36, spec.rootChord * 0.5, spec.tipChord * 0.6, spec.sweep * 0.6,
    wingT * 0.7, -spec.length * 0.42
  );
  const tail = new THREE.Mesh(tailGeo, M.wing());
  tail.position.y = d.R * 0.25;
  tail.castShadow = true;
  body.add(tail);

  // Vertical fin in livery colour.
  const fin = new THREE.Mesh(finGeometry(spec, Math.max(0.3, d.R * 0.1)), liveryMat);
  fin.position.y = d.R * 0.7;
  fin.castShadow = true;
  body.add(fin);

  // Engines.
  const eng = spec.engines;
  const dia = eng.diameter;
  if (eng.count === 1) {
    // Turboprop: nose-mounted nacelle and a spinning propeller disc.
    const nac = new THREE.Mesh(G(`nac-${typeCode}`, () => {
      const g = new THREE.CylinderGeometry(dia / 2, dia / 2 * 0.8, dia * 1.6, 16);
      g.rotateX(Math.PI / 2);
      return g;
    }), M.engine());
    nac.position.set(0, 0, spec.length / 2 + dia * 0.1);
    body.add(nac);
    const prop = new THREE.Group();
    const blades = new THREE.Mesh(G('prop-blades', () => new THREE.BoxGeometry(dia * 2.6, dia * 0.12, 0.08)), M.dark());
    prop.add(blades);
    prop.position.set(0, 0, spec.length / 2 + dia * 1.2);
    prop.userData.spin = 'prop';
    body.add(prop);
  } else {
    const xs = eng.count === 4 ? [-eng.span * 0.4, -eng.span, eng.span * 0.4, eng.span] : [-eng.span, eng.span];
    const nacGeo = G(`nac-${typeCode}`, () => {
      const g = new THREE.CylinderGeometry(dia / 2, dia / 2 * 0.86, dia * 1.9, 20);
      g.rotateX(Math.PI / 2);
      return g;
    });
    const intakeGeo = G(`intake-${typeCode}`, () => new THREE.CircleGeometry(dia / 2 * 0.9, 20));
    const pylonGeo = G('pylon-box', () => new THREE.BoxGeometry(0.35, 1, 1));
    for (const x of xs) {
      const y = spec.wingY - dia * 0.5;
      const z = d.wz + eng.z;
      const nac = new THREE.Mesh(nacGeo, liveryMat);
      nac.position.set(x, y, z);
      nac.castShadow = true;
      body.add(nac);
      const intake = new THREE.Mesh(intakeGeo, M.intake());
      intake.position.set(x, y, z + dia * 0.95 + 0.02);
      body.add(intake);
      const pylon = new THREE.Mesh(pylonGeo, M.wing());
      pylon.scale.set(1, dia * 0.6, dia * 1.1);
      pylon.position.set(x, y + dia * 0.55, z);
      body.add(pylon);
    }
  }

  // Landing gear. Struts are fuselage-to-wheel, wheels spin.
  const wheelGeo = G(`wheel-${typeCode}`, () => {
    const g = new THREE.CylinderGeometry(d.wr, d.wr, d.wr * 0.7, 14);
    g.rotateZ(Math.PI / 2);
    return g;
  });
  const strutGeo = G('strut', () => new THREE.CylinderGeometry(0.22, 0.22, 1, 8));
  const gearAt = (x, z) => {
    const wheel = new THREE.Mesh(wheelGeo, M.tyre());
    wheel.position.set(x, d.wr, z);
    wheel.userData.spin = 'wheel';
    wheel.castShadow = true;
    root.add(wheel);
    const top = d.center - d.R * 0.8;
    const strut = new THREE.Mesh(strutGeo, M.steel());
    strut.scale.y = top - d.wr * 2;
    strut.position.set(x, d.wr * 2 + strut.scale.y / 2, z);
    root.add(strut);
  };
  const mainX = Math.max(1.2, d.R * 1.6);
  if (spec.engines.count === 1) {
    gearAt(-1.2, d.wz - 0.5);
    gearAt(1.2, d.wz - 0.5);
  } else {
    gearAt(-mainX, d.wz);
    gearAt(mainX, d.wz);
    if (spec.engines.count === 4) {
      gearAt(-mainX - 1.4, d.wz);
      gearAt(mainX + 1.4, d.wz);
    }
  }
  gearAt(0, spec.length * 0.3);

  // Navigation lights.
  const navGeo = G('nav-sphere', () => new THREE.SphereGeometry(0.22, 8, 6));
  const navL = new THREE.Mesh(navGeo, M.navRed());
  navL.position.set(-spec.span / 2, d.center + spec.wingY, d.wz + spec.rootChord * 0.3);
  const navR = new THREE.Mesh(navGeo, M.navGreen());
  navR.position.set(spec.span / 2, d.center + spec.wingY, d.wz + spec.rootChord * 0.3);
  const strobe = new THREE.Mesh(navGeo, M.navWhite());
  strobe.position.set(0, d.center + spec.finHeight + d.R * 0.7, -spec.length * 0.5);
  strobe.userData.spin = 'strobe';
  body.add(navL, navR, strobe);

  // Flight number tag handled by the viewer as a DOM label, not as geometry.
  return { object: root, spec, procedural: true, dims: d, liveryMat };
}

/**
 * Tries to load a GLB for each type from assets/models/<CODE>.glb. Missing files are
 * reported in the result and the procedural model is used instead.
 */
export function loadAircraftTemplates(typeCodes, onProgress) {
  const loader = new GLTFLoader();
  const results = {};
  let done = 0;
  const total = typeCodes.length;
  return Promise.all(typeCodes.map((code) => new Promise((resolve) => {
    loader.load(
      `assets/models/${code}.glb`,
      (gltf) => {
        const obj = gltf.scene;
        obj.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
        glbTemplates.set(code, obj);
        results[code] = 'glb';
        done++; onProgress?.(done, total, code, 'glb');
        resolve();
      },
      undefined,
      () => {
        results[code] = 'procedural';
        done++; onProgress?.(done, total, code, 'procedural');
        resolve();
      }
    );
  }))).then(() => results);
}

/** Advances per-aircraft spinning parts. */
export function animateAircraftParts(object, dt, speed) {
  object.traverse((o) => {
    const k = o.userData?.spin;
    if (k === 'wheel') o.rotation.x -= speed * dt / (o.geometry.parameters?.radiusTop || 0.6);
    else if (k === 'prop') o.rotation.z -= 40 * dt;
  });
}
