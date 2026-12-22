/**
 * Pure read-only catalog model for Issue #171:
 * "Follower catalog stays readable as catalog only, with no invented duel HP."
 *
 * Lists living followers strictly as catalog identities (name, title, weapon,
 * style, role, plain note) without inventing per-follower duel HP or adding
 * any Assist / tag-in control (#74 remains proposal-only).
 */
import { heroById } from "../content/heroes.js";

function toCatalogEntry(heroId, role, note) {
  const hero = heroById(heroId);
  if (!hero) return null;
  return {
    id: hero.id,
    name: hero.name,
    cn: hero.cn || "",
    title: hero.title,
    weapon: hero.weapon,
    style: hero.style,
    role,
    note,
  };
}

/**
 * Build the plain-language, catalog-only follower summary for the current session.
 * Never mutates session/profile state, never invents follower duel HP, never unlocks acts.
 */
export function followerCatalogModel(session) {
  const g = session?.g || null;
  const profile = session?.profile || {};
  const inRun = !!g && session?.mode !== "menu";

  // 1. Active party run (Quick Play / Wander) with living followers on the pass.
  if (inRun && Array.isArray(g.party?.followers) && g.party.followers.length > 0) {
    const lead = toCatalogEntry(g.party.lead || g.p?.id, "lead", "Fights duels one-on-one.");
    const followers = [...new Set(g.party.followers)]
      .filter((id) => id !== lead?.id)
      .map((id) => toCatalogEntry(id, "follower", "Catalog only · no duel HP"))
      .filter(Boolean);
    if (followers.length > 0) {
      return {
        scope: "active-party",
        lead,
        followers,
        summary: "Catalog only: followers walk the pass with your lead and carry no separate duel HP.",
      };
    }
  }

  // 2. Menu with a remembered Quick Play party from the previous visit.
  if (!inRun && Array.isArray(profile.lastQuickParty?.followers) && profile.lastQuickParty.followers.length > 0) {
    const lead = toCatalogEntry(profile.lastQuickParty.lead, "lead", "Fights duels one-on-one.");
    const followers = [...new Set(profile.lastQuickParty.followers)]
      .filter((id) => id !== lead?.id)
      .map((id) => toCatalogEntry(id, "follower", "Catalog only · no duel HP"))
      .filter(Boolean);
    if (followers.length > 0) {
      return {
        scope: "saved-party",
        lead,
        followers,
        summary: "Catalog only: remembered Quick Play companions carry no separate duel HP.",
      };
    }
  }

  // 3. Campaign solo run (or fresh menu): list earned/recruited catalog companions honestly.
  const lead = inRun && g.p?.id
    ? toCatalogEntry(g.p.id, "lead", "Fights duels one-on-one.")
    : null;
  const companionIds = [
    ...new Set([...(profile.earnedHeroes || []), ...(profile.recruits || [])]),
  ].filter((id) => id !== lead?.id);
  const followers = companionIds
    .map((id) => toCatalogEntry(id, "roster", "Catalog companion · no duel HP"))
    .filter(Boolean);

  return {
    scope: "campaign-solo",
    lead,
    followers,
    summary: followers.length
      ? "Campaign journeys fight solo; listed companions are catalog entries only and carry no separate duel HP."
      : "No followers travel with you in Campaign. Followers stay catalog-only and carry no separate duel HP.",
  };
}
