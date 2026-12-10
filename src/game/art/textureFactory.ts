import type Phaser from 'phaser';
import { BRANDON_RAMP, MASTER_SWATCHES, PALETTE } from './palette.ts';
import { GREYBOX_TEXTURES } from '../world/types.ts';

export const BOOT_TEXTURES = {
  floorTile: 'boot-floor-tile',
  panelFrame: 'boot-panel-frame',
  flameEmblem: 'boot-flame-emblem',
  paletteStrip: 'boot-palette-strip',
  brandonSwatchCard: 'boot-brandon-swatch-card',
} as const;

function createPixelCanvas(
  scene: Phaser.Scene,
  key: string,
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
): void {
  if (scene.textures.exists(key)) {
    return;
  }
  const canvasTexture = scene.textures.createCanvas(key, width, height);
  if (!canvasTexture) {
    return;
  }
  const ctx = canvasTexture.getContext();
  ctx.imageSmoothingEnabled = false;
  draw(ctx);
  canvasTexture.refresh();
}

/** Generate crisp pixel-art boot textures directly from the master palette. */
export function generateBootTextures(scene: Phaser.Scene): void {
  // 32x32 cool warehouse concrete floor tile with expansion seam & subtle aggregate.
  createPixelCanvas(scene, BOOT_TEXTURES.floorTile, 32, 32, (ctx) => {
    ctx.fillStyle = PALETTE.rackDeep;
    ctx.fillRect(0, 0, 32, 32);

    ctx.fillStyle = PALETTE.rackShadow;
    ctx.fillRect(1, 1, 30, 30);

    // Subtle concrete-muted corner rivets and tile bevels.
    ctx.fillStyle = PALETTE.rackBase;
    ctx.fillRect(1, 1, 30, 1);
    ctx.fillRect(1, 1, 1, 30);

    ctx.fillStyle = PALETTE.concreteShadow;
    ctx.fillRect(4, 4, 1, 1);
    ctx.fillRect(27, 4, 1, 1);
    ctx.fillRect(4, 27, 1, 1);
    ctx.fillRect(27, 27, 1, 1);
  });

  // 760x400 crisp double-bordered warehouse CRT/retro frame.
  createPixelCanvas(scene, BOOT_TEXTURES.panelFrame, 760, 400, (ctx) => {
    ctx.fillStyle = PALETTE.outline;
    ctx.fillRect(0, 0, 760, 400);

    ctx.fillStyle = PALETTE.rackBase;
    ctx.fillRect(2, 2, 756, 396);

    ctx.fillStyle = PALETTE.outline;
    ctx.fillRect(6, 6, 748, 388);

    ctx.fillStyle = PALETTE.rackDeep;
    ctx.fillRect(8, 8, 744, 384);

    // Top hazard/CRT header accent bar.
    ctx.fillStyle = PALETTE.rackShadow;
    ctx.fillRect(8, 8, 744, 48);
    ctx.fillStyle = PALETTE.amberGold;
    ctx.fillRect(8, 54, 744, 2);

    // Corner screws.
    ctx.fillStyle = PALETTE.concreteBase;
    ctx.fillRect(14, 14, 4, 4);
    ctx.fillRect(742, 14, 4, 4);
    ctx.fillRect(14, 382, 4, 4);
    ctx.fillRect(742, 382, 4, 4);
  });

  // 16x16 pixel flame emblem.
  createPixelCanvas(scene, BOOT_TEXTURES.flameEmblem, 16, 16, (ctx) => {
    const px = (x: number, y: number, w: number, h: number, color: string): void => {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, w, h);
    };

    px(6, 1, 3, 2, PALETTE.outline);
    px(4, 3, 8, 3, PALETTE.outline);
    px(3, 6, 10, 6, PALETTE.outline);
    px(4, 12, 8, 3, PALETTE.outline);

    px(7, 2, 2, 2, PALETTE.flameGold);
    px(5, 4, 6, 3, PALETTE.flameOrange);
    px(4, 7, 8, 5, PALETTE.flameRedOrange);
    px(5, 12, 6, 2, PALETTE.flameRedOrange);

    px(6, 7, 4, 5, PALETTE.flameOrange);
    px(7, 9, 2, 4, PALETTE.flameGold);
    px(7, 11, 2, 2, PALETTE.flameCore);
  });

  // 48-color master palette strip: 48 swatches x 12x16 px = 576x16.
  const swatchW = 12;
  const swatchH = 16;
  createPixelCanvas(scene, BOOT_TEXTURES.paletteStrip, MASTER_SWATCHES.length * swatchW, swatchH, (ctx) => {
    ctx.fillStyle = PALETTE.outline;
    ctx.fillRect(0, 0, MASTER_SWATCHES.length * swatchW, swatchH);
    MASTER_SWATCHES.forEach((swatch, index) => {
      ctx.fillStyle = swatch.hex;
      ctx.fillRect(index * swatchW + 1, 1, swatchW - 2, swatchH - 2);
    });
  });

  // Brandon v1.1 calibrated swatch strip (16x16 blocks with 1px dark outline).
  const brandonColors = [
    BRANDON_RAMP.skin.highlight,
    BRANDON_RAMP.skin.base,
    BRANDON_RAMP.skin.shadow,
    BRANDON_RAMP.hair.highlight,
    BRANDON_RAMP.hair.base,
    BRANDON_RAMP.hair.shadow,
    BRANDON_RAMP.henley.highlight,
    BRANDON_RAMP.henley.base,
    BRANDON_RAMP.henley.shadow,
    BRANDON_RAMP.henley.trim,
    BRANDON_RAMP.joggers.highlight,
    BRANDON_RAMP.joggers.base,
    BRANDON_RAMP.joggers.shadow,
    BRANDON_RAMP.sneakerLeft.highlight,
    BRANDON_RAMP.sneakerLeft.base,
    BRANDON_RAMP.sneakerLeft.shadow,
    BRANDON_RAMP.sneakerRight.highlight,
    BRANDON_RAMP.sneakerRight.base,
    BRANDON_RAMP.sneakerRight.shadow,
  ];
  const block = 16;
  createPixelCanvas(scene, BOOT_TEXTURES.brandonSwatchCard, brandonColors.length * block, block, (ctx) => {
    ctx.fillStyle = PALETTE.outline;
    ctx.fillRect(0, 0, brandonColors.length * block, block);
    brandonColors.forEach((hex, index) => {
      ctx.fillStyle = hex;
      ctx.fillRect(index * block + 1, 1, block - 2, block - 2);
    });
  });

  generateWarehouseTextures(scene);
}

