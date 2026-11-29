/** Portrait descriptor: { src, fit, position, isekaiSprite }. Key-art crops belong to the
 * selection portrait; transparent duel bodies never inherit those offsets.
 * Every hero (all 36) displays their 17–18 isekai anime redesign art. */
export function characterArt(hero, surface = "selection") {
  const isekaiSprite = hero?.isekaiArt || `assets/isekai/${hero?.id}.jpg`;
  if (surface === "duel" && hero.cinematicArt)
    return { src: hero.cinematicArt, fit: "contain", position: "50% 50%", isekaiSprite };
  if (hero.hidden && hero.keyArt) {
    return {
      src: hero.keyArt,
      fit: "cover",
      position: hero.keyArtFocus || hero.artFocus || (surface === "duel" ? "50% 8%" : "50% 10%"),
      isekaiSprite,
    };
  }
  if (hero.isekaiArt) {
    return {
      src: hero.isekaiArt,
      fit: "cover",
      position: hero.artFocus || (surface === "duel" ? "50% 8%" : "50% 10%"),
      isekaiSprite,
    };
  }
  return {
    src: hero.keyArt || `assets/${hero.id}.png`,
    fit: "cover",
    position: hero.keyArtFocus || hero.artFocus || (surface === "duel" ? "50% 0%" : "50% 18%"),
    isekaiSprite,
  };
}
