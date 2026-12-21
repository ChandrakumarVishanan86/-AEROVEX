import { createAircraft, animateAircraftParts } from '../world/aircraft.js';
import { PathFollower } from '../world/path.js';
import { LAYOUT, runwayEnds } from '../world/layout.js';
import { SIM_START, SIM_DAY } from './schedule.js';
import { angleDelta, clamp } from '../util.js';
import { AIRCRAFT_TYPES } from '../data/fleet.js';

// Turns the schedule into moving aircraft. Each turnaround is:
//   arrival (approach → landing → taxi in) → parked at gate → pushback → taxi out → takeoff.
// Aircraft advance along PathFollower routes. Speeds come from per-point `v` values.

const RUNWAY_OCCUPY_S = 90;          // seconds an aircraft holds a runway per movement
const DELAY_THRESHOLD_MIN = 15;      // on-time means delay of 15 minutes or less

let nextAircraftNumber = 1;

function arrivalPoints(ta) {
  const gate = ta.gate;
  if (ta.runwayArr === 'A') {
    const e = runwayEnds('A');
    return [
      { x: e.spawnX, y: 500, z: e.z, v: 75, label: 'Approach' },
      { x: e.touchdown, y: 0, z: e.z, v: 70, label: 'Landing' },
      { x: e.exitX, y: 0, z: e.z, v: 12, label: 'Landing' },
      { x: e.exitX, y: 0, z: LAYOUT.taxiNorth.z, v: 10, label: 'Taxi in' },
      { x: LAYOUT.connectors.westApron, y: 0, z: LAYOUT.taxiNorth.z, v: 10, label: 'Taxi in' },
      { x: LAYOUT.connectors.westApron, y: 0, z: LAYOUT.apronLane.z, v: 10, label: 'Taxi in' },
      { x: gate.x, y: 0, z: LAYOUT.apronLane.z, v: 8, label: 'Taxi in' },
      { x: gate.x, y: 0, z: gate.z, v: 3, label: 'Taxi in' },
      { x: gate.x, y: 0, z: gate.z, v: 0, label: 'Parked' }
    ];
  }
  const e = runwayEnds('B');
  return [
    { x: e.spawnX, y: 500, z: e.z, v: 75, label: 'Approach' },
    { x: e.touchdown, y: 0, z: e.z, v: 70, label: 'Landing' },
    { x: e.exitX, y: 0, z: e.z, v: 12, label: 'Landing' },
    { x: e.exitX, y: 0, z: LAYOUT.taxiSouth.z, v: 10, label: 'Taxi in' },
    { x: LAYOUT.connectors.eastApron, y: 0, z: LAYOUT.taxiSouth.z, v: 10, label: 'Taxi in' },
    { x: LAYOUT.connectors.eastApron, y: 0, z: LAYOUT.apronLane.z, v: 10, label: 'Taxi in' },
    { x: gate.x, y: 0, z: LAYOUT.apronLane.z, v: 8, label: 'Taxi in' },
    { x: gate.x, y: 0, z: gate.z, v: 3, label: 'Taxi in' },
    { x: gate.x, y: 0, z: gate.z, v: 0, label: 'Parked' }
  ];
}

function departurePoints(ta) {
  const gate = ta.gate;
  const lane = LAYOUT.apronLane.z;
  if (ta.runwayDep === 'A') {
    return [
      { x: gate.x, y: 0, z: gate.z, v: 2, reverse: true, label: 'Pushback' },
      { x: gate.x, y: 0, z: lane, v: 3, label: 'Pushback' },
      { x: LAYOUT.connectors.westApron, y: 0, z: lane, v: 8, label: 'Taxi out' },
      { x: LAYOUT.connectors.westApron, y: 0, z: LAYOUT.taxiNorth.z, v: 10, label: 'Taxi out' },
      { x: LAYOUT.connectors.westA, y: 0, z: LAYOUT.taxiNorth.z, v: 10, label: 'Taxi out' },
      { x: LAYOUT.connectors.westA, y: 0, z: LAYOUT.runwayA.z, v: 5, label: 'Holding' },
      { x: -100, y: 0, z: LAYOUT.runwayA.z, v: 72, label: 'Takeoff' },
      { x: 900, y: 40, z: LAYOUT.runwayA.z, v: 85, label: 'Climb' },
      { x: 2600, y: 900, z: LAYOUT.runwayA.z, v: 95, label: 'Climb' },
      { x: 3600, y: 1400, z: LAYOUT.runwayA.z, v: 95, label: 'Climb' }
    ];
  }
  return [
    { x: gate.x, y: 0, z: gate.z, v: 2, reverse: true, label: 'Pushback' },
    { x: gate.x, y: 0, z: lane, v: 3, label: 'Pushback' },
    { x: LAYOUT.connectors.eastApron, y: 0, z: lane, v: 8, label: 'Taxi out' },
    { x: LAYOUT.connectors.eastApron, y: 0, z: LAYOUT.runwayB.z, v: 5, label: 'Holding' },
    { x: -200, y: 0, z: LAYOUT.runwayB.z, v: 72, label: 'Takeoff' },
    { x: -1100, y: 60, z: LAYOUT.runwayB.z, v: 85, label: 'Climb' },
    { x: -2600, y: 900, z: LAYOUT.runwayB.z, v: 95, label: 'Climb' },
    { x: -3600, y: 1400, z: LAYOUT.runwayB.z, v: 95, label: 'Climb' }
  ];
}

