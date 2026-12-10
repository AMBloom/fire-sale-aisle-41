/**
 * Curated 48-color master palette for Fire Sale: Aisle 41.
 * Cool muted concrete & warehouse racking ensure warm flames,
 * stray cats, HUD indicators, and Brandon's v1.1 ramp pop cleanly.
 */
export const PALETTE = {
  // Outlines & Deep Darks (3)
  outline: '#1A1C2C',
  voidBlack: '#0D0E17',
  deepNavy: '#262B44',

  // Cool Concrete Floors (5)
  concreteHighlight: '#A5ABB5',
  concreteBase: '#8E949E',
  concreteMid: '#787E88',
  concreteShadow: '#5E646E',
  concreteCrease: '#484E58',

  // Warehouse Racking & Steel (4)
  rackHighlight: '#566885',
  rackBase: '#3E4E68',
  rackShadow: '#2A364B',
  rackDeep: '#1E2738',

  // Warm Flames & Embers (5)
  flameCore: '#FFF3B0',
  flameGold: '#FFD166',
  flameOrange: '#FF8C24',
  flameRedOrange: '#FF5A1F',
  flameCrimson: '#D93814',

  // Retro HUD, CRT Greens & Ambers (6)
  crtBrightGreen: '#A7F070',
  crtGreen: '#38B764',
  crtTeal: '#257179',
  crtMint: '#72DCBB',
  amberGold: '#FFB703',
  amberDeep: '#FB8500',

  // Hazard, Signage & UI Neutrals (4)
  paperWhite: '#F4F4F4',
  steelLight: '#C0CBDC',
  steelMid: '#8B9BB4',
  hazardRed: '#D62828',

  // Brandon v1.1 — Skin Tone (3)
  brandonSkinHighlight: '#D89C6A',
  brandonSkinBase: '#B57445',
  brandonSkinShadow: '#7E4728',

  // Brandon v1.1 — Hair & Stubble (3)
  brandonHairHighlight: '#3B3538',
  brandonHairBase: '#221E22',
  brandonHairShadow: '#121014',

  // Brandon v1.1 — Cream Striped Henley (4)
  brandonHenleyHighlight: '#EAE4D7',
  brandonHenleyBase: '#CFC7B8',
  brandonHenleyShadow: '#9A9284',
  brandonHenleyTrim: '#2A2D34',

  // Brandon v1.1 — Relaxed Joggers (3)
  brandonJoggersHighlight: '#9B9189',
  brandonJoggersBase: '#7A7068',
  brandonJoggersShadow: '#524A44',

  // Brandon v1.1 — Mismatched Sneakers Left & Right (6)
  brandonSneakerLeftHighlight: '#FF6B6B',
  brandonSneakerLeftBase: '#E63946',
  brandonSneakerLeftShadow: '#9E1F2A',
  brandonSneakerRightHighlight: '#72EFDD',
  brandonSneakerRightBase: '#00BBF9',
  brandonSneakerRightShadow: '#0077B6',

  // Cardboard & Stray Cat Accents (2)
  cardboardWarm: '#F4A261',
  gingerCat: '#E76F51',
} as const;

export type PaletteKey = keyof typeof PALETTE;
export type PaletteHex = (typeof PALETTE)[PaletteKey];

export const BRANDON_RAMP = {
  skin: {
    highlight: PALETTE.brandonSkinHighlight,
    base: PALETTE.brandonSkinBase,
    shadow: PALETTE.brandonSkinShadow,
  },
  hair: {
    highlight: PALETTE.brandonHairHighlight,
    base: PALETTE.brandonHairBase,
    shadow: PALETTE.brandonHairShadow,
  },
  henley: {
    highlight: PALETTE.brandonHenleyHighlight,
    base: PALETTE.brandonHenleyBase,
    shadow: PALETTE.brandonHenleyShadow,
    trim: PALETTE.brandonHenleyTrim,
  },
  joggers: {
    highlight: PALETTE.brandonJoggersHighlight,
    base: PALETTE.brandonJoggersBase,
    shadow: PALETTE.brandonJoggersShadow,
  },
  sneakerLeft: {
    highlight: PALETTE.brandonSneakerLeftHighlight,
    base: PALETTE.brandonSneakerLeftBase,
    shadow: PALETTE.brandonSneakerLeftShadow,
  },
  sneakerRight: {
    highlight: PALETTE.brandonSneakerRightHighlight,
    base: PALETTE.brandonSneakerRightBase,
    shadow: PALETTE.brandonSneakerRightShadow,
  },
} as const;

export interface PaletteSwatch {
  readonly name: string;
  readonly hex: PaletteHex;
}

export const MASTER_SWATCHES: readonly PaletteSwatch[] = (
  Object.entries(PALETTE) as Array<[PaletteKey, PaletteHex]>
).map(([name, hex]) => ({ name, hex }));

/** Convert a `#RRGGBB` palette hex string into a numeric 0xRRGGBB color. */
export function toColorNumber(hex: string): number {
  return Number.parseInt(hex.slice(1), 16);
}
