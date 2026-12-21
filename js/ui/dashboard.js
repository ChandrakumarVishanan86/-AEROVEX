import { WEATHER_PRESETS, AIRPORT_NAME, AIRPORT_CODE } from '../data/fleet.js';
import { LAYOUT } from '../world/layout.js';
import { escapeHtml, fmtClock } from '../util.js';

// Operations dashboard. Reads the live simulation and redraws on an interval.

const $ = (id) => document.getElementById(id);

export class Dashboard {
  constructor(viewer, goToAircraft) {
    this.viewer = viewer;
    this.goToAircraft = goToAircraft;
    this.canvas = $('chartMovements');
    this.hourCounts = this.computeHourCounts();
    this.lastWeather = null;

    this.el = {
      clock: $('dashClock'),
      active: $('kpiActive'),
      onTime: $('kpiOnTime'),
      runway: $('kpiRunway'),
      terminal: $('kpiTerminal'),
      runways: $('runwayList'),
      terminals: $('terminalList'),
      weather: $('weatherBox'),
      tableBody: document.querySelector('#activeTable tbody')
    };

    this.el.tableBody.addEventListener('click', (e) => {
      const row = e.target.closest('tr[data-id]');
      if (row) this.goToAircraft(row.dataset.id);
    });
    this.el.tableBody.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('tr[data-id]')) {
        e.preventDefault();
        this.goToAircraft(e.target.dataset.id);
      }
    });

    window.addEventListener('resize', () => this.drawChart());
    this.drawChart();
  }

  computeHourCounts() {
    const counts = new Array(24).fill(0);
    for (const ta of this.viewer.turnarounds) {
      counts[Math.floor(ta.arr.time / 3600) % 24]++;
      counts[Math.floor(ta.dep.time / 3600) % 24]++;
    }
    return counts;
  }

  /** Called every half second while the dashboard is visible. */
  refresh() {
    const sim = this.viewer.sim;
    const stats = sim.stats();
    const env = this.viewer.env;

    this.el.clock.textContent = `Simulation time ${fmtClock(sim.clock)} · ${AIRPORT_NAME} (${AIRPORT_CODE})`;
    this.el.active.textContent = stats.active;
    this.el.onTime.textContent = `${Math.round(stats.onTimeRate)}%`;
    const avgUtil = (stats.runwayUtil.A + stats.runwayUtil.B) / 2;
    this.el.runway.textContent = `${Math.round(avgUtil)}%`;
    this.el.terminal.textContent = `${Math.round(stats.terminalOccupancy)}%`;

    this.renderRunways(stats);
    this.renderTerminal(stats);

    if (this.lastWeather !== env.weather) {
      this.lastWeather = env.weather;
      this.renderWeather();
    }
    this.renderTable();
    this.drawChart(sim.clock);
  }

  renderRunways(stats) {
    const list = this.viewer.sim.list();
    const rows = [
      { key: 'A', name: 'Runway A', dir: 'West to east', cfg: LAYOUT.runwayA },
      { key: 'B', name: 'Runway B', dir: 'East to west', cfg: LAYOUT.runwayB }
    ].map((r) => {
      const busy = list.find((a) => a.runway === r.key && (a.phase === 'Landing' || a.phase === 'Takeoff'));
      const util = Math.round(stats.runwayUtil[r.key]);
      const status = busy
        ? `<span class="pill pill--busy">${escapeHtml(busy.phase)}</span>`
        : '<span class="pill pill--ok">Clear</span>';
      return `<li class="row-item">
        <div><div class="row-item__title">${r.name}</div><div class="row-item__meta">${r.dir} · ${r.cfg.x1 - r.cfg.x0} m × ${r.cfg.width} m</div></div>
        ${status}
        <div class="bar-wrap" aria-hidden="true"><span style="width:${util}%"></span></div>
        <div class="row-item__meta">Utilisation ${util}%</div>
      </li>`;
    });
    this.el.runways.innerHTML = rows.join('');
  }

  renderTerminal(stats) {
    const list = this.viewer.sim.list();
    const gates = LAYOUT.gates.map((g) => {
      const occupant = list.find((a) => a.ta.gate.id === g.id && a.phase === 'Parked');
      return `<li class="row-item">
        <div><div class="row-item__title">Gate ${g.id}</div><div class="row-item__meta">${occupant ? escapeHtml(occupant.callsign) : 'Stand available'}</div></div>
        <span class="pill ${occupant ? 'pill--busy' : 'pill--ok'}">${occupant ? 'Occupied' : 'Free'}</span>
      </li>`;
    }).join('');
    const head = `<li class="row-item">
      <div><div class="row-item__title">Passenger terminal T1</div><div class="row-item__meta">${stats.parked} of ${stats.gates} gates occupied</div></div>
      <span class="pill ${stats.parked >= stats.gates ? 'pill--warn' : 'pill--ok'}">${stats.parked >= stats.gates ? 'Full' : 'Open'}</span>
      <div class="bar-wrap" aria-hidden="true"><span style="width:${Math.round(stats.terminalOccupancy)}%"></span></div>
    </li>`;
    this.el.terminals.innerHTML = head + gates;
  }

  renderWeather() {
    const env = this.viewer.env;
    const w = WEATHER_PRESETS[env.weather];
    this.el.weather.innerHTML = `
      <div class="weather__temp" aria-label="${w.temp} degrees Celsius">${w.temp}°</div>
      <div class="weather__list">
        <div><b>${escapeHtml(w.label)}</b> · wind ${w.wind} kt ${escapeHtml(w.windDir)}</div>
        <div>Visibility <b>${escapeHtml(w.visibility)}</b></div>
        <div>Ceiling <b>${escapeHtml(w.ceiling)}</b></div>
        <div>QNH <b>${w.pressure} hPa</b> · humidity <b>${w.humidity}%</b></div>
      </div>`;
  }

  renderTable() {
    const list = this.viewer.sim.list().slice().sort((a, b) => a.callsign.localeCompare(b.callsign));
    const rows = list.map((r) => {
      const progress = r.path ? Math.round(Math.min(1, r.s / r.path.total) * 100) : 100;
      return `<tr data-id="${escapeHtml(r.id)}" tabindex="0" class="is-selectable">
        <td class="num">${escapeHtml(r.callsign)}</td>
        <td>${escapeHtml(r.typeCode)}</td>
        <td>${escapeHtml(r.phase)}</td>
        <td>${escapeHtml(r.runway ?? '—')}</td>
        <td>${escapeHtml(r.ta.gate.id)}</td>
        <td class="num">${progress}%</td>
      </tr>`;
    });
    this.el.tableBody.innerHTML = rows.length
      ? rows.join('')
      : '<tr><td colspan="6" class="muted">No aircraft in the simulated airspace right now.</td></tr>';
  }

  drawChart(clock = null) {
    const c = this.canvas;
    if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    const w = c.clientWidth;
    const h = c.clientHeight || 220;
    if (!w) return;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
    }
    const g = c.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);

    const pad = { l: 28, r: 8, t: 14, b: 26 };
    const plotW = w - pad.l - pad.r;
    const plotH = h - pad.t - pad.b;
    const max = Math.max(...this.hourCounts, 1);
    const bw = plotW / 24;
    const nowHour = clock == null ? -1 : Math.floor(clock / 3600) % 24;

    g.strokeStyle = 'rgba(190, 215, 245, 0.12)';
    g.fillStyle = '#6f7f96';
    g.font = '11px "IBM Plex Mono", monospace';
    g.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const y = pad.t + (plotH / 4) * i;
      g.beginPath();
      g.moveTo(pad.l, y);
      g.lineTo(w - pad.r, y);
      g.stroke();
      const v = Math.round(max - (max / 4) * i);
      g.fillText(String(v), 4, y + 4);
    }
    this.hourCounts.forEach((n, hour) => {
      const bh = (n / max) * plotH;
      const x = pad.l + hour * bw + bw * 0.18;
      const y = pad.t + plotH - bh;
      g.fillStyle = hour === nowHour ? '#ffb547' : 'rgba(127, 182, 217, 0.55)';
      g.beginPath();
      g.roundRect?.(x, y, bw * 0.64, bh, 3);
      if (!g.roundRect) g.rect(x, y, bw * 0.64, bh);
      g.fill();
      if (hour % 3 === 0) {
        g.fillStyle = '#6f7f96';
        g.fillText(`${String(hour).padStart(2, '0')}`, x - 2, h - 8);
      }
    });
  }
}
