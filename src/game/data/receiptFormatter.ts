import type { ReceiptTelemetry } from '../../state/store.ts';
import { getShoppingItemById } from './shoppingList.ts';
import type { EndSceneMode, LevelFailCause, ShoppingListItem } from './types.ts';

export type ExecutiveRank =
  'Charred Clearance Legend' | 'Gold Star Survivor' | 'Supreme Cat Rancher' | 'Executive Flame-Walker';

export interface ReceiptFormatInput {
  readonly mode: EndSceneMode;
  readonly level: number;
  readonly cause?: LevelFailCause;
  readonly score: number;
  readonly collectedItemIds: readonly string[];
  readonly telemetry: ReceiptTelemetry;
  readonly hasCompletedCampaign: boolean;
}

export interface ThermalReceiptLine {
  readonly text: string;
  readonly style: 'header' | 'banner' | 'item' | 'total' | 'disclaimer' | 'divider';
}

export const RECEIPT_LEGAL_DISCLAIMER =
  'NOT CERTIFIED FARMING ADVICE. NO CAT-RANCH LIABILITY ACCEPTED IN AISLE 41.';

export const BIRTHDAY_NOTE_LINES: readonly string[] = [
  'HAPPY 41ST BIRTHDAY, BRANDON!',
  '',
  'You survived 41 flaming warehouse aisles, rescued every stray cat in sight, and proved beyond a shadow of a doubt that feline ranching is your true calling.',
  '',
  'May your year ahead have zero burning birthday cakes, plenty of good bulk snacks, and smooth cart drifts.',
  '',
  'With love & questionable bulk deals,',
  '— Andrew & Melinda',
] as const;

export const RECEIPT_LINE_WIDTH = 44;

/** The paper's printable height in px, and the tightest line spacing it squeezes to (EndScene). */
export const RECEIPT_BODY_H = 408;
export const RECEIPT_MIN_LINE_STEP = 11;
const DEFAULT_FIRE_LIABILITY_USD = 4_100_000;

