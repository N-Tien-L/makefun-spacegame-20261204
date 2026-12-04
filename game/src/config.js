// Kepler Drift — tuning constants and shared palette.

export const STEP = 1 / 60;
export const WORLD_RADIUS = 7200;

export const TIERS = [
  { id: 'inner', name: 'Inner Haven', r0: 0, r1: 2000, color: '#5fe8d2', mult: 1 },
  { id: 'amber', name: 'Amber Belt', r0: 2000, r1: 4300, color: '#f4b860', mult: 2 },
  { id: 'outer', name: 'Outer Abyss', r0: 4300, r1: WORLD_RADIUS, color: '#b394ff', mult: 3.4 },
];

export function tierAt(x, y) {
  const r = Math.hypot(x, y);
  return TIERS.find((t) => r < t.r1) ?? TIERS[2];
}

export const SHIP = {
  thrust: 150,          // u/s^2 main engine
  overdrive: 2.15,      // thrust multiplier on Shift
  retro: 120,           // retro-brake deceleration
  turnRate: 3.3,        // rad/s
  fuelMax: 100,
  hullMax: 100,
  burn: 3.0,            // fuel per second at full thrust
  overdriveBurn: 3.1,   // burn multiplier while overdriving
  retroBurn: 0.55,
};

export const SCAN = {
  radius: 1150,
  speed: 1250,
  cooldown: 2.4,
  surveyRange: 430,
  fuelCost: 0.6,
};

export const MISSION = {
  cycleSeconds: 5,
  cycleLimit: 150,
  dataGoal: 1500,
  strandSeconds: 18,
};

export const DOCK = { range: 260, maxSpeed: 90, refuel: 22, repair: 14 };

export const COLORS = {
  void: '#04061a',
  indigo: '#0b1030',
  amber: '#ffbe5c',
  amberSoft: 'rgba(255,190,92,0.55)',
  teal: '#53f2e0',
  tealSoft: 'rgba(83,242,224,0.5)',
  cyan: '#7ff6ff',
  violet: '#b394ff',
  danger: '#ff5d6c',
  ok: '#8dff9e',
  text: '#eef4ff',
  dim: '#93a3c4',
  glass: 'rgba(9,14,30,0.74)',
};

export const FONT = '"Bahnschrift", "DIN Alternate", "Segoe UI", "Helvetica Neue", Arial, sans-serif';
export const MONO = '"Cascadia Mono", "Consolas", "SF Mono", "Menlo", monospace';
