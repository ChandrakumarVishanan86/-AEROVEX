import * as THREE from 'three';
import { LAYOUT } from './layout.js';
import { M } from './materials.js';
import { mulberry32 } from '../util.js';

const tmp = new THREE.Object3D();

/** Mark a mesh so it casts and receives shadows. */
function shadowed(mesh, cast = true) {
  mesh.castShadow = cast;
  mesh.receiveShadow = true;
  return mesh;
}

/** Box whose base sits at y (not its centre). */
function box(w, h, d, x, y, z, mat, cast = true) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y + h / 2, z);
  return shadowed(mesh, cast);
}

/** Flat ground strip, lying on the XZ plane just above the ground. */
function strip(w, d, x, z, mat, y = 0.04) {
  const geo = new THREE.PlaneGeometry(w, d);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.receiveShadow = true;
  return mesh;
}

/** A painted line between two ground points. */
function line(x0, z0, x1, z1, width, mat, y = 0.07) {
  const dx = x1 - x0, dz = z1 - z0;
  const len = Math.hypot(dx, dz);
  const geo = new THREE.PlaneGeometry(width, len);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
  mesh.rotation.y = Math.atan2(dx, dz);
  mesh.receiveShadow = true;
  return mesh;
}

/** Canvas texture with a single label, used for gate numbers. */
function labelTexture(text) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(0,0,0,0)';
  g.clearRect(0, 0, 256, 128);
  g.strokeStyle = '#ffb547';
  g.lineWidth = 10;
  g.strokeRect(12, 12, 232, 104);
  g.fillStyle = '#ffb547';
  g.font = 'bold 72px "IBM Plex Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 128, 70);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Builds the static airfield. Returns the group plus lists the rest of the app needs:
 * pickable buildings, emissive materials for night lighting and the runway lights.
 */
