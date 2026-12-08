import { VESSELS, nodeById } from "../content/meridians.js";
import {
  weaponById,
  canHeroEquipWeapon,
  clampWeaponTemper,
  effectiveWeaponStats,
} from "../content/weapons.js";
export function meridianState(profile, id) {
  const node = nodeById(id);
  if (!node) throw new Error(`Unknown acupoint: ${id}`);
  const struck = profile.meridian.includes(id);
  const ready = node.requires.every((need) => profile.meridian.includes(need));
  return {
    node,
    struck,
    ready,
    locked: !struck && !ready,
    cost: node.cost,
    affordable: profile.wallet >= node.cost,
  };
}
export function strikeNode(profile, id) {
  const state = meridianState(profile, id);
  if (state.struck || state.locked || profile.wallet < state.cost) return false;
  profile.wallet -= state.cost;
  profile.meridian.push(id);
  return true;
}
export function hasPerk(profile, perk) {
  return profile.meridian.some((id) => nodeById(id)?.perk === perk);
}
export function applyCultivation(player, profile) {
  for (const id of profile.meridian) {
    const node = nodeById(id);
    if (!node?.vessel || node.vessel === "cross") continue;
    const vessel = VESSELS.find((item) => item.id === node.vessel);
    if (vessel.stat === "maxHp") {
      player.maxHp += vessel.amount;
      player.hp = player.maxHp;
    }
    if (vessel.stat === "flow")
      player.flow = Math.min(100, player.flow + vessel.amount);
    if (vessel.stat === "power") player.power += vessel.amount;
  }
  if (hasPerk(profile, "dantian")) player.cost = Math.max(20, player.cost - 5);
  if (hasPerk(profile, "dragons-cavity")) player.teaPots = 2;
}

/** Return `{ weapon, temper }` currently equipped by `heroId` in `profile`, else null. */
export function equippedWeaponFor(profile, heroId) {
  const id = profile?.equippedWeapons?.[heroId];
  if (!id || !profile?.weapons?.includes(id) || !canHeroEquipWeapon(heroId, id)) return null;
  const weapon = weaponById(id);
  if (!weapon) return null;
  return { weapon, temper: clampWeaponTemper(profile.weaponTemper?.[id] || 0) };
}

/** Swap a live Campaign player's weapon stats cleanly without double-stacking. */
export function swapPlayerWeapon(player, weaponId, temper = 0) {
  const prev = player.weaponAppliedStats || { power: 0, maxHp: 0, flowBonus: 0, costDelta: 0 };
  const next = weaponId ? effectiveWeaponStats(weaponId, temper) : { power: 0, maxHp: 0, flowBonus: 0, costDelta: 0 };
  const dPower = next.power - (prev.power || 0);
  const dHp = next.maxHp - (prev.maxHp || 0);
  const dFlow = next.flowBonus - (prev.flowBonus || 0);
  const dCost = next.costDelta - (prev.costDelta || 0);
  player.power = Number(Math.max(0.1, (player.power || 1) + dPower).toFixed(4));
  player.maxHp = Math.max(1, (player.maxHp || 1) + dHp);
  player.hp = Math.max(1, Math.min(player.maxHp, (player.hp || 1) + Math.max(0, dHp)));
  player.flowBonus = Math.max(0, (player.flowBonus || 0) + dFlow);
  player.cost = Math.max(20, (player.cost || 40) + dCost);
  player.equippedWeaponId = weaponId || null;
  player.equippedWeaponTemper = weaponId ? clampWeaponTemper(temper) : 0;
  player.weaponAppliedStats = next;
  return next;
}

/** Apply the hero's equipped Campaign weapon (Campaign only; Quick Play stays normalized). */
export function applyEquippedWeapon(player, profile) {
  const eq = equippedWeaponFor(profile, player?.id);
  if (!eq) {
    return swapPlayerWeapon(player, null, 0);
  }
  return swapPlayerWeapon(player, eq.weapon.id, eq.temper);
}
export function awardResult(profile, run, won, act) {
  if (won && profile.completedRuns.includes(run.runId)) return false;
  if (won) {
    profile.completedRuns.push(run.runId);
    profile.completedRuns = profile.completedRuns.slice(-100);
  }
  const record = (profile.records[run.p.id] ||= { best: 0, wins: 0 });
  record.best = Math.max(record.best, run.score);
  if (won) record.wins++;
  if (won && run.runMode === "campaign") {
    profile.wallet += Math.max(0, Math.floor(run.score));
    if (!profile.completedActs.includes(act.id))
      profile.completedActs.push(act.id);
    for (const id of act.unlocks)
      if (!profile.unlockedHeroes.includes(id)) profile.unlockedHeroes.push(id);
  }
  return true;
}
