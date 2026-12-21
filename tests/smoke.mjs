// Headless smoke test for AEROVEX. Loads the app, clicks through the controls and every route,
// and fails on any page error or unexpected console error (GLB 404 probes are expected).
//
// Setup (once):   npm i -D puppeteer-core
// Run:            npm start            (in one terminal)
//                 CHROME_PATH=/path/to/chrome node tests/smoke.mjs   (in another)
import puppeteer from 'puppeteer-core';

const BASE = process.env.BASE_URL || 'http://127.0.0.1:8080/index.html';
const CHROME = process.env.CHROME_PATH || '/usr/bin/google-chrome';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
});
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 900 });
const problems = [];
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
page.on('console', (m) => {
  if (m.type() === 'error' && !/Failed to load resource|404/.test(m.text())) problems.push(`console: ${m.text()}`);
});

const check = (cond, label) => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}`);
  if (!cond) problems.push(`check failed: ${label}`);
};

await page.goto(BASE, { waitUntil: 'load', timeout: 60000 });
await sleep(9000);
check(await page.evaluate(() => !!window.AEROVEX?.viewer?.ready), 'viewer initialised');
check(await page.evaluate(() => window.AEROVEX.viewer.sim.list().length > 0), 'aircraft present at 08:00');

for (const cam of ['tower', 'apron', 'orbit']) {
  await page.click(`[data-cam="${cam}"]`);
  await sleep(2200);
  check(await page.evaluate((c) => window.AEROVEX.viewer.rig.mode === c, cam), `camera mode ${cam}`);
}
for (const t of ['night', 'dusk', 'day']) {
  await page.click(`[data-time="${t}"]`);
  await sleep(2400);
  check(await page.evaluate((x) => window.AEROVEX.viewer.env.time === x, t), `time of day ${t}`);
}
for (const w of ['rain', 'fog', 'clear']) {
  await page.click(`[data-weather="${w}"]`);
  await sleep(2100);
  check(await page.evaluate((x) => window.AEROVEX.viewer.env.weather === x, w), `weather ${w}`);
}
await page.click('[data-speed="5"]');
check(await page.evaluate(() => window.AEROVEX.viewer.timeScale === 5), 'speed 5x');
await page.click('[data-speed="1"]');

for (const route of ['dashboard', 'flights', 'fleet', 'about', 'simulation']) {
  await page.click(`.nav [data-route="${route}"]`);
  await sleep(1100);
  check(await page.evaluate((r) => window.AEROVEX.router.current === r && !document.getElementById(`view-${r}`).hidden, route), `route ${route}`);
}

await page.click('.nav [data-route="fleet"]');
await sleep(900);
await page.click('[data-type="A320"]');
await sleep(1500);
check(await page.evaluate(() => window.AEROVEX.router.current === 'simulation' && window.AEROVEX.viewer.rig.mode === 'follow')
  || await page.evaluate(() => window.AEROVEX.router.current === 'fleet'), 'fleet card opens simulation or reports no aircraft');

await browser.close();
console.log(problems.length ? `\n${problems.length} problem(s):\n- ${problems.join('\n- ')}` : '\nAll checks passed.');
process.exitCode = problems.length ? 1 : 0;
