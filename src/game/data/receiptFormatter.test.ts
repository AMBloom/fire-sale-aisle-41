import { describe, expect, it } from 'vitest';
import type { ReceiptTelemetry } from '../../state/store.ts';
import {
  BIRTHDAY_NOTE_LINES,
  RECEIPT_LEGAL_DISCLAIMER,
  buildThermalReceiptLines,
  computeExecutiveRank,
  formatShareableReceiptText,
  formatUsd,
  isBirthdayNoteUnlocked,
  type ReceiptFormatInput,
} from './receiptFormatter.ts';

function makeTelemetry(overrides: Partial<ReceiptTelemetry> = {}): ReceiptTelemetry {
  return {
    samplesSurvived: 3,
    footageDrifted: 142.5,
    elapsedSec: 185,
    fireDamageLiability: 0,
    totalCatsRescued: 4,
    retriesUsed: 1,
    levelsClearedInRun: 3,
    ...overrides,
  };
}

function makeInput(overrides: Partial<ReceiptFormatInput> = {}): ReceiptFormatInput {
  return {
    mode: 'cashout',
    level: 3,
    score: 4100,
    collectedItemIds: ['left_scissors', 'questionable_cheddar'],
    telemetry: makeTelemetry(),
    hasCompletedCampaign: false,
    ...overrides,
  };
}