export function buildAirport(scene) {
  const group = new THREE.Group();
  group.name = 'airport';
  const pickables = [];
  const lightMats = [];

  // Ground with gentle undulation so the horizon is not a flat table.
  const groundGeo = new THREE.PlaneGeometry(4200, 4200, 70, 70);
  groundGeo.rotateX(-Math.PI / 2);
  const rand = mulberry32(7);
  const pos = groundGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const nearAirfield = Math.abs(x) < 1400 && Math.abs(z) < 480;
    const h = nearAirfield ? 0 : (Math.sin(x * 0.004) + Math.cos(z * 0.005)) * 4 + (rand() - 0.5) * 0.4;
    pos.setY(i, h);
  }
  groundGeo.computeVertexNormals();
  const ground = new THREE.Mesh(groundGeo, M.grass());
  ground.receiveShadow = true;
  group.add(ground);

  // Concrete apron and terminal forecourt.
  const apron = LAYOUT.apron;
  group.add(strip(apron.x1 - apron.x0, apron.z1 - apron.z0, (apron.x0 + apron.x1) / 2, (apron.z0 + apron.z1) / 2, M.concrete(), 0.10));

  // Runways.
  for (const key of ['runwayA', 'runwayB']) {
    const r = LAYOUT[key];
    const len = r.x1 - r.x0;
    group.add(strip(len, r.width, (r.x0 + r.x1) / 2, r.z, M.runway(), 0.15));
    // Edge rails in white.
    group.add(strip(len, 1.2, (r.x0 + r.x1) / 2, r.z - r.width / 2 + 0.6, M.marking(), 0.17));
    group.add(strip(len, 1.2, (r.x0 + r.x1) / 2, r.z + r.width / 2 - 0.6, M.marking(), 0.17));
    // Centreline dashes as one instanced mesh.
    const dashCount = Math.floor(len / 60);
    const dashGeo = new THREE.BoxGeometry(30, 0.08, 1.2);
    const dashes = new THREE.InstancedMesh(dashGeo, M.marking(), dashCount);
    for (let i = 0; i < dashCount; i++) {
      tmp.position.set(r.x0 + 60 * i + 30, 0.2, r.z);
      tmp.rotation.set(0, 0, 0);
      tmp.updateMatrix();
      dashes.setMatrixAt(i, tmp.matrix);
    }
    dashes.receiveShadow = true;
    group.add(dashes);

    // Edge lights, emissive at night.
    const lightCount = Math.floor(len / 50) * 2;
    const lightGeo = new THREE.BoxGeometry(0.7, 0.5, 0.7);
    const lights = new THREE.InstancedMesh(lightGeo, M.runwayLight(), lightCount);
    let k = 0;
    for (let i = 0; i < len / 50; i++) {
      for (const side of [-1, 1]) {
        tmp.position.set(r.x0 + 50 * i + 25, 0.3, r.z + side * (r.width / 2 + 0.4));
        tmp.updateMatrix();
        lights.setMatrixAt(k++, tmp.matrix);
      }
    }
    group.add(lights);
  }
  lightMats.push(M.runwayLight());

  // Taxiways.
  const taxi = (x0, z0, x1, z1) => {
    group.add(strip(Math.abs(x1 - x0) || 23, Math.abs(z1 - z0) || 23, (x0 + x1) / 2, (z0 + z1) / 2, M.asphalt(), 0.13));
    group.add(line(x0, z0, x1, z1, 0.5, M.taxiLine(), 0.22));
  };
  const c = LAYOUT.connectors;
  taxi(-1000, LAYOUT.taxiNorth.z, 800, LAYOUT.taxiNorth.z);       // north taxiway
  taxi(c.eastApron - 30, LAYOUT.taxiSouth.z, c.eastB + 30, LAYOUT.taxiSouth.z); // south taxiway, east
  taxi(c.westApron, LAYOUT.apronLane.z, c.eastApron, LAYOUT.apronLane.z);      // apron lane
  taxi(c.westA, -220, c.westA, LAYOUT.taxiNorth.z);                // connectors
  taxi(c.westApron, LAYOUT.taxiNorth.z, c.westApron, LAYOUT.apronLane.z);
  taxi(c.eastApron, LAYOUT.apronLane.z, c.eastApron, LAYOUT.runwayB.z);
  taxi(c.eastB, LAYOUT.runwayB.z, c.eastB, LAYOUT.taxiSouth.z);

  // Gate stands with painted outline and a gate label on the ground.
  LAYOUT.gates.forEach((gate) => {
    const stand = strip(44, 70, gate.x, gate.z + 4, M.marking(), 0.14);
    stand.material = new THREE.MeshStandardMaterial({ color: 0x5b6470, roughness: 0.9 });
    group.add(stand);
    const label = new THREE.Mesh(
      new THREE.PlaneGeometry(6, 3),
      new THREE.MeshBasicMaterial({ map: labelTexture(gate.id), transparent: true, depthWrite: false })
    );
    label.rotation.x = -Math.PI / 2;
    label.position.set(gate.x, 0.26, 20);
    group.add(label);
  });

  // Terminal building.
  const t = LAYOUT.terminal;
  const tw = t.x1 - t.x0, td = t.z1 - t.z0;
  const terminal = new THREE.Group();
  terminal.userData.pick = { type: 'terminal', id: 'T1' };
  terminal.add(box(tw, t.height, td, (t.x0 + t.x1) / 2, 0, (t.z0 + t.z1) / 2, M.terminalWall()));
  // Glass frontage on the apron side.
  const glassFront = box(tw - 20, 13, 0.6, (t.x0 + t.x1) / 2, 2, t.z1 + 0.3, M.glass(), false);
  terminal.add(glassFront);
  lightMats.push(M.glass());
  // Roof canopy overhanging the apron.
  terminal.add(box(tw + 18, 1.4, td + 14, (t.x0 + t.x1) / 2, t.height, (t.z0 + t.z1) / 2 + 4, M.roof()));
  // Central atrium.
  terminal.add(box(90, 9, td, (t.x0 + t.x1) / 2, t.height + 1.4, (t.z0 + t.z1) / 2, M.glass()));
  // Pier fingers.
  terminal.add(box(14, 5, 40, -300, 0, -30, M.terminalWall()));
  terminal.add(box(14, 5, 40, 300, 0, -30, M.terminalWall()));
  group.add(terminal);
  pickables.push(terminal);

  // Control tower.
  const tower = new THREE.Group();
  tower.userData.pick = { type: 'tower', id: 'TWR' };
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 6, LAYOUT.tower.height, 24), M.terminalWall());
  shaft.position.set(LAYOUT.tower.x, LAYOUT.tower.height / 2, LAYOUT.tower.z);
  tower.add(shadowed(shaft));
  const cab = new THREE.Mesh(new THREE.CylinderGeometry(11, 7.5, 9, 28), M.towerCab());
  cab.position.set(LAYOUT.tower.x, LAYOUT.tower.height + 4.5, LAYOUT.tower.z);
  tower.add(shadowed(cab));
  lightMats.push(M.towerCab());
  const roofDisc = new THREE.Mesh(new THREE.CylinderGeometry(12.5, 12.5, 1, 28), M.roof());
  roofDisc.position.set(LAYOUT.tower.x, LAYOUT.tower.height + 9.5, LAYOUT.tower.z);
  tower.add(shadowed(roofDisc));
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 9, 6), M.steel());
  mast.position.set(LAYOUT.tower.x, LAYOUT.tower.height + 15, LAYOUT.tower.z);
  tower.add(shadowed(mast));
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.7, 12, 8), M.warning());
  beacon.position.set(LAYOUT.tower.x, LAYOUT.tower.height + 20, LAYOUT.tower.z);
  tower.add(beacon);
  group.add(tower);
  pickables.push(tower);

  // Hangars: box base with elliptical arch roof.
  for (const h of LAYOUT.hangars) {
    const hangar = new THREE.Group();
    hangar.userData.pick = { type: 'hangar', id: h.id };
    hangar.add(box(h.w, h.h, h.d, h.x - h.w / 2, 0, h.z - h.d / 2, M.hangar()));
    const r = h.w / 2;
    const rise = 18;
    const archGeo = new THREE.CylinderGeometry(r, r, h.d, 28, 1, true, Math.PI / 2, Math.PI);
    archGeo.rotateX(Math.PI / 2);
    archGeo.scale(1, rise / r, 1);
    const arch = new THREE.Mesh(archGeo, new THREE.MeshStandardMaterial({
      color: 0x9aa6b4, roughness: 0.45, metalness: 0.35, side: THREE.DoubleSide
    }));
    arch.position.set(h.x, h.h, h.z);
    hangar.add(shadowed(arch));
    // Hangar door in the apron-facing wall.
    hangar.add(box(h.w * 0.6, h.h * 0.7, 0.5, h.x, 0, h.z + h.d / 2 + 0.2, M.dark(), false));
    group.add(hangar);
    pickables.push(hangar);
  }

  // Cargo warehouse.
  const cg = new THREE.Group();
  cg.userData.pick = { type: 'cargo', id: 'CARGO' };
  cg.add(box(LAYOUT.cargo.w, LAYOUT.cargo.h, LAYOUT.cargo.d, LAYOUT.cargo.x - LAYOUT.cargo.w / 2, 0, LAYOUT.cargo.z - LAYOUT.cargo.d / 2, M.vehicleWhite()));
  cg.add(box(LAYOUT.cargo.w + 4, 1, LAYOUT.cargo.d + 4, LAYOUT.cargo.x - LAYOUT.cargo.w / 2 - 2, LAYOUT.cargo.h, LAYOUT.cargo.z - LAYOUT.cargo.d / 2 - 2, M.roof()));
  group.add(cg);
  pickables.push(cg);

  // Fuel farm.
  const fuel = new THREE.Group();
  fuel.userData.pick = { type: 'fuel', id: 'FUEL' };
  for (let i = 0; i < 3; i++) {
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(6, 6, 10, 24), M.tank());
    tank.position.set(LAYOUT.fuel.x + i * 16 - 16, 5, LAYOUT.fuel.z);
    fuel.add(shadowed(tank));
  }
  group.add(fuel);
  pickables.push(fuel);

  // Roads: curb road in front of terminal, service road south of runway B, apron loop.
  const cr = LAYOUT.curbRoad;
  group.add(strip(cr.x1 - cr.x0, 16, (cr.x0 + cr.x1) / 2, cr.z, M.asphalt(), 0.12));
  group.add(line(cr.x0, cr.z, cr.x1, cr.z, 0.4, M.marking(), 0.2));
  const sr = LAYOUT.serviceRoad;
  group.add(strip(sr.x1 - sr.x0, 18, (sr.x0 + sr.x1) / 2, sr.z, M.asphalt(), 0.12));
  const loop = LAYOUT.apronLoop;
  for (let i = 0; i < loop.length; i++) {
    const a = loop[i], b = loop[(i + 1) % loop.length];
    group.add(line(a.x, a.z, b.x, b.z, 9, M.asphalt(), 0.12));
  }

  // Perimeter trees, instanced for performance.
  const treeRand = mulberry32(42);
  const treeCount = 260;
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.6, 0.8, 4, 6), M.dark(), treeCount);
  const crown = new THREE.InstancedMesh(new THREE.ConeGeometry(4.5, 12, 7), new THREE.MeshStandardMaterial({ color: 0x1f3a2a, roughness: 1 }), treeCount);
  let placed = 0;
  while (placed < treeCount) {
    const x = (treeRand() - 0.5) * 3600;
    const z = (treeRand() - 0.5) * 3600;
    if (Math.abs(x) < 1320 && Math.abs(z) < 470) continue;
    const s = 0.7 + treeRand() * 0.8;
    const y = (Math.sin(x * 0.004) + Math.cos(z * 0.005)) * 4;
    tmp.position.set(x, y + 2 * s, z);
    tmp.scale.set(s, s, s);
    tmp.rotation.set(0, 0, 0);
    tmp.updateMatrix();
    trunk.setMatrixAt(placed, tmp.matrix);
    tmp.position.set(x, y + 9 * s, z);
    tmp.updateMatrix();
    crown.setMatrixAt(placed, tmp.matrix);
    placed++;
  }
  trunk.castShadow = true;
  crown.castShadow = true;
  group.add(trunk, crown);

  scene.add(group);
  return { group, pickables, lightMats };
}
