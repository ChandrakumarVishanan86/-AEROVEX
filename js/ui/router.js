// Hash router with GSAP page transitions. Routes match the nav links and data-view ids.

const gsap = window.gsap;

export const ROUTES = ['simulation', 'dashboard', 'flights', 'fleet', 'about'];

export class Router {
  /**
   * @param {{ onEnter?: (route: string) => void, onLeave?: (route: string) => void }} hooks
   */
  constructor(hooks = {}) {
    this.hooks = hooks;
    this.current = null;
    this.busy = false;
    this.pending = null;
    this.views = Object.fromEntries(
      ROUTES.map((r) => [r, document.getElementById(`view-${r}`)])
    );
    this.links = Array.from(document.querySelectorAll('[data-route]'));
    this.nav = document.querySelector('.nav');
    this.navToggle = document.getElementById('navToggle');

    window.addEventListener('hashchange', () => this.navigate(this.fromHash()));
    this.navToggle.addEventListener('click', () => this.toggleNav());
    this.nav.addEventListener('click', (e) => {
      if (e.target.closest('a')) this.toggleNav(false);
    });
  }

  fromHash() {
    const h = location.hash.replace('#', '');
    return ROUTES.includes(h) ? h : 'simulation';
  }

  toggleNav(force) {
    const open = force ?? !this.nav.classList.contains('is-open');
    this.nav.classList.toggle('is-open', open);
    this.navToggle.setAttribute('aria-expanded', String(open));
    this.navToggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  }

  start() {
    this.current = null;
    this.show(this.fromHash(), false);
  }

  navigate(route) {
    if (route === this.current) return;
    if (this.busy) {
      this.pending = route;
      return;
    }
    if (location.hash.replace('#', '') !== route) {
      history.replaceState(null, '', `#${route}`);
    }
    this.show(route, true);
  }

  show(route, animate) {
    const next = this.views[route];
    if (!next) return;
    const prevRoute = this.current;
    const prev = prevRoute ? this.views[prevRoute] : null;

    this.links.forEach((a) => {
      const active = a.dataset.route === route;
      a.classList.toggle('is-active', active);
      if (active) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    document.title = `AEROVEX · ${route.charAt(0).toUpperCase()}${route.slice(1)}`;

    const enter = () => {
      this.current = route;
      next.hidden = false;
      this.hooks.onEnter?.(route);
      if (!animate || !gsap) {
        gsap?.set(next, { clearProps: 'all' });
        this.busy = false;
        this.drainPending();
        return;
      }
      gsap.fromTo(next,
        { opacity: 0, y: 10 },
        { opacity: 1, y: 0, duration: 0.45, ease: 'power2.out', clearProps: 'transform',
          onComplete: () => { this.busy = false; this.drainPending(); } });
    };

    if (prev && animate && gsap) {
      this.busy = true;
      this.hooks.onLeave?.(prevRoute);
      gsap.to(prev, {
        opacity: 0, y: -8, duration: 0.2, ease: 'power1.in',
        onComplete: () => {
          prev.hidden = true;
          gsap.set(prev, { clearProps: 'all' });
          enter();
        }
      });
    } else {
      if (prev) {
        this.hooks.onLeave?.(prevRoute);
        prev.hidden = true;
      }
      // On first load (or a deep link such as #dashboard), hide every other view,
      // including the simulation view that is visible in the markup by default.
      for (const r of ROUTES) {
        if (r !== route) this.views[r].hidden = true;
      }
      enter();
    }
  }

  drainPending() {
    if (this.pending && this.pending !== this.current) {
      const r = this.pending;
      this.pending = null;
      this.navigate(r);
    }
  }
}
