import { escapeHtml, fmtClock } from '../util.js';

// Flight schedule page: filter by direction, search, and jump to an aircraft in the simulation.

const $ = (id) => document.getElementById(id);

const STATUS_CLASS = {
  'Scheduled': '',
  'Inbound': 'pill--ok',
  'Approach': 'pill--ok',
  'Landing': 'pill--busy',
  'Taxi in': 'pill--busy',
  'At gate': 'pill--ok',
  'Parked': 'pill--ok',
  'Boarding': 'pill--busy',
  'Pushback': 'pill--busy',
  'Taxi out': 'pill--busy',
  'Holding': 'pill--busy',
  'Takeoff': 'pill--busy',
  'Climb': 'pill--ok',
  'Departed': '',
  'Arrived': '',
  'Delayed': 'pill--warn'
};

export class FlightsPage {
  constructor(viewer, goToAircraft, notify) {
    this.viewer = viewer;
    this.goToAircraft = goToAircraft;
    this.notify = notify;
    this.filter = 'all';
    this.query = '';
    this.tbody = document.querySelector('#scheduleTable tbody');
    this.search = $('flightSearch');

    document.querySelectorAll('[data-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.filter = btn.dataset.filter;
        document.querySelectorAll('[data-filter]').forEach((b) => {
          const on = b === btn;
          b.classList.toggle('is-active', on);
          b.setAttribute('aria-checked', String(on));
        });
        this.render();
      });
    });
    this.search.addEventListener('input', () => {
      this.query = this.search.value.trim().toLowerCase();
      this.render();
    });
    this.tbody.addEventListener('click', (e) => {
      const row = e.target.closest('tr[data-ta]');
      if (!row) return;
      const rec = this.viewer.sim.records.get(row.dataset.ta);
      if (!rec) {
        this.notify('That aircraft is not on the apron or in the air yet.');
        return;
      }
      this.goToAircraft(rec.id);
    });
  }

  visibleRows() {
    return this.viewer.flights.filter((f) => {
      if (this.filter !== 'all' && f.kind !== this.filter) return false;
      if (!this.query) return true;
      return `${f.no} ${f.airline.name} ${f.route} ${f.type}`.toLowerCase().includes(this.query);
    });
  }

  /** Redraws the table. Status text is recomputed from the live simulation. */
  render() {
    const sim = this.viewer.sim;
    const rows = this.visibleRows();
    if (!rows.length) {
      this.tbody.innerHTML = '<tr><td colspan="7" class="muted">No flights match this filter.</td></tr>';
      return;
    }
    this.tbody.innerHTML = rows.map((f) => {
      const status = sim.flightStatus(f);
      const delayed = f.delay > 15;
      const rec = sim.records.get(f.ta.id);
      const cls = STATUS_CLASS[status] ?? '';
      const timeCell = delayed
        ? `${fmtClock(f.time)} <span class="muted">+${f.delay}m</span>`
        : fmtClock(f.time);
      return `<tr data-ta="${escapeHtml(f.ta.id)}" class="${rec ? 'is-selectable' : ''}" tabindex="${rec ? 0 : -1}">
        <td class="num">${timeCell}</td>
        <td class="num">${escapeHtml(f.no)}</td>
        <td>${escapeHtml(f.airline.name)}</td>
        <td>${escapeHtml(f.route)}</td>
        <td>${escapeHtml(f.type)}</td>
        <td class="num">${escapeHtml(f.gate)}</td>
        <td>${cls ? `<span class="pill ${cls}">${escapeHtml(status)}</span>` : escapeHtml(status)}</td>
      </tr>`;
    }).join('');
  }
}
