import { Viewer } from './app/viewer.js';
import { Router } from './ui/router.js';
import { Dashboard } from './ui/dashboard.js';
import { FlightsPage } from './ui/flights.js';
import { FleetPage } from './ui/fleet.js';

// Entry point. Boots the 3D viewer with a progress loader, then wires the HUD, pages and shortcuts.

const gsap = window.gsap;
const $ = (id) => document.getElementById(id);

let toastTimer = null;
function notify(message) {
  const el = $('toast');
  el.textContent = message;
  el.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('is-visible'), 2600);
}

function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

/** Sets aria-checked and the active class on a segmented control, matching a data attribute. */
function setSegmented(attr, value) {
  document.querySelectorAll(`[${attr}]`).forEach((btn) => {
    const on = btn.getAttribute(attr) === String(value);
    btn.classList.toggle('is-active', on);
    btn.setAttribute('aria-checked', String(on));
  });
}

async function boot() {
  const loader = $('loader');
  const status = $('loaderStatus');
  const bar = $('loaderBar');
  const pct = $('loaderPercent');

  const setProgress = (p, label) => {
    bar.style.width = `${Math.min(100, p)}%`;
    pct.textContent = `${Math.round(Math.min(100, p))}%`;
    if (label) status.textContent = label;
  };

  if (!webglAvailable()) {
    status.textContent = 'WebGL is not available in this browser. Turn on hardware acceleration or try another browser.';
    return;
  }

  // The app needs real layout size before the renderer starts, so show it behind the loader.
  $('app').hidden = false;
  const stage = $('stage');
  const viewer = new Viewer(stage);

  try {
    await viewer.init(setProgress);
  } catch (err) {
    console.error('[AEROVEX] start-up failed', err);
    status.textContent = `Could not start the simulation: ${err.message || err}`;
    bar.style.background = 'var(--warn)';
    return;
  }

  // Pages.
  const goToAircraft = (id) => {
    router.navigate('simulation');
    if (!viewer.focusAircraft(id, 'follow')) notify('That aircraft has left the simulation.');
  };
  const goToType = (code) => {
    const rec = viewer.firstOfType(code);
    if (!rec) {
      notify(`No ${code} is on the apron or in the air right now.`);
      return;
    }
    router.navigate('simulation');
    viewer.focusAircraft(rec.id, 'follow');
  };
  const dashboard = new Dashboard(viewer, goToAircraft);
  const flights = new FlightsPage(viewer, goToAircraft, notify);
  const fleet = new FleetPage(viewer, goToType, notify);

  // Router with transitions.
  const router = new Router({
    onEnter: (route) => {
      viewer.setActive(route === 'simulation');
      if (route === 'dashboard') dashboard.refresh();
      if (route === 'flights') flights.render();
      if (route === 'fleet') fleet.render();
    },
    onLeave: (route) => {
      if (route === 'simulation') viewer.setActive(false);
    }
  });

  // Live refresh for visible pages, throttled.
  let dashAcc = 0, flightAcc = 0, fleetAcc = 0;
  viewer.onFrame = (dt) => {
    dashAcc += dt; flightAcc += dt; fleetAcc += dt;
    if (router.current === 'dashboard' && dashAcc > 0.5) { dashAcc = 0; dashboard.refresh(); }
    if (router.current === 'flights' && flightAcc > 1) { flightAcc = 0; flights.render(); }
    if (router.current === 'fleet' && fleetAcc > 2) { fleetAcc = 0; fleet.render(); }
  };

  // HUD: camera presets.
  const cameraButtons = document.querySelectorAll('[data-cam]');
  const chooseCamera = (mode) => {
    if (mode === 'follow') {
      const selected = viewer.selected?.kind === 'aircraft' ? viewer.selected.rec : null;
      const rec = selected ?? viewer.sim.list()[0];
      if (!rec) {
        notify('No aircraft are in the simulation right now.');
        return;
      }
      viewer.selectRecord(rec);
      viewer.rig.setMode('follow', true, rec);
      return;
    }
    viewer.rig.setMode(mode, true);
  };
  cameraButtons.forEach((btn) => btn.addEventListener('click', () => chooseCamera(btn.dataset.cam)));
  viewer.rig.onModeChange = (mode) => setSegmented('data-cam', mode);

  // HUD: time of day and weather.
  document.querySelectorAll('[data-time]').forEach((btn) => btn.addEventListener('click', () => {
    setSegmented('data-time', btn.dataset.time);
    viewer.env.setTime(btn.dataset.time);
  }));
  document.querySelectorAll('[data-weather]').forEach((btn) => btn.addEventListener('click', () => {
    setSegmented('data-weather', btn.dataset.weather);
    viewer.env.setWeather(btn.dataset.weather);
    dashboard.lastWeather = null;
  }));

  // HUD: simulation speed.
  const setSpeed = (n) => {
    viewer.setSpeed(n);
    setSegmented('data-speed', n);
    $('speedOut').textContent = n === 0 ? 'Paused' : `${n}×`;
  };
  document.querySelectorAll('[data-speed]').forEach((btn) => btn.addEventListener('click', () => setSpeed(Number(btn.dataset.speed))));

  // HUD: fullscreen and reset.
  const simView = $('view-simulation');
  const fsBtn = $('btnFullscreen');
  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      simView.requestFullscreen?.().catch(() => notify('Fullscreen was blocked by the browser.'));
    } else {
      document.exitFullscreen?.();
    }
  };
  fsBtn.addEventListener('click', toggleFullscreen);
  document.addEventListener('fullscreenchange', () => {
    const on = !!document.fullscreenElement;
    fsBtn.textContent = on ? 'Exit fullscreen' : 'Fullscreen';
    viewer.resize();
  });
  $('btnReset').addEventListener('click', () => {
    viewer.clearSelection();
    viewer.rig.setMode('orbit', true);
    notify('View reset');
  });

  // Keyboard shortcuts, ignored while typing in a field.
  window.addEventListener('keydown', (e) => {
    if (e.target.closest?.('input, textarea, select') || e.ctrlKey || e.metaKey || e.altKey) return;
    if (router.current !== 'simulation') return;
    const map = { '1': 'orbit', '2': 'tower', '3': 'follow', '4': 'apron' };
    if (map[e.key]) { chooseCamera(map[e.key]); return; }
    if (e.key.toLowerCase() === 'f') toggleFullscreen();
    if (e.key.toLowerCase() === 'p') setSpeed(viewer.timeScale === 0 ? 1 : 0);
  });

  // Mouse wheel and keys all act on the canvas; keep scroll from moving the page behind it.
  stage.addEventListener('wheel', (e) => e.preventDefault(), { passive: false });

  // Start routing and hide the loader.
  router.start();
  setSegmented('data-cam', 'orbit');
  setSegmented('data-time', 'day');
  setSegmented('data-weather', 'clear');
  setSegmented('data-speed', 1);

  // Hide the loader, then play one orchestrated entrance: the camera settles, the HUD slides in.
  gsap.to(loader, {
    opacity: 0, duration: 0.7, ease: 'power2.inOut',
    onComplete: () => { loader.hidden = true; loader.style.display = 'none'; }
  });
  const rig = viewer.rig;
  rig.target.radius = 3200;
  rig.current.radius = 3200;
  gsap.to(rig.target, { radius: 1750, duration: 3.4, ease: 'power3.out' });
  gsap.from('.topbar', { y: -20, opacity: 0, duration: 0.7, ease: 'power3.out' });
  gsap.from('.hud', { x: -24, opacity: 0, duration: 0.9, delay: 0.25, ease: 'power3.out' });
  gsap.from('.legend, .fps', { opacity: 0, duration: 0.8, delay: 0.6 });
  gsap.from('.inspector', { x: 24, opacity: 0, duration: 0.9, delay: 0.35, ease: 'power3.out' });

  window.AEROVEX = { viewer, router }; // handy for debugging in the console
}

boot().catch((err) => {
  console.error('[AEROVEX] unexpected error', err);
  $('loaderStatus').textContent = `Unexpected error: ${err.message || err}`;
});
