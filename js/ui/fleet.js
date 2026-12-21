import { AIRCRAFT_TYPES } from '../data/fleet.js';
import { escapeHtml } from '../util.js';

// Fleet page: one card per aircraft type with live counts from the simulation.

export class FleetPage {
  constructor(viewer, goToType, notify) {
    this.viewer = viewer;
    this.goToType = goToType;
    this.notify = notify;
    this.grid = document.getElementById('fleetGrid');
    this.built = false;
    this.grid.addEventListener('click', (e) => {
      const card = e.target.closest('[data-type]');
      if (card) this.goToType(card.dataset.type);
    });
  }

  render() {
    const sim = this.viewer.sim;
    const html = Object.values(AIRCRAFT_TYPES).map((s) => {
      const live = sim.byType(s.code);
      const onGround = live.filter((r) => r.phase === 'Parked').length;
      const airborne = live.length - onGround;
      return `<button class="plane-card glass" data-type="${escapeHtml(s.code)}" type="button" aria-label="Show ${escapeHtml(s.name)} in the simulation">
        <div class="plane-card__code">${escapeHtml(s.code)} · ${escapeHtml(s.category)}</div>
        <div class="plane-card__name">${escapeHtml(s.name)}</div>
        <div class="plane-card__spec">${s.seats} seats · ${s.length} m long · ${s.span} m span</div>
        <div class="plane-card__spec">${s.cruiseKts} kt cruise · ${s.rangeKm.toLocaleString()} km range</div>
        <div class="plane-card__spec" style="margin-top:12px;color:var(--ink-0)">${live.length} in service · ${onGround} at gate · ${airborne} moving</div>
      </button>`;
    }).join('');
    this.grid.innerHTML = html;
    this.built = true;
  }
}