export class Simulation {
  constructor(scene, turnarounds) {
    this.scene = scene;
    this.turnarounds = turnarounds;
    this.clock = SIM_START;
    this.records = new Map();          // turnaround id -> aircraft record
    this.byObject = new Map();         // aircraft id -> record (for picking)
    this.runwayMoves = { A: [], B: [] };
    this.gateCount = LAYOUT.gates.length;
    this.elapsedReal = 0;

    this.seedDay();
  }

  /** Starts the day with turnarounds already in progress, so the apron is not empty at 08:00. */
  seedDay() {
    for (const ta of this.turnarounds) {
      ta.state = 'scheduled';
      ta.arrived = false;
      if (ta.arr.time < this.clock && ta.dep.time > this.clock) this.spawnParked(ta);
      else if (ta.dep.time <= this.clock) ta.state = 'departed';
    }
  }

  /** Clears the apron and restarts the schedule at 08:00 when the 24-hour clock wraps. */
  resetDay() {
    for (const rec of Array.from(this.records.values())) this.despawn(rec);
    this.runwayMoves = { A: [], B: [] };
    this.clock = SIM_START;
    this.seedDay();
  }

  /** Creates an aircraft record and adds it to the scene. */
  makeRecord(ta, callsign) {
    const id = `AC-${String(nextAircraftNumber++).padStart(3, '0')}`;
    const made = createAircraft(ta.type, ta.airline, id);
    const object = made.object;
    object.userData.pick = { type: 'aircraft', id, ta: ta.id };
    this.scene.add(object);
    const rec = {
      id,
      ta,
      typeCode: ta.type,
      spec: AIRCRAFT_TYPES[ta.type],
      airline: ta.airline,
      callsign,
      object,
      path: null,
      s: 0,
      v: 0,
      heading: 0,
      pitch: 0,
      phase: 'Scheduled',
      kind: 'arrival',
      runway: null,
      lastLabel: null
    };
    this.records.set(ta.id, rec);
    this.byObject.set(id, rec);
    return rec;
  }

  spawnParked(ta) {
    const rec = this.makeRecord(ta, ta.arr.no);
    rec.phase = 'Parked';
    rec.runway = ta.runwayArr;
    rec.heading = ta.gate.heading;
    rec.object.position.set(ta.gate.x, 0, ta.gate.z);
    rec.object.rotation.set(0, rec.heading, 0, 'YXZ');
    ta.state = 'parked';
    ta.arrived = true;
    return rec;
  }

  spawnArrival(ta) {
    const rec = this.makeRecord(ta, ta.arr.no);
    rec.kind = 'arrival';
    rec.runway = ta.runwayArr;
    rec.path = new PathFollower(arrivalPoints(ta));
    rec.s = 0;
    ta.state = 'inbound';
    return rec;
  }

  startDeparture(rec) {
    const ta = rec.ta;
    rec.kind = 'departure';
    rec.callsign = ta.dep.no;
    rec.runway = ta.runwayDep;
    rec.path = new PathFollower(departurePoints(ta));
    rec.s = 0;
    rec.lastLabel = null;
    ta.state = 'outbound';
  }

  despawn(rec) {
    this.scene.remove(rec.object);
    // Instanced window meshes hold their own GPU buffers, so release them explicitly.
    rec.object.traverse((o) => { if (o.isInstancedMesh) o.dispose(); });
    this.byObject.delete(rec.id);
    this.records.delete(rec.ta.id);
    rec.ta.state = 'departed';
    rec.phase = 'Departed';
  }

  /** Advances the clock and all aircraft. timeScale 0 pauses everything. */
  update(dt, timeScale) {
    if (timeScale === 0) return;
    this.elapsedReal += dt;
    const next = this.clock + dt * timeScale * 60;
    if (next >= SIM_DAY) {
      this.resetDay();
      return;
    }
    this.clock = next;

    // Spawn arrivals and trigger departures when their scheduled time (plus delay) is reached.
    for (const ta of this.turnarounds) {
      if (ta.state === 'scheduled' && this.clock >= ta.arr.time + ta.arr.delay * 60 && ta.arr.time <= this.clock + 1) {
        this.spawnArrival(ta);
      }
      const rec = this.records.get(ta.id);
      if (rec && rec.phase === 'Parked' && ta.state === 'parked' && this.clock >= ta.dep.time + ta.dep.delay * 60) {
        this.startDeparture(rec);
      }
    }

    for (const rec of Array.from(this.records.values())) {
      if (rec.phase === 'Parked' && rec.kind === 'arrival') continue;
      this.moveRecord(rec, dt, timeScale);
    }
  }

