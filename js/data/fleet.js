// Aircraft type specifications used by both the procedural models and the dashboard.
// Dimensions are rounded, typical values in metres unless noted. Airlines are fictional.

export const AIRCRAFT_TYPES = {
  A320: {
    code: 'A320', name: 'Airbus A320-200', category: 'Narrow-body',
    length: 37.6, radius: 1.95, span: 35.8, rootChord: 6.6, tipChord: 1.6, sweep: 4.8,
    finHeight: 8.6, wingY: -1.2, engines: { count: 2, diameter: 1.75, span: 5.6, z: 1.5 },
    seats: 180, cruiseKts: 447, rangeKm: 6100, mtowT: 78
  },
  B738: {
    code: 'B738', name: 'Boeing 737-800', category: 'Narrow-body',
    length: 39.5, radius: 1.9, span: 35.8, rootChord: 6.8, tipChord: 1.5, sweep: 5.2,
    finHeight: 8.9, wingY: -1.25, engines: { count: 2, diameter: 1.6, span: 5.8, z: 1.2 },
    seats: 189, cruiseKts: 453, rangeKm: 5400, mtowT: 79
  },
  B789: {
    code: 'B789', name: 'Boeing 787-9', category: 'Wide-body',
    length: 62.8, radius: 2.95, span: 60.1, rootChord: 9.2, tipChord: 1.9, sweep: 9.5,
    finHeight: 12.4, wingY: -1.9, engines: { count: 2, diameter: 3.0, span: 11.2, z: 2.8 },
    seats: 290, cruiseKts: 490, rangeKm: 14000, mtowT: 254
  },
  A388: {
    code: 'A388', name: 'Airbus A380-800', category: 'Super wide-body',
    length: 72.7, radius: 3.6, span: 79.8, rootChord: 13, tipChord: 2.2, sweep: 12,
    finHeight: 13.2, wingY: -2.4, engines: { count: 4, diameter: 2.9, span: 13.0, z: 3.5 },
    seats: 525, cruiseKts: 490, rangeKm: 15200, mtowT: 575
  },
  C208: {
    code: 'C208', name: 'Regional turboprop', category: 'Commuter',
    length: 11.5, radius: 0.95, span: 15.9, rootChord: 1.9, tipChord: 1.1, sweep: 0.6,
    finHeight: 3.2, wingY: -0.5, engines: { count: 1, diameter: 0.9, span: 0, z: 2.5 },
    seats: 9, cruiseKts: 180, rangeKm: 1900, mtowT: 4
  }
};

export const AIRLINES = [
  { code: 'MR', name: 'Meridian Air', color: 0x2f7fd1, accent: 0xffffff },
  { code: 'HA', name: 'Halcyon Airways', color: 0xe0573a, accent: 0xffffff },
  { code: 'NW', name: 'Northwind Air', color: 0x2fa873, accent: 0xffffff },
  { code: 'SL', name: 'Solace Airlines', color: 0x8d62c9, accent: 0xffffff },
  { code: 'CC', name: 'Corvid Cargo', color: 0xd29c2e, accent: 0x222831 }
];

// Weighted fleet mix for generated schedules.
export const FLEET_MIX = [
  { type: 'A320', weight: 4 },
  { type: 'B738', weight: 4 },
  { type: 'B789', weight: 2 },
  { type: 'A388', weight: 1 },
  { type: 'C208', weight: 1 }
];

export const DESTINATIONS = [
  'London LHR', 'Paris CDG', 'Dubai DXB', 'Singapore SIN', 'Frankfurt FRA',
  'New York JFK', 'Tokyo NRT', 'Sydney SYD', 'Istanbul IST', 'Doha DOH',
  'Amsterdam AMS', 'Madrid MAD', 'Toronto YYZ', 'Seoul ICN', 'Rome FCO'
];

export const WEATHER_PRESETS = {
  clear: { label: 'Clear', temp: 21, wind: 9, windDir: 'NW', visibility: '10 km+', ceiling: 'Unlimited', pressure: 1016, humidity: 48 },
  rain:  { label: 'Rain', temp: 15, wind: 18, windDir: 'SW', visibility: '4 km', ceiling: '900 m', pressure: 1004, humidity: 92 },
  fog:   { label: 'Fog', temp: 12, wind: 3, windDir: 'calm', visibility: '350 m', ceiling: '120 m', pressure: 1012, humidity: 98 }
};

export const AIRPORT_NAME = 'AEROVEX International';
export const AIRPORT_CODE = 'AVX';
