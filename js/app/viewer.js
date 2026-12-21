import * as THREE from 'three';
import { buildAirport } from '../world/airport.js';
import { createVehicles, VEHICLE_LABELS } from '../world/vehicles.js';
import { Environment } from '../world/environment.js';
import { CameraRig } from '../world/camera.js';
import { loadAircraftTemplates } from '../world/aircraft.js';
import { M, G } from '../world/materials.js';
import { Simulation } from '../sim/simulation.js';
import { generateSchedule, flattenFlights } from '../sim/schedule.js';
import { AIRCRAFT_TYPES, AIRLINES } from '../data/fleet.js';
import { LAYOUT } from '../world/layout.js';
import { escapeHtml } from '../util.js';

// The 3D application: renderer, scene, lights, world, simulation, picking and the inspector.
// Loading is staged so the loader screen can show real progress between steps.

const tick = () => new Promise((r) => setTimeout(r, 0));

export class Viewer {
  constructor(stage) {
    this.stage = stage;
    this.active = false;
    this.timeScale = 1;
    this.selected = null;          // aircraft record, vehicle or static building pick
    this.frames = 0;
    this.fpsAccum = 0;
    this.lastTime = performance.now();
    this.hoverAt = 0;
    this.inspectorTick = 0;
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.onAircraftChange = null;
    this.ready = false;
    this.el = {
      inspector: document.getElementById('inspector'),
      inspectorEmpty: document.getElementById('inspectorEmpty'),
      inspectorBody: document.getElementById('inspectorBody'),
      inspectorClose: document.getElementById('inspectorClose'),
      fps: document.getElementById('fpsOut'),
      draws: document.getElementById('drawOut')
    };
  }