describe('receiptFormatter', () => {
  describe('computeExecutiveRank', () => {
    it('awards Executive Flame-Walker on victory with >=12 cats and <=2 retries', () => {
      const rank = computeExecutiveRank(
        makeInput({
          mode: 'victory',
          level: 7,
          collectedItemIds: ['left_scissors'],
          telemetry: makeTelemetry({ totalCatsRescued: 12, retriesUsed: 2 }),
        }),
      );
      expect(rank).toBe('Executive Flame-Walker');
    });

    it('awards Executive Flame-Walker on victory with >=6 collected items and <=2 retries', () => {
      const rank = computeExecutiveRank(
        makeInput({
          mode: 'victory',
          level: 7,
          collectedItemIds: [
            'left_scissors',
            'beige_sauce',
            'legal_stamps',
            'laserdisc_2pack',
            'cocktail_umbrellas',
            'notary_ink',
          ],
          telemetry: makeTelemetry({ totalCatsRescued: 2, retriesUsed: 0 }),
        }),
      );
      expect(rank).toBe('Executive Flame-Walker');
    });

    it('falls back to Gold Star Survivor on victory when retries > 2 or thresholds unmet', () => {
      const tooManyRetries = computeExecutiveRank(
        makeInput({
          mode: 'victory',
          level: 7,
          telemetry: makeTelemetry({ totalCatsRescued: 15, retriesUsed: 3 }),
        }),
      );
      expect(tooManyRetries).toBe('Gold Star Survivor');

      const lowCounts = computeExecutiveRank(
        makeInput({
          mode: 'victory',
          level: 7,
          collectedItemIds: ['left_scissors'],
          telemetry: makeTelemetry({ totalCatsRescued: 6, retriesUsed: 0 }),
        }),
      );
      expect(lowCounts).toBe('Gold Star Survivor');
    });

    it('awards Supreme Cat Counsel on non-victory with >=6 cats rescued', () => {
      const rank = computeExecutiveRank(
        makeInput({
          mode: 'toasted',
          level: 5,
          cause: 'fire',
          telemetry: makeTelemetry({ totalCatsRescued: 6 }),
        }),
      );
      expect(rank).toBe('Supreme Cat Counsel');
    });

    it('awards Charred Clearance Legend on non-victory with <6 cats rescued', () => {
      const rank = computeExecutiveRank(
        makeInput({
          mode: 'cashout',
          level: 2,
          telemetry: makeTelemetry({ totalCatsRescued: 5 }),
        }),
      );
      expect(rank).toBe('Charred Clearance Legend');
    });
  });

  describe('isBirthdayNoteUnlocked', () => {
    it('unlocks on victory even when campaign flag was false', () => {
      expect(isBirthdayNoteUnlocked({ mode: 'victory', hasCompletedCampaign: false })).toBe(true);
    });

    it('unlocks on cashout/toasted if campaign was previously completed', () => {
      expect(isBirthdayNoteUnlocked({ mode: 'cashout', hasCompletedCampaign: true })).toBe(true);
      expect(isBirthdayNoteUnlocked({ mode: 'toasted', hasCompletedCampaign: true })).toBe(true);
    });

    it('stays locked before victory or campaign completion', () => {
      expect(isBirthdayNoteUnlocked({ mode: 'cashout', hasCompletedCampaign: false })).toBe(false);
      expect(isBirthdayNoteUnlocked({ mode: 'toasted', hasCompletedCampaign: false })).toBe(false);
    });

    it('provides warm celebratory birthday note lines from Andrew & Melinda', () => {
      const joined = BIRTHDAY_NOTE_LINES.join('\n');
      expect(joined).toContain('41ST BIRTHDAY');
      expect(joined).toContain('BRANDON');
      expect(joined).toContain('Andrew & Melinda');
    });
  });

  describe('buildThermalReceiptLines', () => {
    it('formats header, outcome banner, SKU prices, subtotal, telemetry, liability, and disclaimer', () => {
      const lines = buildThermalReceiptLines(
        makeInput({
          mode: 'victory',
          level: 7,
          score: 14141,
          collectedItemIds: ['left_scissors', 'mismatched_shoes'],
          telemetry: makeTelemetry({
            totalCatsRescued: 14,
            samplesSurvived: 7,
            footageDrifted: 312.34,
            retriesUsed: 1,
            fireDamageLiability: 0,
          }),
        }),
      );

      const texts = lines.map((line) => line.text);
      expect(texts).toContain('WHOLESALE CLUB #41 // AISLE 41');
      expect(texts).toContain('MEMBER: BRANDON — TITLE: PROBABLY PARALEGAL');
      expect(texts).toContain('STATUS: 41ST BIRTHDAY SURVIVOR!');

      expect(texts.some((line) => line.includes('LEFT-HAND SCISSORS X48') && line.includes('$18.99'))).toBe(
        true,
      );
      expect(texts.some((line) => line.includes('MISMATCHED SHOES X12') && line.includes('$47.50'))).toBe(
        true,
      );
      expect(
        texts.some((line) => line.includes('SUBTOTAL (OBSCURE BULK GOODS)') && line.includes('$66.49')),
      ).toBe(true);

      expect(texts).toContain('STRAY CATS SAVED x 14 ...... PRICELESS');
      expect(texts).toContain('FREE SAMPLES SURVIVED x 7 . $0.00 (AT WHAT COST?)');
      expect(texts).toContain('AISLE FOOTAGE DRIFTED ..... 312.3 FT');
      expect(texts).toContain('RETRIES USED .............. 1');
      expect(texts).toContain('EST. FIRE LIABILITY ....... $4,100,000.00');
      expect(texts).toContain('FINAL SCORE ............... 14141');
      expect(texts).toContain('EXECUTIVE MEMBER RANK: EXECUTIVE FLAME-WALKER');
      expect(texts).toContain(RECEIPT_LEGAL_DISCLAIMER);
    });

    it('handles empty collected items and higher custom fire liability cleanly', () => {
      const lines = buildThermalReceiptLines(
        makeInput({
          mode: 'toasted',
          level: 4,
          cause: 'cake_burned',
          score: 950,
          collectedItemIds: [],
          telemetry: makeTelemetry({
            totalCatsRescued: 2,
            fireDamageLiability: 7_250_000.5,
          }),
        }),
      );

      const texts = lines.map((line) => line.text);
      expect(texts).toContain('STATUS: TOASTED IN AISLE 4');
      expect(texts).toContain('SUBTOTAL (OBSCURE BULK GOODS): $0.00 (NO ITEMS SCANNED)');
      expect(texts).toContain('EST. FIRE LIABILITY ....... $7,250,000.50');
      expect(texts).toContain('EXECUTIVE MEMBER RANK: CHARRED CLEARANCE LEGEND');
    });

    it('formats cashout banner and clamps small non-zero liability to $4,100,000.00', () => {
      const lines = buildThermalReceiptLines(
        makeInput({
          mode: 'cashout',
          level: 2,
          telemetry: makeTelemetry({ fireDamageLiability: 500 }),
        }),
      );

      const texts = lines.map((line) => line.text);
      expect(texts).toContain('STATUS: CASHED OUT IN AISLE 2');
      expect(texts).toContain('EST. FIRE LIABILITY ....... $4,100,000.00');
      expect(formatUsd(4100000)).toBe('$4,100,000.00');
    });
  });

  describe('formatShareableReceiptText', () => {
    it('outputs compact shareable text containing title, status, score, rank, cats, items, and disclaimer', () => {
      const text = formatShareableReceiptText(
        makeInput({
          mode: 'victory',
          level: 7,
          score: 9999,
          collectedItemIds: ['left_scissors', 'birthday_candles_40'],
          telemetry: makeTelemetry({ totalCatsRescued: 12, retriesUsed: 1 }),
        }),
      );

      expect(text).toContain('FIRE SALE: AISLE 41');
      expect(text).toContain('STATUS: 41ST BIRTHDAY SURVIVOR!');
      expect(text).toContain('Executive Flame-Walker');
      expect(text).toContain('9999');
      expect(text).toContain('12');
      expect(text).toContain('2 ($35.40)');
      expect(text).toContain(RECEIPT_LEGAL_DISCLAIMER);
    });
  });
});
