import * as THREE from 'three';

// One shared material per role. Aircraft and buildings reuse these, so despawning an
// aircraft never disposes a material that another object still needs.
const cache = new Map();

function make(key, factory) {
  if (!cache.has(key)) cache.set(key, factory());
  return cache.get(key);
}

export const M = {
  grass: () => make('grass', () => new THREE.MeshStandardMaterial({ color: 0x2b3a2c, roughness: 1 })),
  concrete: () => make('concrete', () => new THREE.MeshStandardMaterial({ color: 0x8e96a0, roughness: 0.92 })),
  asphalt: () => make('asphalt', () => new THREE.MeshStandardMaterial({ color: 0x2a2e35, roughness: 0.95 })),
  runway: () => make('runway', () => new THREE.MeshStandardMaterial({ color: 0x3a3f48, roughness: 0.85 })),
  marking: () => make('marking', () => new THREE.MeshStandardMaterial({ color: 0xf2f4f7, roughness: 0.6, emissive: 0x111111 })),
  taxiLine: () => make('taxiLine', () => new THREE.MeshStandardMaterial({ color: 0xf2c94c, roughness: 0.6 })),
  steel: () => make('steel', () => new THREE.MeshStandardMaterial({ color: 0xc9d1dc, roughness: 0.4, metalness: 0.5 })),
  terminalWall: () => make('terminalWall', () => new THREE.MeshStandardMaterial({ color: 0xdfe5ec, roughness: 0.55 })),
  roof: () => make('roof', () => new THREE.MeshStandardMaterial({ color: 0x59636f, roughness: 0.5, metalness: 0.2 })),
  hangar: () => make('hangar', () => new THREE.MeshStandardMaterial({ color: 0x9aa6b4, roughness: 0.45, metalness: 0.35 })),
  glass: () => make('glass', () => new THREE.MeshStandardMaterial({
    color: 0x1b2c3f, roughness: 0.15, metalness: 0.6, emissive: 0xffc27a, emissiveIntensity: 0
  })),
  towerCab: () => make('towerCab', () => new THREE.MeshStandardMaterial({
    color: 0x0c1826, roughness: 0.1, metalness: 0.7, emissive: 0x7fb6d9, emissiveIntensity: 0
  })),
  // Edge and approach lights: emissive, toggled by the environment at night.
  runwayLight: () => make('runwayLight', () => new THREE.MeshStandardMaterial({
    color: 0xffffff, emissive: 0xffd9a0, emissiveIntensity: 0
  })),
  tank: () => make('tank', () => new THREE.MeshStandardMaterial({ color: 0xbfc7d2, roughness: 0.5, metalness: 0.4 })),
  warning: () => make('warning', () => new THREE.MeshStandardMaterial({ color: 0xff7a59, roughness: 0.6 })),
  vehicleWhite: () => make('vehicleWhite', () => new THREE.MeshStandardMaterial({ color: 0xf5f7fa, roughness: 0.5 })),
  vehicleGreen: () => make('vehicleGreen', () => new THREE.MeshStandardMaterial({ color: 0x2fa873, roughness: 0.5 })),
  vehicleAmber: () => make('vehicleAmber', () => new THREE.MeshStandardMaterial({ color: 0xffb547, roughness: 0.5 })),
  vehicleRed: () => make('vehicleRed', () => new THREE.MeshStandardMaterial({ color: 0xd9423f, roughness: 0.5 })),
  tyre: () => make('tyre', () => new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.9 })),
  dark: () => make('dark', () => new THREE.MeshStandardMaterial({ color: 0x14181f, roughness: 0.4, metalness: 0.2 })),
  cloud: () => make('cloud', () => new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 1, transparent: true, opacity: 0.85, depthWrite: false
  })),
  // Aircraft materials are created per livery colour and cached by hex value.
  livery: (hex) => make(`livery-${hex}`, () => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.38, metalness: 0.1 })),
  body: () => make('body', () => new THREE.MeshStandardMaterial({ color: 0xf4f6f9, roughness: 0.35, metalness: 0.05 })),
  wing: () => make('wing', () => new THREE.MeshStandardMaterial({ color: 0xdfe4ea, roughness: 0.4, metalness: 0.1 })),
  engine: () => make('engine', () => new THREE.MeshStandardMaterial({ color: 0xaab3bf, roughness: 0.3, metalness: 0.6 })),
  intake: () => make('intake', () => new THREE.MeshStandardMaterial({ color: 0x1c212a, roughness: 0.6 })),
  window: () => make('window', () => new THREE.MeshStandardMaterial({
    color: 0x0f1a28, roughness: 0.2, metalness: 0.4, emissive: 0xffc27a, emissiveIntensity: 0
  })),
  navRed: () => make('navRed', () => new THREE.MeshBasicMaterial({ color: 0xff3b3b })),
  navGreen: () => make('navGreen', () => new THREE.MeshBasicMaterial({ color: 0x3bff7a })),
  navWhite: () => make('navWhite', () => new THREE.MeshBasicMaterial({ color: 0xffffff }))
};

/** Shared geometry cache keyed by name. */
const geoCache = new Map();
export function G(key, factory) {
  if (!geoCache.has(key)) geoCache.set(key, factory());
  return geoCache.get(key);
}

/** Every material created so far, so the environment can tween emissive values. */
export function materialsByRole(role) {
  return cache.get(role) ?? null;
}
