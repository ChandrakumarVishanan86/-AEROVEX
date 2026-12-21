import { AIRLINES, FLEET_MIX, DESTINATIONS } from '../data/fleet.js';
import { LAYOUT } from '../world/layout.js';
import { mulberry32 } from '../util.js';

// Generates a deterministic 24-hour schedule of gate turnarounds.
// Each turnaround is one aircraft: an arrival, a gate stay, and a departure.
// Times are seconds since midnight in the simulated airport's local time.

const DAY = 86400;
const START_CLOCK = 8 * 3600;

/** Arrival times cluster in two banks, morning and evening, like a real hub. */
function sampleTime(rand) {
  const r = rand();
  if (r < 0.35) return 6.5 * 3600 + rand() * 3 * 3600;      // morning bank
  if (r < 0.7) return 16.5 * 3600 + rand() * 3.5 * 3600;     // evening bank
  return 9 * 3600 + rand() * 8 * 3600;                       // steady midday
}

function pickWeighted(rand, items) {
  const total = items.reduce((s, i) => s + i.weight, 0);
  let r = rand() * total;
  for (const it of items) {
    r -= it.weight;
    if (r <= 0) return it;
  }
  return items[items.length - 1];
}

const flightNo = (rand) => String(100 + Math.floor(rand() * 899));

/** Creates the turnaround list. Does not depend on the renderer, so it can be tested alone. */
export function generateSchedule(seed = 20261222, count = 84) {
  const rand = mulberry32(seed);
  const turnarounds = [];
  const gateBusy = LAYOUT.gates.map(() => []);   // per gate: [start, end] pairs

  const tries = count * 6;
  for (let attempt = 0; attempt < tries && turnarounds.length < count; attempt++) {
    const arr = sampleTime(rand);
    const dwell = 35 * 60 + rand() * 35 * 60;
    const dep = arr + dwell;
    if (dep > DAY - 600) continue;

    // Find a gate free for the whole stay, with a 10 minute buffer on either side.
    const gateOrder = LAYOUT.gates.map((_, i) => i).sort(() => rand() - 0.5);
    const gateIndex = gateOrder.find((gi) => gateBusy[gi].every(([s, e]) => dep + 600 < s || arr - 600 > e));
    if (gateIndex === undefined) continue;
    gateBusy[gateIndex].push([arr, dep]);

    const airline = AIRLINES[Math.floor(rand() * AIRLINES.length)];
    const type = pickWeighted(rand, FLEET_MIX).type;
    // Late arrivals are more common than early ones. Most flights are on time (<= 15 min).
    const arrDelay = rand() < 0.7 ? Math.floor(rand() * 12) : 16 + Math.floor(rand() * 30);
    const depDelay = rand() < 0.7 ? Math.floor(rand() * 12) : 16 + Math.floor(rand() * 30);
    const arrNo = `${airline.code} ${flightNo(rand)}`;
    const depNo = `${airline.code} ${flightNo(rand)}`;
    const origin = DESTINATIONS[Math.floor(rand() * DESTINATIONS.length)];
    const destination = DESTINATIONS[Math.floor(rand() * DESTINATIONS.length)];

    turnarounds.push({
      id: `TA-${String(turnarounds.length + 1).padStart(3, '0')}`,
      airline,
      type,
      gate: LAYOUT.gates[gateIndex],
      runwayArr: rand() < 0.5 ? 'A' : 'B',
      runwayDep: rand() < 0.5 ? 'A' : 'B',
      arr: { no: arrNo, time: arr, delay: arrDelay, from: origin },
      dep: { no: depNo, time: dep, delay: depDelay, to: destination },
      state: 'scheduled',      // scheduled → inbound → parked → outbound → departed
      aircraftId: null
    });
  }

  turnarounds.sort((a, b) => a.arr.time - b.arr.time);
  turnarounds.forEach((t, i) => { t.id = `TA-${String(i + 1).padStart(3, '0')}`; });
  return turnarounds;
}

/** A flat, sorted list of arrivals and departures for the schedule table and the chart. */
export function flattenFlights(turnarounds) {
  const rows = [];
  for (const t of turnarounds) {
    rows.push({ key: `${t.id}-A`, kind: 'arr', no: t.arr.no, airline: t.airline, type: t.type,
      route: `${t.arr.from} → AVX`, time: t.arr.time, delay: t.arr.delay, gate: t.gate.id, ta: t });
    rows.push({ key: `${t.id}-D`, kind: 'dep', no: t.dep.no, airline: t.airline, type: t.type,
      route: `AVX → ${t.dep.to}`, time: t.dep.time, delay: t.dep.delay, gate: t.gate.id, ta: t });
  }
  return rows.sort((a, b) => a.time - b.time);
}

export const SIM_START = START_CLOCK;
export const SIM_DAY = DAY;
