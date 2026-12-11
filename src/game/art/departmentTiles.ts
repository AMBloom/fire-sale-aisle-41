import type Phaser from 'phaser';
import {
  ALL_DEPARTMENT_THEMES,
  DEPARTMENT_THEME,
  getDepartmentTileKeys,
  type DepartmentThemeId,
} from './assetKeys.ts';
import { PALETTE, type PaletteHex } from './palette.ts';
import { createPixelTexture } from './pixelCanvas.ts';

function px(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: PaletteHex,
): void {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

interface FloorSpec {
  readonly base: PaletteHex;
  readonly seam: PaletteHex;
  readonly bevel: PaletteHex;
  readonly fleckA: PaletteHex;
  readonly fleckB: PaletteHex;
  readonly drawAccent?: (ctx: CanvasRenderingContext2D) => void;
}

function drawStandardFloor(ctx: CanvasRenderingContext2D, spec: FloorSpec): void {
  px(ctx, 0, 0, 32, 32, spec.seam);
  px(ctx, 1, 1, 30, 30, spec.base);
  px(ctx, 1, 1, 30, 1, spec.bevel);
  px(ctx, 1, 1, 1, 30, spec.bevel);

  // Subtle concrete/stone aggregate flecks.
  px(ctx, 6, 7, 2, 1, spec.fleckA);
  px(ctx, 22, 12, 1, 2, spec.fleckB);
  px(ctx, 11, 24, 2, 1, spec.fleckA);
  px(ctx, 25, 25, 1, 1, spec.fleckB);

  if (spec.drawAccent) {
    spec.drawAccent(ctx);
  }
}

function drawFloorTile(ctx: CanvasRenderingContext2D, themeId: DepartmentThemeId): void {
  switch (themeId) {
    case DEPARTMENT_THEME.PRODUCE:
      drawStandardFloor(ctx, {
        base: PALETTE.concreteBase,
        seam: PALETTE.concreteMid,
        bevel: PALETTE.concreteHighlight,
        fleckA: PALETTE.concreteShadow,
        fleckB: PALETTE.concreteHighlight,
        drawAccent: (c) => {
          // Subtle green aisle edge stripe along left/bottom grout seam.
          px(c, 0, 0, 1, 32, PALETTE.crtTeal);
          px(c, 1, 2, 1, 5, PALETTE.crtGreen);
          px(c, 1, 14, 1, 5, PALETTE.crtGreen);
          px(c, 1, 25, 1, 5, PALETTE.crtGreen);
          px(c, 3, 30, 4, 1, PALETTE.crtTeal);
          px(c, 18, 30, 4, 1, PALETTE.crtTeal);
        },
      });
      break;

    case DEPARTMENT_THEME.BAKERY:
      drawStandardFloor(ctx, {
        base: PALETTE.concreteBase,
        seam: PALETTE.concreteMid,
        bevel: PALETTE.brandonHenleyHighlight,
        fleckA: PALETTE.brandonHenleyBase,
        fleckB: PALETTE.cardboardWarm,
        drawAccent: (c) => {
          // Warm cream stone-flecked tile seam & faint cross-tile line.
          px(c, 15, 1, 1, 30, PALETTE.concreteHighlight);
          px(c, 1, 15, 30, 1, PALETTE.concreteHighlight);
          px(c, 8, 20, 2, 1, PALETTE.brandonHenleyBase);
          px(c, 20, 6, 2, 1, PALETTE.brandonHenleyHighlight);
        },
      });
      break;

    case DEPARTMENT_THEME.TECH:
      // Dark anti-static slate #2A364B / #3E4E68 tile grid.
      px(ctx, 0, 0, 32, 32, PALETTE.rackDeep);
      px(ctx, 1, 1, 14, 14, PALETTE.rackShadow);
      px(ctx, 17, 1, 14, 14, PALETTE.rackBase);
      px(ctx, 1, 17, 14, 14, PALETTE.rackBase);
      px(ctx, 17, 17, 14, 14, PALETTE.rackShadow);
      px(ctx, 1, 1, 14, 1, PALETTE.rackHighlight);
      px(ctx, 17, 17, 14, 1, PALETTE.rackHighlight);
      // Anti-static grounding dots.
      px(ctx, 3, 3, 1, 1, PALETTE.crtTeal);
      px(ctx, 19, 19, 1, 1, PALETTE.crtTeal);
      px(ctx, 19, 3, 1, 1, PALETTE.rackHighlight);
      px(ctx, 3, 19, 1, 1, PALETTE.rackHighlight);
      break;

    case DEPARTMENT_THEME.APPAREL:
      // Clean light-concrete showroom squares.
      px(ctx, 0, 0, 32, 32, PALETTE.concreteBase);
      px(ctx, 1, 1, 14, 14, PALETTE.concreteHighlight);
      px(ctx, 17, 1, 14, 14, PALETTE.concreteHighlight);
      px(ctx, 1, 17, 14, 14, PALETTE.concreteHighlight);
      px(ctx, 17, 17, 14, 14, PALETTE.concreteHighlight);
      px(ctx, 1, 1, 14, 1, PALETTE.steelLight);
      px(ctx, 17, 17, 14, 1, PALETTE.steelLight);
      px(ctx, 15, 15, 2, 2, PALETTE.concreteMid);
      break;

    case DEPARTMENT_THEME.PET:
      drawStandardFloor(ctx, {
        base: PALETTE.concreteBase,
        seam: PALETTE.concreteCrease,
        bevel: PALETTE.concreteHighlight,
        fleckA: PALETTE.concreteShadow,
        fleckB: PALETTE.concreteMid,
        drawAccent: (c) => {
          // Crisp kraft/aisle seam.
          px(c, 0, 0, 32, 1, PALETTE.cardboardWarm);
          px(c, 0, 0, 1, 32, PALETTE.concreteCrease);
          px(c, 16, 1, 1, 30, PALETTE.concreteMid);
          px(c, 4, 29, 6, 1, PALETTE.cardboardWarm);
          px(c, 22, 29, 6, 1, PALETTE.cardboardWarm);
        },
      });
      break;

    case DEPARTMENT_THEME.BUTCHER:
      // Frost-tinted #8B9BB4 / #C0CBDC concrete.
      px(ctx, 0, 0, 32, 32, PALETTE.concreteMid);
      px(ctx, 1, 1, 30, 30, PALETTE.steelMid);
      px(ctx, 1, 1, 30, 1, PALETTE.steelLight);
      px(ctx, 1, 1, 1, 30, PALETTE.steelLight);
      px(ctx, 15, 1, 1, 30, PALETTE.steelLight);
      px(ctx, 1, 15, 30, 1, PALETTE.steelLight);
      px(ctx, 5, 6, 3, 1, PALETTE.paperWhite);
      px(ctx, 21, 21, 3, 1, PALETTE.steelLight);
      px(ctx, 9, 25, 2, 1, PALETTE.crtMint);
      break;

    case DEPARTMENT_THEME.AISLE41:
      // Crisp Food Court alternating checkerboard concrete tiles #8E949E / #A5ABB5.
      px(ctx, 0, 0, 32, 32, PALETTE.concreteMid);
      px(ctx, 1, 1, 14, 14, PALETTE.concreteHighlight);
      px(ctx, 17, 1, 14, 14, PALETTE.concreteBase);
      px(ctx, 1, 17, 14, 14, PALETTE.concreteBase);
      px(ctx, 17, 17, 14, 14, PALETTE.concreteHighlight);
      px(ctx, 5, 5, 2, 1, PALETTE.concreteBase);
      px(ctx, 21, 21, 2, 1, PALETTE.concreteBase);
      px(ctx, 21, 5, 2, 1, PALETTE.concreteShadow);
      px(ctx, 5, 21, 2, 1, PALETTE.concreteShadow);
      break;
  }
}

interface RackShellColors {
  readonly upright: PaletteHex;
  readonly uprightHi: PaletteHex;
  readonly beam: PaletteHex;
  readonly beamHi: PaletteHex;
  readonly deckBg: PaletteHex;
}

function drawOrthogonalRack(
  ctx: CanvasRenderingContext2D,
  colors: RackShellColors,
  drawDeck: (c: CanvasRenderingContext2D) => void,
): void {
  // Full 32x32 flush base so adjacent shelves tile with zero isometric gaps.
  px(ctx, 0, 0, 32, 32, PALETTE.outline);

  // Top stocked deck (y = 1..18, x = 2..29).
  px(ctx, 2, 1, 28, 18, colors.deckBg);
  drawDeck(ctx);

  // Bright safety beam (y = 19..22).
  px(ctx, 0, 19, 32, 1, PALETTE.outline);
  px(ctx, 1, 20, 30, 1, colors.beamHi);
  px(ctx, 1, 21, 30, 1, colors.beam);
  px(ctx, 0, 22, 32, 1, PALETTE.outline);

  // Front dark vertical rack facade (y = 23..30).
  px(ctx, 2, 23, 28, 8, PALETTE.rackDeep);
  px(ctx, 3, 24, 26, 2, PALETTE.rackShadow);
  px(ctx, 3, 28, 26, 2, PALETTE.rackBase);
  // Subtle lower pallet cross-support shadow.
  px(ctx, 15, 23, 2, 8, PALETTE.outline);

  // Left & right steel uprights spanning full height (x = 0..2, x = 29..31).
  px(ctx, 0, 0, 2, 32, colors.upright);
  px(ctx, 0, 0, 1, 32, colors.uprightHi);
  px(ctx, 2, 0, 1, 32, PALETTE.outline);

  px(ctx, 30, 0, 2, 32, colors.upright);
  px(ctx, 30, 0, 1, 32, colors.uprightHi);
  px(ctx, 29, 0, 1, 32, PALETTE.outline);

  // Safety beam upright rivets.
  px(ctx, 1, 20, 1, 2, PALETTE.outline);
  px(ctx, 30, 20, 1, 2, PALETTE.outline);
}

function drawShelfTile(ctx: CanvasRenderingContext2D, themeId: DepartmentThemeId, alt: boolean): void {
  switch (themeId) {
    case DEPARTMENT_THEME.PRODUCE:
      drawOrthogonalRack(
        ctx,
        {
          upright: PALETTE.rackBase,
          uprightHi: PALETTE.steelMid,
          beam: alt ? PALETTE.crtGreen : PALETTE.amberGold,
          beamHi: alt ? PALETTE.crtBrightGreen : PALETTE.flameGold,
          deckBg: PALETTE.brandonSkinShadow,
        },
        (c) => {
          // Two wholesale wooden/green produce crates.
          px(c, 4, 2, 11, 15, PALETTE.cardboardWarm);
          px(c, 5, 3, 9, 13, PALETTE.outline);
          px(c, 17, 2, 11, 15, PALETTE.crtTeal);
          px(c, 18, 3, 9, 13, PALETTE.outline);

          if (!alt) {
            // Left crate: avocados.
            for (let row = 0; row < 3; row += 1) {
              for (let col = 0; col < 2; col += 1) {
                const ax = 6 + col * 4;
                const ay = 4 + row * 4;
                px(c, ax, ay, 3, 3, PALETTE.crtGreen);
                px(c, ax, ay, 2, 1, PALETTE.crtBrightGreen);
                px(c, ax + 1, ay + 1, 1, 1, PALETTE.crtTeal);
              }
            }
            // Right crate: citrus oranges.
            for (let row = 0; row < 3; row += 1) {
              for (let col = 0; col < 2; col += 1) {
                const ox = 19 + col * 4;
                const oy = 4 + row * 4;
                px(c, ox, oy, 3, 3, PALETTE.flameOrange);
                px(c, ox, oy, 2, 1, PALETTE.flameGold);
                px(c, ox + 2, oy + 2, 1, 1, PALETTE.amberDeep);
              }
            }
          } else {
            // Left crate: banana bunches.
            px(c, 6, 4, 7, 11, PALETTE.crtTeal);
            px(c, 6, 5, 6, 3, PALETTE.flameGold);
            px(c, 7, 4, 3, 1, PALETTE.flameCore);
            px(c, 6, 10, 6, 3, PALETTE.flameGold);
            px(c, 8, 9, 3, 1, PALETTE.flameCore);
            px(c, 11, 7, 1, 1, PALETTE.brandonSkinShadow);
            px(c, 11, 12, 1, 1, PALETTE.brandonSkinShadow);
            // Right crate: leafy greens & lemons.
            px(c, 19, 4, 7, 5, PALETTE.crtBrightGreen);
            px(c, 20, 5, 5, 3, PALETTE.crtGreen);
            px(c, 19, 10, 3, 4, PALETTE.flameGold);
            px(c, 23, 10, 3, 4, PALETTE.flameGold);
          }
        },
      );
      break;

    case DEPARTMENT_THEME.BAKERY:
      drawOrthogonalRack(
        ctx,
        {
          upright: PALETTE.brandonSkinShadow,
          uprightHi: PALETTE.cardboardWarm,
          beam: PALETTE.amberDeep,
          beamHi: PALETTE.flameGold,
          deckBg: PALETTE.rackShadow,
        },
        (c) => {
          if (!alt) {
            // Golden bread loaves & croissants on parchment trays.
            px(c, 4, 2, 24, 15, PALETTE.brandonHenleyBase);
            px(c, 5, 3, 22, 13, PALETTE.brandonHenleyHighlight);
            // Loaves on left.
            px(c, 6, 4, 8, 4, PALETTE.brandonSkinShadow);
            px(c, 7, 5, 6, 2, PALETTE.cardboardWarm);
            px(c, 8, 5, 2, 1, PALETTE.flameGold);
            px(c, 6, 10, 8, 4, PALETTE.brandonSkinShadow);
            px(c, 7, 11, 6, 2, PALETTE.cardboardWarm);
            px(c, 9, 11, 2, 1, PALETTE.flameGold);
            // Croissants on right.
            px(c, 17, 4, 8, 4, PALETTE.amberDeep);
            px(c, 18, 4, 6, 3, PALETTE.flameGold);
            px(c, 20, 5, 2, 1, PALETTE.flameCore);
            px(c, 17, 10, 8, 4, PALETTE.amberDeep);
            px(c, 18, 10, 6, 3, PALETTE.flameGold);
            px(c, 20, 11, 2, 1, PALETTE.flameCore);
          } else {
            // Warm glass rotisserie deck with glowing roasted birds.
            px(c, 4, 2, 24, 15, PALETTE.steelMid);
            px(c, 5, 3, 22, 13, PALETTE.flameCrimson);
            px(c, 6, 4, 20, 11, PALETTE.flameOrange);
            px(c, 7, 5, 7, 5, PALETTE.flameGold);
            px(c, 8, 6, 4, 3, PALETTE.flameCore);
            px(c, 18, 5, 7, 5, PALETTE.flameGold);
            px(c, 19, 6, 4, 3, PALETTE.flameCore);
            // Diagonal glass highlight across rotisserie hood.
            px(c, 7, 3, 2, 2, PALETTE.paperWhite);
            px(c, 9, 5, 2, 2, PALETTE.steelLight);
            px(c, 11, 7, 2, 2, PALETTE.paperWhite);
            px(c, 19, 11, 2, 2, PALETTE.steelLight);
          }
        },
      );
      break;

    case DEPARTMENT_THEME.TECH:
      drawOrthogonalRack(
        ctx,
        {
          upright: PALETTE.rackBase,
          uprightHi: PALETTE.rackHighlight,
          beam: PALETTE.brandonSneakerRightShadow,
          beamHi: PALETTE.brandonSneakerRightBase,
          deckBg: PALETTE.rackDeep,
        },
        (c) => {
          if (!alt) {
            // Glowing cyan & amber display screens.
            px(c, 4, 3, 11, 13, PALETTE.outline);
            px(c, 5, 4, 9, 10, PALETTE.brandonSneakerRightBase);
            px(c, 6, 5, 5, 3, PALETTE.brandonSneakerRightHighlight);
            px(c, 7, 9, 5, 2, PALETTE.paperWhite);
            px(c, 13, 14, 1, 1, PALETTE.crtBrightGreen);

            px(c, 17, 3, 11, 13, PALETTE.outline);
            px(c, 18, 4, 9, 10, PALETTE.amberDeep);
            px(c, 19, 5, 6, 5, PALETTE.flameGold);
            px(c, 20, 6, 3, 2, PALETTE.flameCore);
            px(c, 26, 14, 1, 1, PALETTE.crtBrightGreen);
          } else {
            // Coiled cable bays + boxed electronics.
            px(c, 4, 3, 10, 13, PALETTE.rackShadow);
            px(c, 6, 4, 6, 5, PALETTE.brandonSneakerRightBase);
            px(c, 7, 5, 4, 3, PALETTE.brandonSneakerRightHighlight);
            px(c, 6, 10, 6, 5, PALETTE.flameGold);
            px(c, 7, 11, 4, 3, PALETTE.flameOrange);

            px(c, 16, 3, 12, 13, PALETTE.rackBase);
            px(c, 17, 4, 10, 5, PALETTE.steelMid);
            px(c, 18, 5, 4, 2, PALETTE.brandonSneakerRightHighlight);
            px(c, 17, 10, 10, 5, PALETTE.rackShadow);
            px(c, 19, 11, 6, 3, PALETTE.brandonSneakerLeftBase);
          }
        },
      );
      break;

    case DEPARTMENT_THEME.APPAREL:
      drawOrthogonalRack(
        ctx,
        {
          upright: PALETTE.steelMid,
          uprightHi: PALETTE.steelLight,
          beam: PALETTE.steelMid,
          beamHi: PALETTE.paperWhite,
          deckBg: PALETTE.concreteMid,
        },
        (c) => {
          if (!alt) {
            // Neat folded fleece stacks (#E63946, #00BBF9, #EAE4D7).
            px(c, 4, 3, 7, 14, PALETTE.brandonSneakerLeftShadow);
            px(c, 4, 3, 7, 4, PALETTE.brandonSneakerLeftBase);
            px(c, 5, 3, 5, 2, PALETTE.brandonSneakerLeftHighlight);
            px(c, 4, 9, 7, 4, PALETTE.brandonSneakerLeftBase);
            px(c, 5, 9, 5, 2, PALETTE.brandonSneakerLeftHighlight);

            px(c, 13, 3, 7, 14, PALETTE.brandonSneakerRightShadow);
            px(c, 13, 3, 7, 4, PALETTE.brandonSneakerRightBase);
            px(c, 14, 3, 5, 2, PALETTE.brandonSneakerRightHighlight);
            px(c, 13, 9, 7, 4, PALETTE.brandonSneakerRightBase);
            px(c, 14, 9, 5, 2, PALETTE.brandonSneakerRightHighlight);

            px(c, 22, 3, 6, 14, PALETTE.brandonHenleyShadow);
            px(c, 22, 3, 6, 5, PALETTE.brandonHenleyBase);
            px(c, 23, 3, 4, 2, PALETTE.brandonHenleyHighlight);
            px(c, 22, 10, 6, 5, PALETTE.brandonHenleyHighlight);
          } else {
            // Garment rack bar with hanging garments.
            px(c, 4, 2, 24, 15, PALETTE.concreteShadow);
            px(c, 4, 9, 24, 2, PALETTE.steelLight);
            px(c, 4, 10, 24, 1, PALETTE.paperWhite);
            const colors: readonly PaletteHex[] = [
              PALETTE.brandonSneakerLeftBase,
              PALETTE.brandonSneakerRightBase,
              PALETTE.brandonHenleyHighlight,
              PALETTE.flameGold,
              PALETTE.rackBase,
              PALETTE.brandonSneakerLeftHighlight,
            ];
            for (let i = 0; i < colors.length; i += 1) {
              const gx = 5 + i * 4;
              px(c, gx, 4, 3, 12, colors[i]);
              px(c, gx + 1, 3, 1, 1, PALETTE.steelLight);
            }
          }
        },
      );
      break;

    case DEPARTMENT_THEME.PET:
      drawOrthogonalRack(
        ctx,
        {
          upright: PALETTE.rackBase,
          uprightHi: PALETTE.steelMid,
          beam: PALETTE.amberDeep,
          beamHi: PALETTE.cardboardWarm,
          deckBg: PALETTE.rackShadow,
        },
        (c) => {
          if (!alt) {
            // Towering white TP / paper-towel packs + kibble bag.
            px(c, 4, 2, 13, 15, PALETTE.steelLight);
            px(c, 5, 3, 11, 13, PALETTE.paperWhite);
            // Rolled cylinder outlines & club red/blue wrap.
            px(c, 6, 4, 3, 3, PALETTE.steelLight);
            px(c, 11, 4, 3, 3, PALETTE.steelLight);
            px(c, 5, 8, 11, 3, PALETTE.hazardRed);
            px(c, 6, 9, 9, 1, PALETTE.brandonSneakerRightBase);
            px(c, 6, 12, 3, 3, PALETTE.steelLight);
            px(c, 11, 12, 3, 3, PALETTE.steelLight);

            // Bulk kibble bag on right.
            px(c, 19, 3, 9, 14, PALETTE.gingerCat);
            px(c, 20, 4, 7, 11, PALETTE.cardboardWarm);
            px(c, 21, 7, 5, 4, PALETTE.brandonHenleyHighlight);
            px(c, 22, 8, 3, 2, PALETTE.hazardRed);
          } else {
            // Stacked kibble bags & pet food tray.
            px(c, 4, 3, 11, 14, PALETTE.gingerCat);
            px(c, 5, 4, 9, 6, PALETTE.cardboardWarm);
            px(c, 5, 11, 9, 5, PALETTE.cardboardWarm);
            px(c, 7, 6, 5, 2, PALETTE.paperWhite);
            px(c, 7, 13, 5, 2, PALETTE.hazardRed);

            px(c, 17, 3, 11, 14, PALETTE.steelMid);
            px(c, 18, 4, 4, 5, PALETTE.steelLight);
            px(c, 23, 4, 4, 5, PALETTE.steelLight);
            px(c, 18, 10, 4, 5, PALETTE.paperWhite);
            px(c, 23, 10, 4, 5, PALETTE.cardboardWarm);
          }
        },
      );
      break;

    case DEPARTMENT_THEME.BUTCHER:
      drawOrthogonalRack(
        ctx,
        {
          upright: PALETTE.steelMid,
          uprightHi: PALETTE.steelLight,
          beam: PALETTE.crtTeal,
          beamHi: PALETTE.crtMint,
          deckBg: PALETTE.steelMid,
        },
        (c) => {
          // Chilled steel deli case with wrapped cuts & price tags.
          px(c, 4, 2, 24, 15, PALETTE.steelLight);
          px(c, 5, 3, 22, 13, PALETTE.rackBase);
          if (!alt) {
            // Wrapped cuts in white/pink paper.
            px(c, 6, 4, 8, 6, PALETTE.paperWhite);
            px(c, 7, 5, 6, 4, PALETTE.brandonSneakerLeftHighlight);
            px(c, 8, 6, 4, 2, PALETTE.brandonSneakerLeftBase);
            px(c, 16, 4, 10, 6, PALETTE.paperWhite);
            px(c, 17, 5, 8, 4, PALETTE.brandonSneakerLeftBase);
            px(c, 19, 6, 3, 1, PALETTE.paperWhite);
            // Price tags.
            px(c, 7, 12, 5, 3, PALETTE.flameGold);
            px(c, 8, 13, 2, 1, PALETTE.hazardRed);
            px(c, 18, 12, 6, 3, PALETTE.flameGold);
            px(c, 19, 13, 3, 1, PALETTE.hazardRed);
          } else {
            // Frosted stainless trays with marbled steaks & deli rolls.
            px(c, 6, 4, 9, 11, PALETTE.steelLight);
            px(c, 7, 5, 7, 4, PALETTE.brandonSneakerLeftBase);
            px(c, 8, 6, 2, 1, PALETTE.paperWhite);
            px(c, 7, 10, 7, 4, PALETTE.brandonSneakerLeftHighlight);
            px(c, 17, 4, 9, 11, PALETTE.steelLight);
            px(c, 18, 5, 7, 9, PALETTE.brandonSkinHighlight);
            px(c, 19, 7, 5, 2, PALETTE.flameGold);
          }
          // Chilled mint/white glass sheen diagonally.
          px(c, 6, 3, 2, 2, PALETTE.crtMint);
          px(c, 8, 5, 2, 2, PALETTE.paperWhite);
          px(c, 22, 11, 2, 2, PALETTE.crtMint);
        },
      );
      break;

    case DEPARTMENT_THEME.AISLE41:
      drawOrthogonalRack(
        ctx,
        {
          upright: PALETTE.steelMid,
          uprightHi: PALETTE.steelLight,
          beam: PALETTE.hazardRed,
          beamHi: PALETTE.amberGold,
          deckBg: PALETTE.steelLight,
        },
        (c) => {
          if (!alt) {
            // Checkout kiosk counter with conveyor belt & POS screen.
            px(c, 4, 3, 14, 13, PALETTE.rackDeep);
            px(c, 5, 4, 12, 11, PALETTE.rackShadow);
            px(c, 7, 6, 8, 2, PALETTE.concreteMid);
            px(c, 7, 11, 8, 2, PALETTE.concreteMid);
            // Red/gold POS register & mint monitor.
            px(c, 20, 3, 8, 13, PALETTE.steelMid);
            px(c, 21, 4, 6, 5, PALETTE.outline);
            px(c, 22, 5, 4, 3, PALETTE.crtMint);
            px(c, 21, 11, 6, 4, PALETTE.hazardRed);
            px(c, 22, 12, 4, 2, PALETTE.amberGold);
          } else {
            // Food court condiment / soda counter with red & gold trim.
            px(c, 4, 2, 24, 15, PALETTE.paperWhite);
            px(c, 4, 2, 24, 3, PALETTE.hazardRed);
            px(c, 4, 5, 24, 1, PALETTE.amberGold);
            // Mustard & ketchup dispensers + napkin stack.
            px(c, 6, 8, 4, 7, PALETTE.flameGold);
            px(c, 7, 7, 2, 1, PALETTE.outline);
            px(c, 12, 8, 4, 7, PALETTE.hazardRed);
            px(c, 13, 7, 2, 1, PALETTE.outline);
            px(c, 19, 8, 7, 7, PALETTE.steelMid);
            px(c, 20, 9, 5, 5, PALETTE.paperWhite);
          }
        },
      );
      break;
  }
}

function getThemeTrimColor(themeId: DepartmentThemeId): { primary: PaletteHex; accent: PaletteHex } {
  switch (themeId) {
    case DEPARTMENT_THEME.PRODUCE:
      return { primary: PALETTE.crtGreen, accent: PALETTE.crtBrightGreen };
    case DEPARTMENT_THEME.BAKERY:
      return { primary: PALETTE.amberDeep, accent: PALETTE.flameGold };
    case DEPARTMENT_THEME.TECH:
      return { primary: PALETTE.brandonSneakerRightBase, accent: PALETTE.brandonSneakerRightHighlight };
    case DEPARTMENT_THEME.APPAREL:
      return { primary: PALETTE.brandonSneakerLeftBase, accent: PALETTE.steelLight };
    case DEPARTMENT_THEME.PET:
      return { primary: PALETTE.cardboardWarm, accent: PALETTE.gingerCat };
    case DEPARTMENT_THEME.BUTCHER:
      return { primary: PALETTE.crtMint, accent: PALETTE.steelLight };
    case DEPARTMENT_THEME.AISLE41:
      return { primary: PALETTE.hazardRed, accent: PALETTE.amberGold };
  }
}

function drawWallTile(ctx: CanvasRenderingContext2D, themeId: DepartmentThemeId): void {
  const trim = getThemeTrimColor(themeId);
  px(ctx, 0, 0, 32, 32, PALETTE.outline);
  px(ctx, 1, 1, 30, 30, PALETTE.deepNavy);

  // Upper concrete/steel structural wall panel.
  px(ctx, 2, 2, 28, 17, PALETTE.rackDeep);
  px(ctx, 2, 2, 28, 2, PALETTE.rackBase);
  px(ctx, 15, 4, 2, 15, PALETTE.rackShadow);

  // Lower wall masonry.
  px(ctx, 2, 19, 28, 11, PALETTE.rackShadow);

  // Department & hazard trim stripe along wall face.
  px(ctx, 2, 22, 28, 1, PALETTE.outline);
  px(ctx, 2, 23, 28, 3, trim.primary);
  px(ctx, 2, 26, 28, 1, PALETTE.outline);
  // Repeating hazard accent dashes.
  px(ctx, 3, 23, 5, 2, trim.accent);
  px(ctx, 13, 23, 6, 2, trim.accent);
  px(ctx, 24, 23, 5, 2, trim.accent);
}

function drawClearingTile(ctx: CanvasRenderingContext2D, themeId: DepartmentThemeId): void {
  const trim = getThemeTrimColor(themeId);
  px(ctx, 0, 0, 32, 32, trim.primary);
  px(ctx, 1, 1, 30, 30, PALETTE.concreteHighlight);
  px(ctx, 2, 2, 28, 28, PALETTE.brandonHenleyHighlight);
  px(ctx, 4, 4, 24, 24, PALETTE.concreteHighlight);

  // Festive birthday confetti & corner ribbon markers.
  px(ctx, 2, 2, 4, 2, trim.accent);
  px(ctx, 26, 2, 4, 2, PALETTE.flameGold);
  px(ctx, 2, 28, 4, 2, PALETTE.brandonSneakerRightBase);
  px(ctx, 26, 28, 4, 2, PALETTE.brandonSneakerLeftBase);

  // Subtle celebratory confetti specks.
  px(ctx, 8, 8, 2, 1, PALETTE.brandonSneakerLeftHighlight);
  px(ctx, 22, 10, 2, 1, PALETTE.brandonSneakerRightBase);
  px(ctx, 10, 22, 2, 1, PALETTE.flameGold);
  px(ctx, 21, 23, 2, 1, PALETTE.crtBrightGreen);
  px(ctx, 15, 15, 2, 2, PALETTE.paperWhite);
}

function drawIceTile(ctx: CanvasRenderingContext2D): void {
  ctx.clearRect(0, 0, 32, 32);

  // Translucent frost-blue (#72EFDD / #C0CBDC / #F4F4F4) freezer ice patch.
  ctx.save();
  ctx.globalAlpha = 0.72;
  px(ctx, 1, 2, 30, 28, PALETTE.steelLight);
  px(ctx, 2, 1, 28, 30, PALETTE.steelLight);
  px(ctx, 2, 2, 28, 28, PALETTE.brandonSneakerRightHighlight);
  px(ctx, 4, 4, 24, 24, PALETTE.steelLight);

  ctx.globalAlpha = 0.85;
  // Diagonal ice specular streaks.
  px(ctx, 5, 6, 6, 2, PALETTE.paperWhite);
  px(ctx, 7, 8, 4, 1, PALETTE.paperWhite);
  px(ctx, 18, 9, 7, 2, PALETTE.paperWhite);
  px(ctx, 8, 19, 8, 2, PALETTE.paperWhite);
  px(ctx, 20, 22, 5, 2, PALETTE.paperWhite);

  // Crisp frost edge & faint fracture lines.
  px(ctx, 2, 2, 28, 1, PALETTE.paperWhite);
  px(ctx, 2, 2, 1, 28, PALETTE.paperWhite);
  px(ctx, 13, 12, 1, 5, PALETTE.brandonSneakerRightBase);
  px(ctx, 14, 16, 4, 1, PALETTE.brandonSneakerRightBase);
  ctx.restore();
}

function drawSprinklerTile(ctx: CanvasRenderingContext2D): void {
  ctx.clearRect(0, 0, 32, 32);

  // Overhead-sprinkler wet concrete puddle with cool cyan/teal ripples.
  ctx.save();
  ctx.globalAlpha = 0.65;
  px(ctx, 5, 6, 22, 20, PALETTE.crtTeal);
  px(ctx, 3, 9, 26, 14, PALETTE.crtTeal);
  px(ctx, 8, 4, 16, 24, PALETTE.crtTeal);

  px(ctx, 6, 8, 20, 16, PALETTE.crtMint);
  px(ctx, 9, 6, 14, 20, PALETTE.crtMint);

  ctx.globalAlpha = 0.88;
  // Concentric ripple arcs & wet highlights.
  px(ctx, 10, 10, 12, 1, PALETTE.steelLight);
  px(ctx, 8, 12, 2, 6, PALETTE.steelLight);
  px(ctx, 22, 12, 2, 6, PALETTE.steelLight);
  px(ctx, 10, 20, 12, 1, PALETTE.steelLight);

  px(ctx, 13, 13, 6, 1, PALETTE.paperWhite);
  px(ctx, 13, 17, 6, 1, PALETTE.steelLight);
  px(ctx, 6, 11, 2, 1, PALETTE.paperWhite);
  px(ctx, 23, 18, 2, 1, PALETTE.paperWhite);
  ctx.restore();
}

/**
 * Generates crisp 32x32 flush orthogonal department tile textures for every
 * theme in `ALL_DEPARTMENT_THEMES`, strictly locked to `PALETTE`.
 */
export function generateDepartmentTiles(scene: Phaser.Scene): void {
  for (const themeId of ALL_DEPARTMENT_THEMES) {
    const keys = getDepartmentTileKeys(themeId);

    createPixelTexture(scene, keys.floor, 32, 32, (ctx) => {
      drawFloorTile(ctx, themeId);
    });

    createPixelTexture(scene, keys.shelf, 32, 32, (ctx) => {
      drawShelfTile(ctx, themeId, false);
    });

    createPixelTexture(scene, keys.shelfAlt, 32, 32, (ctx) => {
      drawShelfTile(ctx, themeId, true);
    });

    createPixelTexture(scene, keys.wall, 32, 32, (ctx) => {
      drawWallTile(ctx, themeId);
    });

    createPixelTexture(scene, keys.clearing, 32, 32, (ctx) => {
      drawClearingTile(ctx, themeId);
    });

    createPixelTexture(scene, keys.ice, 32, 32, (ctx) => {
      drawIceTile(ctx);
    });

    createPixelTexture(scene, keys.sprinkler, 32, 32, (ctx) => {
      drawSprinklerTile(ctx);
    });
  }
}
