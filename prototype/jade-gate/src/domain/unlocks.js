import { ACTS } from "../content/campaign.js";
import { isStoryHero } from "../content/story-rivals.js";

/** Legacy completion, rescue and recruit records never change Story roles. */
export function campaignHeroUnlocked(_profile, heroId) {
  return isStoryHero(heroId);
}

export function campaignActUnlocked(profile, actId) {
  const previous = ACTS.find(act => act.next === actId);
  return !previous || profile.completedActs.includes(previous.id);
}