  moveRecord(rec, dt, timeScale) {
    if (!rec.path) return;
    const prev = rec.path.sample(rec.s);
    const speed = prev.v ?? rec.v ?? 10;
    rec.s += Math.max(0, speed) * dt * timeScale;
    const p = rec.path.sample(rec.s);
    rec.v = p.v ?? speed;
    rec.pitch = p.pitch;

    const obj = rec.object;
    obj.position.set(p.x, p.y, p.z);
    const target = p.heading + (p.reverse ? Math.PI : 0);
    if (rec.heading === 0 && rec.s < 1) rec.heading = target;   // first frame: no swing
    rec.heading += angleDelta(rec.heading, target) * Math.min(1, dt * timeScale * 3);
    obj.rotation.set(-clamp(rec.pitch, -0.4, 0.4), rec.heading, 0, 'YXZ');
    animateAircraftParts(obj, dt * timeScale, rec.v);

    // Phase labels, and runway movement events when the aircraft enters a runway.
    if (p.label && p.label !== rec.lastLabel) {
      rec.lastLabel = p.label;
      rec.phase = p.label;
      if (p.label === 'Landing' || p.label === 'Takeoff') {
        this.runwayMoves[rec.runway].push(this.clock);
      }
    }

    const done = !rec.path.closed && rec.s >= rec.path.total - 0.01;
    if (done) {
      if (rec.kind === 'arrival') {
        rec.phase = 'Parked';
        rec.lastLabel = 'Parked';
        rec.ta.state = 'parked';
        rec.ta.arrived = true;
        rec.path = null;
        rec.v = 0;
        obj.position.set(rec.ta.gate.x, 0, rec.ta.gate.z);
        rec.heading = rec.ta.gate.heading;
        obj.rotation.set(0, rec.heading, 0, 'YXZ');
      } else {
        this.despawn(rec);
      }
    }
  }

  /** Aircraft currently in the simulation, for the dashboard and the inspector. */
  list() {
    return Array.from(this.records.values());
  }

  /** Records for a given aircraft type, used by the fleet page. */
  byType(code) {
    return this.list().filter((r) => r.typeCode === code);
  }

  /** Status text for a schedule row. */
  flightStatus(flight) {
    const ta = flight.ta;
    const late = flight.delay > DELAY_THRESHOLD_MIN;
    const rec = this.records.get(ta.id);
    if (flight.kind === 'arr') {
      if (ta.state === 'scheduled') return this.clock >= flight.time - 900 ? 'Inbound' : 'Scheduled';
      if (rec) return rec.phase === 'Parked' ? 'At gate' : rec.phase;
      return ta.arrived ? 'Arrived' : 'Scheduled';
    }
    if (ta.state === 'departed') return 'Departed';
    if (ta.state === 'outbound' && rec) return rec.phase;
    if (ta.state === 'parked' || ta.state === 'inbound') {
      if (this.clock >= flight.time - 900) return late ? 'Delayed' : 'Boarding';
      return 'At gate';
    }
    return 'Scheduled';
  }

  /** Summary numbers used by the dashboard. */
  stats() {
    const active = this.list();
    const parked = active.filter((r) => r.phase === 'Parked').length;
    const hourCutoff = this.clock - 3600;
    const util = {};
    for (const key of ['A', 'B']) {
      // Only the last simulated hour of movements counts towards utilisation.
      this.runwayMoves[key] = this.runwayMoves[key].filter((t) => t >= hourCutoff);
      util[key] = clamp((this.runwayMoves[key].length * RUNWAY_OCCUPY_S / 3600) * 100, 0, 100);
    }
    const flightsDue = [];
    for (const ta of this.turnarounds) {
      if (ta.arr.time <= this.clock) flightsDue.push(ta.arr);
      if (ta.dep.time <= this.clock) flightsDue.push(ta.dep);
    }
    const onTime = flightsDue.filter((f) => f.delay <= DELAY_THRESHOLD_MIN).length;
    return {
      active: active.length,
      parked,
      gates: this.gateCount,
      terminalOccupancy: (parked / this.gateCount) * 100,
      runwayUtil: util,
      onTimeRate: flightsDue.length ? (onTime / flightsDue.length) * 100 : 100,
      movementsDone: flightsDue.length
    };
  }
}