  /** Builds everything. `progress(pct, label)` is called between steps. */
  async init(progress) {
    const report = (pct, label) => progress(pct, label);

    report(4, 'Starting renderer');
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.stage.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(50, 1, 1, 9000);

    const hemi = new THREE.HemisphereLight(0xcfe4f5, 0x3b4a3c, 0.9);
    const dir = new THREE.DirectionalLight(0xffffff, 2.6);
    dir.castShadow = true;
    dir.shadow.mapSize.set(2048, 2048);
    const sc = dir.shadow.camera;
    sc.left = -1100; sc.right = 1100; sc.top = 1100; sc.bottom = -1100; sc.near = 10; sc.far = 3200;
    dir.shadow.bias = -0.0004;
    dir.shadow.normalBias = 0.05;
    this.scene.add(hemi, dir, dir.target);
    this.hemi = hemi;
    this.sun = dir;

    report(10, 'Building environment');
    await tick();
    this.env = new Environment(this.scene, dir, hemi);
    this.rig = new CameraRig(this.camera, this.renderer.domElement);
    this.rig.onPick = (e) => this.pick(e);
    this.rig.onHover = (e) => this.hover(e);

    report(22, 'Laying out the airfield');
    await tick();
    this.airport = buildAirport(this.scene);

    report(40, 'Placing ground vehicles');
    await tick();
    this.vehicles = createVehicles(this.scene);

    report(50, 'Generating the day schedule');
    await tick();
    this.turnarounds = generateSchedule();
    this.flights = flattenFlights(this.turnarounds);

    report(58, 'Loading aircraft models');
    await tick();
    const types = Object.keys(AIRCRAFT_TYPES);
    this.modelSource = await loadAircraftTemplates(types, (done, total, code, source) => {
      report(58 + (done / total) * 28, `Aircraft ${code}: ${source === 'glb' ? 'GLB loaded' : 'built procedurally'} (${done}/${total})`);
    });

    report(88, 'Starting the simulation');
    await tick();
    this.sim = new Simulation(this.scene, this.turnarounds);
    this.markerGeo = G('marker', () => new THREE.OctahedronGeometry(1.4));
    this.markerMat = G('marker-mat', () => new THREE.MeshBasicMaterial({ color: 0xffb547, transparent: true, opacity: 0.95, depthWrite: false }));

    this.tip = document.createElement('div');
    this.tip.className = 'tip';
    this.tip.hidden = true;
    this.stage.appendChild(this.tip);

    this.el.inspectorClose.addEventListener('click', () => this.clearSelection());
    this.el.inspectorBody.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      if (btn.dataset.action === 'follow' && this.selected?.kind === 'aircraft') {
        this.focusAircraft(this.selected.rec.id, 'follow');
      }
      if (btn.dataset.action === 'tower') this.rig.setMode('tower');
    });

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.stage);
    this.resize();

    report(96, 'Preparing the first frame');
    await tick();
    this.renderOnce();
    this.ready = true;
    report(100, 'Ready');
    this.loopHandle = requestAnimationFrame((t) => this.loop(t));
  }

  resize() {
    const w = this.stage.clientWidth || 1;
    const h = this.stage.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
  }

  setActive(on) {
    this.active = on;
    if (on && this.ready) this.resize();
  }

  setSpeed(scale) {
    this.timeScale = scale;
  }

  /** Lens-style focus on an aircraft by its record id, used by the fleet and schedule pages. */
  focusAircraft(id, mode = 'follow') {
    const rec = this.sim.byObject.get(id);
    if (!rec) return false;
    this.selectRecord(rec);
    this.rig.setMode(mode, true, rec);
    return true;
  }

  /** The first record of a type that is on the apron or in the air, or null. */
  firstOfType(code) {
    return this.sim.byType(code)[0] ?? null;
  }

  // ---- Frame loop ----------------------------------------------------------

  loop(now) {
    this.loopHandle = requestAnimationFrame((t) => this.loop(t));
    const dt = Math.min(0.05, Math.max(0, (now - this.lastTime) / 1000));
    this.lastTime = now;

    // The schedule always advances so the dashboard stays live. Scenery and camera only
    // update while the simulation page is on screen, to save CPU elsewhere.
    this.sim.update(dt, this.timeScale);
    this.checkSelection();
    this.onFrame?.(dt, now);

    if (this.active) {
      this.vehicles.update(dt, this.timeScale);
      this.env.update(dt, this.timeScale, this.rig.current.center);
      this.rig.update(dt);
      this.updateMarker(dt);
    }

    if (this.active) {
      this.renderer.render(this.scene, this.camera);
      this.frames++;
      this.fpsAccum += dt;
      if (this.fpsAccum >= 0.5) {
        this.el.fps.textContent = Math.round(this.frames / this.fpsAccum);
        this.el.draws.textContent = this.renderer.info.render.calls;
        this.frames = 0;
        this.fpsAccum = 0;
      }
      this.inspectorTick += dt;
      if (this.inspectorTick > 0.25 && this.selected) {
        this.inspectorTick = 0;
        this.renderInspector();
      }
    }
  }

  renderOnce() {
    this.renderer.render(this.scene, this.camera);
  }

  // ---- Picking -------------------------------------------------------------

  setPointer(e) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
  }

  pickables() {
    return [
      ...this.sim.list().map((r) => r.object),
      ...this.vehicles.list.map((v) => v.object),
      ...this.airport.pickables
    ];
  }

  /** Returns the userData.pick of the first hit, walking up to the owning group. */
  hitInfo(e) {
    this.setPointer(e);
    const hits = this.raycaster.intersectObjects(this.pickables(), true);
    for (const h of hits) {
      let o = h.object;
      while (o) {
        if (o.userData?.pick) return o.userData.pick;
        o = o.parent;
      }
    }
    return null;
  }

  pick(e) {
    if (!this.ready) return;
    const info = this.hitInfo(e);
    if (!info) {
      this.clearSelection();
      return;
    }
    if (info.type === 'aircraft') {
      const rec = this.sim.byObject.get(info.id);
      if (rec) this.selectRecord(rec);
      return;
    }
    if (info.type === 'vehicle') {
      const v = this.vehicles.list.find((x) => x.id === info.id);
      this.selectVehicle(v);
      return;
    }
    this.selectStatic(info);
  }

  hover(e) {
    const now = performance.now();
    if (now - this.hoverAt < 70) return;
    this.hoverAt = now;
    const info = this.hitInfo(e);
    const hoverable = info && (info.type === 'aircraft' || info.type === 'vehicle');
    this.renderer.domElement.classList.toggle('is-hover-target', !!info);
    if (!hoverable) {
      this.tip.hidden = true;
      return;
    }
    let label;
    if (info.type === 'aircraft') {
      const rec = this.sim.byObject.get(info.id);
      label = rec ? `${rec.callsign} · ${rec.phase}` : info.id;
    } else {
      label = VEHICLE_LABELS[info.kind] ?? info.kind;
    }
    const rect = this.stage.getBoundingClientRect();
    this.tip.textContent = label;
    this.tip.style.left = `${e.clientX - rect.left}px`;
    this.tip.style.top = `${e.clientY - rect.top}px`;
    this.tip.hidden = false;
  }

  // ---- Selection and inspector --------------------------------------------

  selectRecord(rec) {
    this.clearMarker();
    this.selected = { kind: 'aircraft', rec };
    const marker = new THREE.Mesh(this.markerGeo, this.markerMat);
    marker.position.set(0, 14 + rec.spec.finHeight, 0);
    marker.name = 'selection-marker';
    rec.object.add(marker);
    this.marker = marker;
    this.onAircraftChange?.(rec.id);
    this.renderInspector();
    this.el.inspector.classList.remove('is-collapsed');
  }

  selectVehicle(v) {
    if (!v) return;
    this.clearMarker();
    this.selected = { kind: 'vehicle', vehicle: v };
    this.renderInspector();
    this.el.inspector.classList.remove('is-collapsed');
  }

  selectStatic(info) {
    this.clearMarker();
    this.selected = { kind: 'static', info };
    this.renderInspector();
    this.el.inspector.classList.remove('is-collapsed');
  }

  clearSelection() {
    this.clearMarker();
    this.selected = null;
    this.el.inspectorBody.hidden = true;
    this.el.inspectorEmpty.hidden = false;
    this.onAircraftChange?.(null);
  }

  clearMarker() {
    if (this.marker) {
      this.marker.removeFromParent();
      this.marker = null;
    }
  }

  updateMarker(dt) {
    if (!this.marker) return;
    this.marker.rotation.y += dt * 2.2;
    this.marker.position.y = 14 + this.selected.rec.spec.finHeight + Math.sin(performance.now() * 0.003) * 0.6;
  }

  /** Keeps a selected record in sync when it despawns. */
  checkSelection() {
    if (this.selected?.kind === 'aircraft' && !this.sim.byObject.has(this.selected.rec.id)) {
      this.clearSelection();
    }
  }

  renderInspector() {
    const sel = this.selected;
    if (!sel) return;
    this.el.inspectorEmpty.hidden = true;
    this.el.inspectorBody.hidden = false;
    const body = this.el.inspectorBody;

    if (sel.kind === 'aircraft') {
      const rec = sel.rec;
      if (!this.sim.byObject.has(rec.id)) { this.clearSelection(); return; }
      const spec = rec.spec;
      const kts = Math.round((rec.v || 0) * 1.944);
      const alt = Math.round((rec.object.position.y || 0) * 3.281);
      const progress = rec.path ? Math.round(Math.min(1, rec.s / rec.path.total) * 100) : 100;
      const gate = rec.ta.gate.id;
      body.innerHTML = `
        <div class="inspector__head">
          <span class="inspector__code">${escapeHtml(rec.callsign)}</span>
          <span class="muted">${escapeHtml(rec.airline.name)} · ${escapeHtml(spec.name)}</span>
        </div>
        <div class="inspector__grid">
          <div class="stat"><div class="stat__k">Phase</div><div class="stat__v">${escapeHtml(rec.phase)}</div></div>
          <div class="stat"><div class="stat__k">Runway</div><div class="stat__v">${escapeHtml(rec.runway ?? '—')}</div></div>
          <div class="stat"><div class="stat__k">Gate</div><div class="stat__v">${escapeHtml(gate)}</div></div>
          <div class="stat"><div class="stat__k">Ground speed</div><div class="stat__v">${kts} kt</div></div>
          <div class="stat"><div class="stat__k">Altitude</div><div class="stat__v">${alt} ft</div></div>
          <div class="stat"><div class="stat__k">Seats</div><div class="stat__v">${spec.seats}</div></div>
          <div class="stat"><div class="stat__k">Cruise</div><div class="stat__v">${spec.cruiseKts} kt</div></div>
          <div class="stat"><div class="stat__k">Range</div><div class="stat__v">${spec.rangeKm.toLocaleString()} km</div></div>
        </div>
        <div class="progress" role="progressbar" aria-valuenow="${progress}" aria-valuemin="0" aria-valuemax="100"><span style="width:${progress}%"></span></div>
        <p class="muted" style="font-size:12px">Track progress along this movement. ${this.modelSource?.[rec.typeCode] === 'glb' ? 'Model: GLB.' : 'Model: procedural.'}</p>
        <div class="hud__row">
          <button class="btn btn--primary" data-action="follow">Follow aircraft</button>
        </div>`;
      return;
    }

    if (sel.kind === 'vehicle') {
      const v = sel.vehicle;
      body.innerHTML = `
        <div class="inspector__head">
          <span class="inspector__code">${escapeHtml(v.id)}</span>
          <span class="muted">${escapeHtml(VEHICLE_LABELS[v.kind] ?? v.kind)}</span>
        </div>
        <div class="inspector__grid">
          <div class="stat"><div class="stat__k">Speed</div><div class="stat__v">${(v.speed * 3.6).toFixed(0)} km/h</div></div>
          <div class="stat"><div class="stat__k">Route</div><div class="stat__v">${v.kind === 'bus' ? 'Curb road' : v.kind === 'fuel' ? 'Service road' : 'Apron loop'}</div></div>
        </div>
        <p class="muted" style="font-size:12px">Ground services follow fixed routes and keep clear of the runways.</p>`;
      return;
    }

    const info = sel.info;
    const copy = {
      terminal: this.terminalHtml(),
      tower: this.towerHtml(),
      hangar: `<div class="inspector__head"><span class="inspector__code">${escapeHtml(info.id)}</span><span class="muted">Maintenance hangar</span></div><p class="muted">Arched steel hangar with a 80 m clear span, used for maintenance checks and storage.</p>`,
      cargo: `<div class="inspector__head"><span class="inspector__code">CARGO</span><span class="muted">Cargo warehouse</span></div><p class="muted">Freight handling for ${escapeHtml(AIRLINES[4].name)} and partner carriers, with direct access to the apron lane.</p>`,
      fuel: `<div class="inspector__head"><span class="inspector__code">FUEL</span><span class="muted">Fuel farm</span></div><p class="muted">Three bulk storage tanks feed the fuel bowsers that service stands and runway-side aircraft.</p>`
    }[info.type] ?? `<p class="muted">${escapeHtml(info.type)}</p>`;
    body.innerHTML = copy;
  }

  terminalHtml() {
    const gates = LAYOUT.gates.map((g) => {
      const occupant = this.sim.list().find((r) => r.ta.gate.id === g.id && r.phase === 'Parked');
      return `<div class="row-item"><div><div class="row-item__title">${g.id}</div><div class="row-item__meta">${occupant ? escapeHtml(occupant.callsign) : 'Available'}</div></div><span class="pill ${occupant ? 'pill--busy' : 'pill--ok'}">${occupant ? 'Occupied' : 'Free'}</span></div>`;
    }).join('');
    return `<div class="inspector__head"><span class="inspector__code">T1</span><span class="muted">Passenger terminal</span></div>
      <p class="muted" style="font-size:12px">Seven contact gates on the apron. Gate status updates live.</p>
      <div style="display:grid;gap:8px;max-height:240px;overflow:auto">${gates}</div>`;
  }

  towerHtml() {
    const count = (k) => this.sim.runwayMoves[k].length;
    return `<div class="inspector__head"><span class="inspector__code">TWR</span><span class="muted">Air traffic control tower</span></div>
      <div class="inspector__grid">
        <div class="stat"><div class="stat__k">Runway A movements</div><div class="stat__v">${count('A')} / hr</div></div>
        <div class="stat"><div class="stat__k">Runway B movements</div><div class="stat__v">${count('B')} / hr</div></div>
      </div>
      <div class="hud__row"><button class="btn" data-action="tower">View from tower</button></div>`;
  }

  // ---- Helpers for the UI --------------------------------------------------

  /** Stats the dashboard reads each refresh. */
  stats() {
    return this.sim.stats();
  }
}

