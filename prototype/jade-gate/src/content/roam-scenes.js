/** Art and camera contract for each playable act.
 * The maze samples ground-only regions of the art. The authored plate still
 * scrolls as a whole in Quick Play, which has its own fixed route. */
export const ROAM_SCENES = {
  "jade-gate": {
    art: "bamboo-maze-natural", blocker: "bamboo-thicket-blocker",
    tileWidth: 2560, artHeight: 1720, topCrop: 260,
    mazeStyle: {
      groundCrop: [.363, .414, .197, .108], groundSize: [340, 112],
      floor: '#877255', tint: 'rgba(142, 122, 88, .4)',
      wall: '#25392a', edgeShadow: '#292717', edgeLight: '#948055',
      propScale: 1.63,
    },
  },
  "bamboo-crossing": {
    art: "bamboo-crossing-ground", blocker: "bamboo-thicket-blocker",
    blockerFilter: "brightness(.52) saturate(.65) hue-rotate(16deg)",
    tileWidth: 5120, artHeight: 2880, topCrop: 350,
    mazeStyle: {
      groundCrop: [.32, .314, .37, .174], groundSize: [430, 140],
      floor: '#536777', tint: 'rgba(92, 115, 130, .39)',
      wall: '#15251f', edgeShadow: '#122027', edgeLight: '#74939b',
      propScale: 1.68,
    },
  },
  "mount-canglan": {
    art: "canglan-terrace-ground", blocker: "granite-pine-blocker",
    tileWidth: 4096, artHeight: 2880, topCrop: 300,
    mazeStyle: {
      groundCrop: [.327, .225, .286, .414], groundSize: [398, 320],
      floor: '#84848a', tint: 'rgba(138, 143, 151, .23)',
      wall: '#3d3e38', edgeShadow: '#303637', edgeLight: '#a6a29a',
      propScale: 1.85,
    },
  },
  "meridian-citadel": {
    art: "meridian-citadel", blocker: "granite-pine-blocker",
    blockerFilter: "brightness(.78) saturate(.75)",
    tileWidth: 4096, artHeight: 2880, topCrop: 550,
    mazeStyle: {
      groundCrop: [.622, .463, .215, .333], groundSize: [400, 350],
      floor: '#ae9d8e', tint: 'rgba(183, 164, 143, .24)',
      wall: '#481e1a', edgeShadow: '#532a1e', edgeLight: '#b9925c',
      wallPanel: [.608, .143, .196, .139],
    },
  },
  // Act V placeholder plate: the citadel painting tinted toward a cold
  // otherworld dawn until the rift-street ground art lands (ASSET-REQUIREMENTS §10).
  "otherworld": {
    art: "meridian-citadel", blocker: "granite-pine-blocker",
    blockerFilter: "brightness(.6) saturate(.6) hue-rotate(-24deg)",
    tileWidth: 4096, artHeight: 2880, topCrop: 460,
  },
};
export const roamScene = actId => ROAM_SCENES[actId] || ROAM_SCENES["jade-gate"];
