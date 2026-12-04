// Ship modules: costs, effects, and installation at Port Halcyon (or via discoveries).

export const UPGRADES = [
  { id: 'ion', key: '1', name: 'Ion-Slip Thrusters', short: 'ION', cost: 300, effect: '−25% fuel burn', color: '#7ff6ff' },
  { id: 'lidar', key: '2', name: 'Deep-Range Lidar', short: 'LDR', cost: 260, effect: '+40% scan radius', color: '#53f2e0' },
  { id: 'scoop', key: '3', name: 'Solar Fuel Scoop', short: 'SCP', cost: 240, effect: 'Recharge near stars', color: '#ffbe5c' },
  { id: 'thermal', key: '4', name: 'Thermal Hull', short: 'THM', cost: 280, effect: '−65% hazard damage', color: '#ff8a5c' },
];

export function createLoadout() {
  return { ion: false, lidar: false, scoop: false, thermal: false };
}

export const fuelBurnMultiplier = (loadout) => (loadout.ion ? 0.75 : 1);
export const scanRadiusMultiplier = (loadout) => (loadout.lidar ? 1.4 : 1);
export const hazardMultiplier = (loadout) => (loadout.thermal ? 0.35 : 1);
export const scoopRate = (loadout) => (loadout.scoop ? 3.2 : 0);

/** Why an upgrade cannot be bought right now, or null if it can. */
export function purchaseBlocker(state, id) {
  const up = UPGRADES.find((u) => u.id === id);
  if (!up) return 'UNKNOWN MODULE';
  if (state.loadout[id]) return 'INSTALLED';
  if (!state.docked) return 'DOCK AT PORT HALCYON';
  if (state.credits < up.cost) return `NEED ${up.cost} CR`;
  return null;
}

export function buyUpgrade(state, id) {
  if (purchaseBlocker(state, id)) return false;
  const up = UPGRADES.find((u) => u.id === id);
  state.credits -= up.cost;
  state.loadout[id] = true;
  state.stats.upgrades += 1;
  return true;
}

export function installUpgrade(state, id) {
  if (state.loadout[id]) return false;
  state.loadout[id] = true;
  state.stats.upgrades += 1;
  return true;
}

export function upgradeName(id) {
  return UPGRADES.find((u) => u.id === id)?.name ?? id;
}