/** Generate crisp Sprint 1 greybox warehouse, track, fire, cake, and Brandon/cart textures. */
export function generateWarehouseTextures(scene: Phaser.Scene): void {
  // 32x32 cool concrete warehouse floor tile.
  createPixelCanvas(scene, GREYBOX_TEXTURES.floor, 32, 32, (ctx) => {
    ctx.fillStyle = PALETTE.concreteMid;
    ctx.fillRect(0, 0, 32, 32);

    ctx.fillStyle = PALETTE.concreteBase;
    ctx.fillRect(1, 1, 30, 30);

    // Subtle expansion seams & aggregate flecks.
    ctx.fillStyle = PALETTE.concreteHighlight;
    ctx.fillRect(1, 1, 30, 1);
    ctx.fillRect(1, 1, 1, 30);

    ctx.fillStyle = PALETTE.concreteShadow;
    ctx.fillRect(6, 8, 2, 1);
    ctx.fillRect(22, 14, 1, 2);
    ctx.fillRect(12, 25, 2, 1);
  });

  // 32x32 3/4 top-down steel racking shelf with cardboard pallet tops.
  createPixelCanvas(scene, GREYBOX_TEXTURES.shelf, 32, 32, (ctx) => {
    ctx.fillStyle = PALETTE.outline;
    ctx.fillRect(0, 0, 32, 32);

    // Top rack deck.
    ctx.fillStyle = PALETTE.rackBase;
    ctx.fillRect(1, 1, 30, 20);
    ctx.fillStyle = PALETTE.rackHighlight;
    ctx.fillRect(1, 1, 30, 2);

    // Bulk cardboard pallets sitting on rack.
    ctx.fillStyle = PALETTE.cardboardWarm;
    ctx.fillRect(4, 4, 10, 12);
    ctx.fillRect(18, 5, 10, 11);
    ctx.fillStyle = PALETTE.amberDeep;
    ctx.fillRect(4, 14, 10, 2);
    ctx.fillRect(18, 14, 10, 2);

    // Front 3/4 vertical rack facade & steel uprights.
    ctx.fillStyle = PALETTE.rackShadow;
    ctx.fillRect(1, 21, 30, 10);
    ctx.fillStyle = PALETTE.rackDeep;
    ctx.fillRect(2, 24, 28, 6);

    // Corner steel uprights + hazard beam.
    ctx.fillStyle = PALETTE.amberGold;
    ctx.fillRect(1, 20, 30, 2);
    ctx.fillStyle = PALETTE.steelMid;
    ctx.fillRect(1, 1, 2, 30);
    ctx.fillRect(29, 1, 2, 30);
  });

  // 32x32 perimeter warehouse concrete & steel structural wall.
  createPixelCanvas(scene, GREYBOX_TEXTURES.wall, 32, 32, (ctx) => {
    ctx.fillStyle = PALETTE.outline;
    ctx.fillRect(0, 0, 32, 32);

    ctx.fillStyle = PALETTE.deepNavy;
    ctx.fillRect(1, 1, 30, 30);

    ctx.fillStyle = PALETTE.rackDeep;
    ctx.fillRect(2, 2, 28, 18);
    ctx.fillStyle = PALETTE.rackShadow;
    ctx.fillRect(2, 20, 28, 10);

    // Hazard stripe along bottom trim.
    ctx.fillStyle = PALETTE.amberGold;
    ctx.fillRect(2, 27, 6, 3);
    ctx.fillRect(14, 27, 6, 3);
    ctx.fillRect(26, 27, 4, 3);
  });

  // 32x32 birthday clearing tile (bright warm party-zone concrete border).
  createPixelCanvas(scene, GREYBOX_TEXTURES.clearing, 32, 32, (ctx) => {
    ctx.fillStyle = PALETTE.crtTeal;
    ctx.fillRect(0, 0, 32, 32);
    ctx.fillStyle = PALETTE.concreteHighlight;
    ctx.fillRect(1, 1, 30, 30);
    ctx.fillStyle = PALETTE.crtMint;
    ctx.fillRect(2, 2, 4, 2);
    ctx.fillRect(26, 2, 4, 2);
    ctx.fillRect(2, 28, 4, 2);
    ctx.fillRect(26, 28, 4, 2);
  });

  // 32x32 Birthday Cake placeholder marker with glowing candle.
  createPixelCanvas(scene, GREYBOX_TEXTURES.cake, 32, 32, (ctx) => {
    const px = (x: number, y: number, w: number, h: number, color: string): void => {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, w, h);
    };

    // Soft plate shadow & pedestal.
    px(4, 24, 24, 5, PALETTE.outline);
    px(5, 25, 22, 3, PALETTE.steelLight);

    // Cake lower tier.
    px(6, 15, 20, 10, PALETTE.outline);
    px(7, 16, 18, 8, PALETTE.brandonHenleyHighlight);
    px(7, 20, 18, 4, PALETTE.cardboardWarm);

    // Cake top tier + frosting drips.
    px(9, 9, 14, 7, PALETTE.outline);
    px(10, 10, 12, 5, PALETTE.paperWhite);
    px(10, 13, 3, 3, PALETTE.brandonSneakerRightHighlight);
    px(15, 13, 3, 2, PALETTE.brandonSneakerLeftHighlight);
    px(19, 13, 3, 3, PALETTE.amberGold);

    // Candle & lit birthday flame.
    px(14, 5, 4, 5, PALETTE.outline);
    px(15, 6, 2, 4, PALETTE.crtMint);
    px(15, 2, 2, 3, PALETTE.flameGold);
    px(15, 1, 2, 1, PALETTE.flameCore);
  });

  // 4x4 pure white wheel-groove stamp (tinted dynamically by TrackCanvas).
  createPixelCanvas(scene, GREYBOX_TEXTURES.trackWheel, 4, 4, (ctx) => {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 1, 4, 2);
  });

  // 6x6 pure white stray-cat paw stamp (tinted dynamically by TrackCanvas).
  createPixelCanvas(scene, GREYBOX_TEXTURES.trackPaw, 6, 6, (ctx) => {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(2, 3, 2, 2);
    ctx.fillRect(1, 1, 1, 1);
    ctx.fillRect(3, 0, 1, 1);
    ctx.fillRect(4, 1, 1, 1);
  });

  // 32x32 smoldering embers telegraph tile (white-tinted or warm amber pixel specks).
  createPixelCanvas(scene, GREYBOX_TEXTURES.fireSmolder, 32, 32, (ctx) => {
    const px = (x: number, y: number, w: number, h: number, color: string): void => {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, w, h);
    };

    px(4, 22, 6, 4, PALETTE.flameCrimson);
    px(18, 20, 8, 5, PALETTE.flameCrimson);
    px(10, 12, 7, 4, PALETTE.flameRedOrange);

    px(5, 21, 4, 3, PALETTE.flameOrange);
    px(20, 19, 4, 3, PALETTE.flameOrange);
    px(12, 11, 3, 3, PALETTE.flameGold);
    px(8, 7, 2, 2, PALETTE.flameGold);
    px(23, 9, 2, 2, PALETTE.flameCore);
  });

  // 32x32 active lethal flame tile (crisp multi-tone pixel fire).
  createPixelCanvas(scene, GREYBOX_TEXTURES.fireFlame, 32, 32, (ctx) => {
    const px = (x: number, y: number, w: number, h: number, color: string): void => {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, w, h);
    };

    // Dark outline silhouette.
    px(5, 10, 22, 18, PALETTE.outline);
    px(8, 5, 16, 7, PALETTE.outline);
    px(13, 2, 6, 4, PALETTE.outline);

    // Outer crimson/red-orange flames.
    px(6, 12, 20, 15, PALETTE.flameCrimson);
    px(9, 7, 14, 8, PALETTE.flameRedOrange);
    px(14, 3, 4, 5, PALETTE.flameRedOrange);

    // Mid orange body.
    px(8, 14, 16, 12, PALETTE.flameOrange);
    px(11, 10, 10, 6, PALETTE.flameOrange);

    // Bright gold & white-hot core.
    px(11, 16, 10, 9, PALETTE.flameGold);
    px(13, 19, 6, 5, PALETTE.flameCore);
  });

  // 32x48 Brandon greybox sprite faithful to v1.1 color ramp & mismatched sneakers.
  createPixelCanvas(scene, GREYBOX_TEXTURES.brandon, 32, 48, (ctx) => {
    const px = (x: number, y: number, w: number, h: number, color: string): void => {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, w, h);
    };

    // Ground shadow.
    px(8, 44, 16, 3, PALETTE.outline);

    // Curly fade hair & head outline.
    px(9, 3, 14, 14, PALETTE.outline);
    px(10, 4, 12, 5, BRANDON_RAMP.hair.base);
    px(11, 4, 10, 2, BRANDON_RAMP.hair.highlight);
    // Warm golden-brown face & subtle stubble chin.
    px(10, 9, 12, 7, BRANDON_RAMP.skin.base);
    px(11, 9, 10, 2, BRANDON_RAMP.skin.highlight);
    px(11, 14, 10, 2, BRANDON_RAMP.hair.shadow);

    // Stocky torso: cream henley + dark V-placket & horizontal stripes.
    px(6, 17, 20, 15, PALETTE.outline);
    px(7, 18, 18, 13, BRANDON_RAMP.henley.base);
    px(8, 18, 16, 4, BRANDON_RAMP.henley.highlight);
    px(7, 29, 18, 2, BRANDON_RAMP.henley.shadow);
    px(15, 18, 2, 5, BRANDON_RAMP.henley.trim);
    px(7, 23, 18, 1, BRANDON_RAMP.henley.trim);
    px(7, 26, 18, 1, BRANDON_RAMP.henley.trim);

    // Arms reaching forward/down toward cart handle.
    px(4, 19, 3, 10, PALETTE.outline);
    px(5, 20, 2, 6, BRANDON_RAMP.henley.base);
    px(5, 26, 2, 2, BRANDON_RAMP.skin.base);
    px(25, 19, 3, 10, PALETTE.outline);
    px(25, 20, 2, 6, BRANDON_RAMP.henley.base);
    px(25, 26, 2, 2, BRANDON_RAMP.skin.base);

    // Relaxed joggers.
    px(8, 32, 16, 8, PALETTE.outline);
    px(9, 32, 6, 7, BRANDON_RAMP.joggers.base);
    px(17, 32, 6, 7, BRANDON_RAMP.joggers.base);
    px(15, 32, 2, 4, BRANDON_RAMP.joggers.shadow);

    // High-contrast mismatched sneakers (Left: Crimson Red, Right: Electric Cyan).
    px(7, 40, 8, 5, PALETTE.outline);
    px(8, 41, 6, 3, BRANDON_RAMP.sneakerLeft.base);
    px(9, 41, 4, 1, BRANDON_RAMP.sneakerLeft.highlight);

    px(17, 40, 8, 5, PALETTE.outline);
    px(18, 41, 6, 3, BRANDON_RAMP.sneakerRight.base);
    px(19, 41, 4, 1, BRANDON_RAMP.sneakerRight.highlight);
  });

  // 24x24 directional front shopping cart graphic (north-facing by default).
  createPixelCanvas(scene, GREYBOX_TEXTURES.cart, 24, 24, (ctx) => {
    const px = (x: number, y: number, w: number, h: number, color: string): void => {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, w, h);
    };

    // Front bumper / caster corner indicators.
    px(3, 2, 18, 17, PALETTE.outline);
    px(4, 3, 16, 15, PALETTE.steelMid);
    px(5, 4, 14, 12, PALETTE.rackBase);

    // Wire basket grid lines.
    px(5, 8, 14, 1, PALETTE.steelLight);
    px(5, 12, 14, 1, PALETTE.steelLight);
    px(9, 4, 1, 12, PALETTE.steelLight);
    px(14, 4, 1, 12, PALETTE.steelLight);

    // Front orange-gold wholesale club bumper so direction is unmistakable.
    px(4, 2, 16, 2, PALETTE.amberGold);

    // Rear push handle bar (red wholesale grip).
    px(4, 19, 16, 3, PALETTE.outline);
    px(5, 20, 14, 1, PALETTE.hazardRed);
  });

  // 20x20 stray cats (4 distinct coats: tuxedo, tabby, calico, void).
  const drawCatBase = (
    ctx: CanvasRenderingContext2D,
    bodyHex: string,
    bellyHex: string,
    earInnerHex: string,
    eyeHex: string,
    stripeHex?: string,
    patchHex?: string,
  ): void => {
    const px = (x: number, y: number, w: number, h: number, color: string): void => {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, w, h);
    };

    // Outline silhouette (ears, head, body, curled tail).
    px(4, 2, 3, 4, PALETTE.outline);
    px(13, 2, 3, 4, PALETTE.outline);
    px(4, 5, 12, 8, PALETTE.outline);
    px(3, 10, 14, 7, PALETTE.outline);
    px(15, 8, 4, 6, PALETTE.outline);

    // Tail + body fill.
    px(16, 9, 2, 4, bodyHex);
    px(4, 11, 12, 5, bodyHex);
    px(5, 6, 10, 6, bodyHex);
    px(5, 3, 2, 3, bodyHex);
    px(13, 3, 2, 3, bodyHex);

    // Ear inner & paws / chest.
    px(5, 4, 1, 1, earInnerHex);
    px(14, 4, 1, 1, earInnerHex);
    px(7, 12, 6, 4, bellyHex);
    px(5, 15, 2, 1, bellyHex);
    px(13, 15, 2, 1, bellyHex);
    px(8, 10, 4, 2, bellyHex);

    if (stripeHex) {
      px(8, 6, 4, 1, stripeHex);
      px(9, 7, 2, 1, stripeHex);
      px(5, 12, 2, 2, stripeHex);
      px(13, 12, 2, 2, stripeHex);
    }

    if (patchHex) {
      px(10, 6, 5, 3, patchHex);
      px(4, 11, 4, 3, patchHex);
      px(16, 9, 2, 2, patchHex);
    }

    // Crisp eyes & tiny nose.
    px(6, 8, 2, 2, eyeHex);
    px(12, 8, 2, 2, eyeHex);
    px(9, 10, 2, 1, PALETTE.brandonSneakerLeftHighlight);
  };

  createPixelCanvas(scene, GREYBOX_TEXTURES.catTuxedo, 20, 20, (ctx) => {
    drawCatBase(ctx, PALETTE.brandonHairBase, PALETTE.paperWhite, PALETTE.steelMid, PALETTE.crtMint);
  });

  createPixelCanvas(scene, GREYBOX_TEXTURES.catTabby, 20, 20, (ctx) => {
    drawCatBase(
      ctx,
      PALETTE.cardboardWarm,
      PALETTE.flameCore,
      PALETTE.brandonSkinHighlight,
      PALETTE.crtBrightGreen,
      PALETTE.gingerCat,
    );
  });

  createPixelCanvas(scene, GREYBOX_TEXTURES.catCalico, 20, 20, (ctx) => {
    drawCatBase(
      ctx,
      PALETTE.paperWhite,
      PALETTE.paperWhite,
      PALETTE.cardboardWarm,
      PALETTE.crtGreen,
      PALETTE.brandonHairBase,
      PALETTE.gingerCat,
    );
  });

  createPixelCanvas(scene, GREYBOX_TEXTURES.catVoid, 20, 20, (ctx) => {
    drawCatBase(
      ctx,
      PALETTE.brandonHairShadow,
      PALETTE.brandonHairBase,
      PALETTE.brandonHairHighlight,
      PALETTE.flameGold,
    );
  });

  // 28x24 glowing Free Sample folding table with toothpick cups.
  createPixelCanvas(scene, GREYBOX_TEXTURES.sampleTable, 28, 24, (ctx) => {
    const px = (x: number, y: number, w: number, h: number, color: string): void => {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, w, h);
    };

    // Steel legs.
    px(4, 15, 3, 8, PALETTE.outline);
    px(21, 15, 3, 8, PALETTE.outline);
    px(5, 16, 1, 6, PALETTE.steelMid);
    px(22, 16, 1, 6, PALETTE.steelMid);

    // Tablecloth top & apron drape.
    px(2, 4, 24, 13, PALETTE.outline);
    px(3, 5, 22, 7, PALETTE.paperWhite);
    px(3, 12, 22, 4, PALETTE.steelLight);
    px(3, 11, 22, 1, PALETTE.hazardRed);

    // Sample tray + toothpicks.
    px(7, 6, 14, 5, PALETTE.outline);
    px(8, 7, 12, 3, PALETTE.amberGold);
    px(10, 6, 2, 2, PALETTE.flameCore);
    px(14, 6, 2, 2, PALETTE.crtBrightGreen);
    px(17, 6, 2, 2, PALETTE.flameRedOrange);
  });

  // 24x36 Sample Elder NPC in hairnet & green wholesale club apron.
  createPixelCanvas(scene, GREYBOX_TEXTURES.sampleElder, 24, 36, (ctx) => {
    const px = (x: number, y: number, w: number, h: number, color: string): void => {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, w, h);
    };

    // Ground shadow.
    px(5, 32, 14, 3, PALETTE.outline);

    // Puffy hairnet + silver curls.
    px(6, 2, 12, 13, PALETTE.outline);
    px(7, 3, 10, 4, PALETTE.paperWhite);
    px(7, 6, 10, 2, PALETTE.steelLight);

    // Face & friendly spectacles.
    px(7, 8, 10, 6, BRANDON_RAMP.skin.highlight);
    px(8, 10, 3, 2, PALETTE.rackDeep);
    px(13, 10, 3, 2, PALETTE.rackDeep);
    px(11, 10, 2, 1, PALETTE.outline);
    px(10, 13, 4, 1, PALETTE.flameCrimson);

    // Torso & bright wholesale green apron.
    px(5, 15, 14, 12, PALETTE.outline);
    px(6, 16, 12, 10, BRANDON_RAMP.henley.base);
    px(7, 17, 10, 9, PALETTE.crtGreen);
    px(8, 18, 8, 2, PALETTE.crtBrightGreen);

    // Tiny sample plate held out.
    px(2, 18, 4, 6, PALETTE.outline);
    px(3, 19, 2, 3, BRANDON_RAMP.skin.highlight);
    px(1, 20, 5, 3, PALETTE.amberGold);

    // Shoes.
    px(6, 27, 5, 5, PALETTE.outline);
    px(13, 27, 5, 5, PALETTE.outline);
    px(7, 28, 3, 3, PALETTE.steelMid);
    px(14, 28, 3, 3, PALETTE.steelMid);
  });

  // 24x24 Obscure Shopping List bulk pickup parcel.
  createPixelCanvas(scene, GREYBOX_TEXTURES.shoppingItem, 24, 24, (ctx) => {
    const px = (x: number, y: number, w: number, h: number, color: string): void => {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, w, h);
    };

    px(3, 4, 18, 17, PALETTE.outline);
    px(4, 5, 16, 15, PALETTE.cardboardWarm);
    px(4, 5, 16, 4, PALETTE.flameGold);
    px(4, 16, 16, 4, PALETTE.amberDeep);

    // Packing tape & wholesale clearance star tag.
    px(10, 5, 4, 15, PALETTE.paperWhite);
    px(14, 9, 6, 6, PALETTE.outline);
    px(15, 10, 4, 4, PALETTE.hazardRed);
    px(16, 11, 2, 2, PALETTE.flameCore);
  });

  // 48x48 Brandon Member Badge portrait (TITLE: LEGAL-ADJACENT).
  createPixelCanvas(scene, GREYBOX_TEXTURES.portraitBrandon, 48, 48, (ctx) => {
    const px = (x: number, y: number, w: number, h: number, color: string): void => {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, w, h);
    };

    // Laminated ID background + top clip header.
    px(0, 0, 48, 48, PALETTE.outline);
    px(2, 2, 44, 44, PALETTE.rackDeep);
    px(2, 2, 44, 8, PALETTE.crtTeal);
    px(18, 4, 12, 3, PALETTE.steelLight);
    px(2, 10, 44, 2, PALETTE.amberGold);

    // Shoulders & cream henley with V-placket.
    px(8, 33, 32, 13, PALETTE.outline);
    px(10, 34, 28, 12, BRANDON_RAMP.henley.base);
    px(10, 34, 28, 4, BRANDON_RAMP.henley.highlight);
    px(22, 34, 4, 8, BRANDON_RAMP.henley.trim);
    px(10, 41, 28, 2, BRANDON_RAMP.henley.trim);

    // Head + curly fade + stubble.
    px(14, 12, 20, 22, PALETTE.outline);
    px(15, 13, 18, 6, BRANDON_RAMP.hair.base);
    px(17, 13, 14, 3, BRANDON_RAMP.hair.highlight);
    px(15, 19, 18, 13, BRANDON_RAMP.skin.base);
    px(17, 19, 14, 4, BRANDON_RAMP.skin.highlight);
    px(16, 28, 16, 4, BRANDON_RAMP.hair.shadow);

    // Expressive eyebrows, eyes, mischievous grin.
    px(17, 21, 5, 1, BRANDON_RAMP.hair.shadow);
    px(26, 21, 5, 1, BRANDON_RAMP.hair.shadow);
    px(18, 23, 3, 2, PALETTE.outline);
    px(27, 23, 3, 2, PALETTE.outline);
    px(19, 23, 1, 1, PALETTE.paperWhite);
    px(28, 23, 1, 1, PALETTE.paperWhite);
    px(20, 27, 8, 2, PALETTE.paperWhite);
    px(22, 26, 4, 1, BRANDON_RAMP.skin.shadow);
  });

  // 48x48 Forty disembodied green-CRT intercom portrait (thick frames + gold chain).
  createPixelCanvas(scene, GREYBOX_TEXTURES.portraitForty, 48, 48, (ctx) => {
    const px = (x: number, y: number, w: number, h: number, color: string): void => {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, w, h);
    };

    // CRT phosphor backdrop.
    px(0, 0, 48, 48, PALETTE.outline);
    px(2, 2, 44, 44, PALETTE.rackDeep);
    px(3, 3, 42, 42, PALETTE.crtTeal);

    // Jacket shoulders + chunky gold chain.
    px(8, 33, 32, 13, PALETTE.outline);
    px(10, 34, 28, 12, PALETTE.deepNavy);
    px(16, 35, 16, 4, PALETTE.amberGold);
    px(18, 36, 12, 2, PALETTE.flameCore);
    px(22, 39, 4, 4, PALETTE.amberGold);

    // Head, flat-brim cap, thick glasses, goatee.
    px(14, 10, 20, 24, PALETTE.outline);
    px(12, 10, 24, 6, PALETTE.rackShadow);
    px(12, 14, 26, 2, PALETTE.crtBrightGreen);
    px(15, 16, 18, 16, BRANDON_RAMP.skin.base);
    px(17, 17, 14, 3, BRANDON_RAMP.skin.highlight);

    // Thick retro frames with cool CRT lens glint.
    px(15, 20, 8, 5, PALETTE.outline);
    px(25, 20, 8, 5, PALETTE.outline);
    px(23, 21, 2, 2, PALETTE.outline);
    px(16, 21, 6, 3, PALETTE.crtMint);
    px(26, 21, 6, 3, PALETTE.crtMint);
    px(17, 21, 2, 1, PALETTE.paperWhite);
    px(27, 21, 2, 1, PALETTE.paperWhite);

    // Neat goatee + grin.
    px(19, 27, 10, 5, PALETTE.brandonHairShadow);
    px(21, 28, 6, 2, PALETTE.paperWhite);

    // Subtle horizontal CRT phosphor scanlines.
    ctx.fillStyle = 'rgba(13, 14, 23, 0.25)';
    for (let y = 4; y < 46; y += 4) {
      ctx.fillRect(2, y, 44, 1);
    }
  });

  // 48x48 Sample Elder Gladys portrait (hairnet + spectacles + sample tray).
  createPixelCanvas(scene, GREYBOX_TEXTURES.portraitElder, 48, 48, (ctx) => {
    const px = (x: number, y: number, w: number, h: number, color: string): void => {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, w, h);
    };

    px(0, 0, 48, 48, PALETTE.outline);
    px(2, 2, 44, 44, PALETTE.rackShadow);
    px(2, 2, 44, 6, PALETTE.amberGold);

    // Green wholesale apron + collar.
    px(8, 34, 32, 12, PALETTE.outline);
    px(10, 35, 28, 11, PALETTE.crtGreen);
    px(16, 35, 16, 4, PALETTE.paperWhite);

    // Puffy hairnet + silver curls.
    px(12, 9, 24, 12, PALETTE.outline);
    px(13, 10, 22, 8, PALETTE.paperWhite);
    px(14, 16, 20, 4, PALETTE.steelLight);

    // Warm smiling face + spectacles.
    px(15, 18, 18, 16, PALETTE.outline);
    px(16, 19, 16, 14, BRANDON_RAMP.skin.highlight);
    px(17, 22, 6, 4, PALETTE.steelMid);
    px(25, 22, 6, 4, PALETTE.steelMid);
    px(23, 23, 2, 1, PALETTE.outline);
    px(18, 23, 4, 2, PALETTE.outline);
    px(26, 23, 4, 2, PALETTE.outline);
    px(19, 23, 1, 1, PALETTE.paperWhite);
    px(27, 23, 1, 1, PALETTE.paperWhite);

    // Cheerful smile + toothpick sample bite in corner.
    px(20, 29, 8, 2, PALETTE.flameCrimson);
    px(35, 30, 8, 8, PALETTE.outline);
    px(36, 31, 6, 6, PALETTE.amberGold);
    px(38, 28, 2, 4, PALETTE.paperWhite);
  });
}
