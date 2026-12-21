// Airfield layout in metres. Y is up. Aircraft and vehicles use these same coordinates.
// Forward for every aircraft is +Z; heading = atan2(dx, dz).

export const LAYOUT = {
  runwayA: { z: -220, x0: -1200, x1: 1200, width: 45 },   // north runway
  runwayB: { z: 260, x0: -900, x1: 900, width: 45 },      // south runway, shorter
  taxiNorth: { z: -130, width: 23 },
  apronLane: { z: 110, width: 23 },
  taxiSouth: { z: 170, width: 23 },
  connectors: {
    westA: -700,       // runway A ↔ north taxiway
    westApron: -420,   // north taxiway ↔ apron lane
    eastApron: 420,    // apron lane ↔ runway B (and south taxiway)
    eastB: 700         // runway B ↔ south taxiway
  },
  terminal: { x0: -260, x1: 260, z0: -70, z1: -10, height: 18 },
  apron: { x0: -420, x1: 420, z0: -20, z1: 150 },
  gates: [-240, -160, -80, 0, 80, 160, 240].map((x, i) => ({
    id: `G${i + 1}`,
    x,
    z: 50,
    // Aircraft park nose towards the terminal, i.e. heading -Z (atan2 gives PI).
    heading: Math.PI
  })),
  tower: { x: -520, z: -60, height: 62 },
  hangars: [
    { id: 'H1', x: -560, z: 60, w: 80, d: 60, h: 22 },
    { id: 'H2', x: 560, z: 60, w: 80, d: 60, h: 22 }
  ],
  cargo: { x: 840, z: -60, w: 120, d: 60, h: 14 },
  fuel: { x: -840, z: 60 },
  curbRoad: { z: -95, x0: -330, x1: 330 },
  serviceRoad: { z: 330, x0: -1000, x1: 1000 },
  apronLoop: [
    { x: -380, z: 0 }, { x: 380, z: 0 }, { x: 380, z: 135 }, { x: -380, z: 135 }
  ]
};

/** Runway threshold / exit coordinates used by the flight simulation. */
export function runwayEnds(runway) {
  if (runway === 'A') {
    return {
      z: LAYOUT.runwayA.z,
      westStart: -1200,          // arrivals land heading +X from the west
      touchdown: -1000,
      exitX: LAYOUT.connectors.westA,
      takeoffStart: LAYOUT.connectors.westA,
      direction: 1,               // +X
      heading: Math.PI / 2,
      spawnX: -2600
    };
  }
  return {
    z: LAYOUT.runwayB.z,
    westStart: 900,
    touchdown: 800,
    exitX: LAYOUT.connectors.eastB,
    takeoffStart: LAYOUT.connectors.eastApron,
    direction: -1,              // -X
    heading: -Math.PI / 2,
    spawnX: 2600
  };
}