function formatWithCommas(integerPart: string): string {
  return integerPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/**
 * Deterministically formats a non-negative dollar amount as `$X,XXX.XX`.
 */
export function formatUsd(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  const fixed = safe.toFixed(2);
  const [intPart, decPart] = fixed.split('.');
  return `$${formatWithCommas(intPart ?? '0')}.${decPart ?? '00'}`;
}

function formatDottedRow(left: string, right: string, width: number = RECEIPT_LINE_WIDTH): string {
  const minDots = 2;
  const availableLeft = Math.max(1, width - right.length - minDots - 2);
  const trimmedLeft =
    left.length > availableLeft ? `${left.slice(0, Math.max(1, availableLeft - 1))}…` : left;
  const dotCount = Math.max(minDots, width - trimmedLeft.length - right.length - 2);
  return `${trimmedLeft} ${'.'.repeat(dotCount)} ${right}`;
}

function resolveCollectedItems(collectedItemIds: readonly string[]): ShoppingListItem[] {
  const seen = new Set<string>();
  const items: ShoppingListItem[] = [];
  for (const id of collectedItemIds) {
    if (seen.has(id)) {
      continue;
    }
    const item = getShoppingItemById(id);
    if (item) {
      seen.add(id);
      items.push(item);
    }
  }
  return items;
}

function formatStatusBanner(mode: EndSceneMode, level: number): string {
  switch (mode) {
    case 'victory':
      return 'STATUS: 41ST BIRTHDAY SURVIVOR!';
    case 'toasted':
      return `STATUS: TOASTED IN AISLE ${level}`;
    case 'cashout':
      return `STATUS: CASHED OUT IN AISLE ${level}`;
  }
}

function formatFailCauseLine(cause: LevelFailCause | undefined): string | null {
  switch (cause) {
    case 'cake_burned':
      return 'INCIDENT: BIRTHDAY CAKE INCINERATED';
    case 'forklift':
      return 'INCIDENT: ROGUE FORKLIFT COLLISION';
    case 'fire':
      return 'INCIDENT: AISLE FIRE ENCOUNTER';
    default:
      return null;
  }
}

/**
 * Computes Brandon's comedic Executive Member Rank from run outcome and telemetry.
 */
export function computeExecutiveRank(input: ReceiptFormatInput): ExecutiveRank {
  if (
    input.mode === 'victory' &&
    (input.telemetry.totalCatsRescued >= 12 || input.collectedItemIds.length >= 6) &&
    input.telemetry.retriesUsed <= 2
  ) {
    return 'Executive Flame-Walker';
  }
  if (input.mode === 'victory') {
    return 'Gold Star Survivor';
  }
  if (input.telemetry.totalCatsRescued >= 6) {
    return 'Supreme Cat Rancher';
  }
  return 'Charred Clearance Legend';
}

/**
 * Returns true once Brandon has beaten the campaign or finished with a victory.
 */
export function isBirthdayNoteUnlocked(
  input: Pick<ReceiptFormatInput, 'mode' | 'hasCompletedCampaign'>,
): boolean {
  return input.mode === 'victory' || input.hasCompletedCampaign;
}

/**
 * Builds stylized thermal receipt lines for `EndScene`'s rolling printer reveal.
 */
/**
 * Splits text into lines of at most `width` characters, breaking at spaces where it can and mid-word
 * only when a single word is longer than the line.
 */
function wrapToWidth(text: string, width: number): string[] {
  if (text.length <= width) {
    return [text];
  }
  const out: string[] = [];
  let current = '';
  for (const word of text.split(' ')) {
    let rest = word;
    while (rest.length > width) {
      if (current !== '') {
        out.push(current);
        current = '';
      }
      out.push(rest.slice(0, width));
      rest = rest.slice(width);
    }
    if (current === '') {
      current = rest;
    } else if (current.length + 1 + rest.length <= width) {
      current = `${current} ${rest}`;
    } else {
      out.push(current);
      current = rest;
    }
  }
  if (current !== '') {
    out.push(current);
  }
  return out;
}

/**
 * Builds the on-screen thermal receipt. Every returned line is at most `lineWidth` characters:
 * dividers and dotted rows are sized to it, and any longer line is wrapped onto extra lines with the
 * same style. EndScene passes the width that fits its paper; the default keeps the classic 44.
 */
export function buildThermalReceiptLines(
  input: ReceiptFormatInput,
  lineWidth: number = RECEIPT_LINE_WIDTH,
): readonly ThermalReceiptLine[] {
  const width = Math.max(1, Math.floor(lineWidth));
  const rank = computeExecutiveRank(input);
  const items = resolveCollectedItems(input.collectedItemIds);
  const divider = '-'.repeat(width);
  const doubleDivider = '='.repeat(width);

  const lines: ThermalReceiptLine[] = [
    { text: 'WHOLESALE CLUB #41 // AISLE 41', style: 'header' },
    { text: 'MEMBER: BRANDON — TITLE: ASPIRING CAT FARMER', style: 'header' },
    { text: doubleDivider, style: 'divider' },
    { text: formatStatusBanner(input.mode, input.level), style: 'banner' },
  ];

  const causeLine = input.mode === 'toasted' ? formatFailCauseLine(input.cause) : null;
  if (causeLine) {
    lines.push({ text: causeLine, style: 'banner' });
  }

  lines.push({ text: divider, style: 'divider' });

  if (items.length === 0) {
    lines.push({
      text: 'SUBTOTAL (OBSCURE BULK GOODS): $0.00 (NO ITEMS SCANNED)',
      style: 'total',
    });
  } else {
    let subtotal = 0;
    for (const item of items) {
      subtotal += item.priceUsd;
      lines.push({
        text: formatDottedRow(item.shortLabel.toUpperCase(), formatUsd(item.priceUsd), width),
        style: 'item',
      });
    }
    lines.push({
      text: formatDottedRow('SUBTOTAL (OBSCURE BULK GOODS)', formatUsd(subtotal), width),
      style: 'total',
    });
  }

  lines.push({ text: divider, style: 'divider' });

  const liabilityAmount =
    input.telemetry.fireDamageLiability === 0
      ? DEFAULT_FIRE_LIABILITY_USD
      : Math.max(DEFAULT_FIRE_LIABILITY_USD, input.telemetry.fireDamageLiability);

  lines.push({
    text: `STRAY CATS SAVED x ${input.telemetry.totalCatsRescued} ...... PRICELESS`,
    style: 'item',
  });
  lines.push({
    text: `FREE SAMPLES SURVIVED x ${input.telemetry.samplesSurvived} . $0.00 (AT WHAT COST?)`,
    style: 'item',
  });
  lines.push({
    text: `AISLE FOOTAGE DRIFTED ..... ${input.telemetry.footageDrifted.toFixed(1)} FT`,
    style: 'item',
  });
  lines.push({
    text: `RETRIES USED .............. ${input.telemetry.retriesUsed}`,
    style: 'item',
  });
  lines.push({
    text: `EST. FIRE LIABILITY ....... ${formatUsd(liabilityAmount)}`,
    style: 'item',
  });
  lines.push({
    text: `FINAL SCORE ............... ${input.score}`,
    style: 'total',
  });

  lines.push({ text: doubleDivider, style: 'divider' });
  lines.push({
    text: `EXECUTIVE MEMBER RANK: ${rank.toUpperCase()}`,
    style: 'total',
  });
  lines.push({ text: divider, style: 'divider' });
  lines.push({ text: RECEIPT_LEGAL_DISCLAIMER, style: 'disclaimer' });

  return lines.flatMap((line) => wrapToWidth(line.text, width).map((text) => ({ text, style: line.style })));
}

/**
 * Generates a compact group-chat-friendly ASCII/emoji receipt summary.
 */
export function formatShareableReceiptText(input: ReceiptFormatInput): string {
  const rank = computeExecutiveRank(input);
  const items = resolveCollectedItems(input.collectedItemIds);
  const subtotal = items.reduce((sum, item) => sum + item.priceUsd, 0);
  const status = formatStatusBanner(input.mode, input.level);

  return [
    '🧾🔥 FIRE SALE: AISLE 41 — MEMBER RECEIPT 🔥🧾',
    status,
    `🏆 Rank: ${rank}`,
    `⭐ Score: ${input.score}`,
    `🐱 Stray Cats Saved: ${input.telemetry.totalCatsRescued} (PRICELESS)`,
    `🛒 Bulk Items Scanned: ${items.length} (${formatUsd(subtotal)})`,
    `🧀 Samples Survived: ${input.telemetry.samplesSurvived} | 💨 Drifted: ${input.telemetry.footageDrifted.toFixed(1)} ft`,
    `⚖️ ${RECEIPT_LEGAL_DISCLAIMER}`,
  ].join('\n');
}
