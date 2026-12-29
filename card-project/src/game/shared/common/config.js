// Central tuning & copy configuration — future natural-language tweaks can mostly edit here.
export const GAME_BRAND = {
  name: '砸砸看',
  landingPath: 'pages/index/index',
  tagline: '点一根柱子，看这栋小屋怎么塌',
}

export const CARD_CONFIG = {
  maxHits: 3,
  camera: { position: [10.5, 9.2, 12.5], target: [0, 2.55, 0], halfHeightMin: 4.4, halfWidthMin: 4.7 },
  colors: {
    sky: 0xf6f0de,
    ground: 0xe4dcc4,
    accent: 0xffbe2e,
    mint: 0x148c7b,
    brick: 0xe86a33,
  },
}

// Original 8 campaign sites in canonical order (same as physics.js campaign array).
export const CAMPAIGN_SITES = [0, 1, 5, 2, 6, 7, 8, 9]

export const SOUND_IDS = ['swing', 'hit', 'break', 'crash', 'finish', 'strain']
