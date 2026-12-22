import { describe, expect, it } from 'vitest';
import {
  computeFireAmbienceDb,
  DIALOGUE_BLIP_MIN_INTERVAL_MS,
  SfxEngine,
  shouldTriggerBlip,
  SPEAKER_BLIP_PITCH_HZ,
} from './sfx.ts';

describe('SfxEngine lazy initialization safety', () => {
  it('allows calling every method before init() without throwing and stays uninitialized', () => {
    const sfx = new SfxEngine();
    expect(sfx.isInitialized).toBe(false);

    expect(() => {
      sfx.playCartDrift();
      sfx.playPspsps();
      sfx.playCatRescue(1);
      sfx.playCatRescue(2);
      sfx.playCatRescue(3);
      sfx.playShoppingPickup();
      sfx.playSampleEffect('buff');
      sfx.playSampleEffect('nerf');
      sfx.playDialogueBlip('forty');
      sfx.playDialogueBlip('brandon');
      sfx.playDialogueBlip('elder');
      sfx.playLevelClear();
      sfx.playLevelFailed();
      sfx.playPaSquawk();
      sfx.playFoamSpritz();
      sfx.playDecoyDrop();
      sfx.playPaletteInvert();
      sfx.playTitleSpinFlourish();
      sfx.playForkliftBeep();
      sfx.playReceiptPrintTick();
      sfx.setFireProximity(0);
      sfx.setFireProximity(0.5);
      sfx.setFireProximity(1);
      sfx.silenceAmbience();
      sfx.dispose();
    }).not.toThrow();

    expect(sfx.isInitialized).toBe(false);
  });
});

describe('Dialogue blip helpers', () => {
  it('orders speaker pitches from warm low Forty to mid Brandon to bright Gladys', () => {
    expect(SPEAKER_BLIP_PITCH_HZ.forty).toBeLessThan(SPEAKER_BLIP_PITCH_HZ.brandon);
    expect(SPEAKER_BLIP_PITCH_HZ.brandon).toBeLessThan(SPEAKER_BLIP_PITCH_HZ.elder);
  });

  it('throttles dialogue blips to >= 45ms by default', () => {
    expect(DIALOGUE_BLIP_MIN_INTERVAL_MS).toBe(45);

    expect(shouldTriggerBlip(0, -Infinity)).toBe(true);
    expect(shouldTriggerBlip(44.9, 0)).toBe(false);
    expect(shouldTriggerBlip(45, 0)).toBe(true);
    expect(shouldTriggerBlip(120, 74)).toBe(true);
    expect(shouldTriggerBlip(118, 74)).toBe(false);
    expect(shouldTriggerBlip(10, 0, 10)).toBe(true);
    expect(shouldTriggerBlip(NaN, 0)).toBe(false);
    expect(shouldTriggerBlip(100, NaN)).toBe(false);
  });
});

describe('computeFireAmbienceDb', () => {
  it('returns null when urgency is non-finite or <= 0.1', () => {
    expect(computeFireAmbienceDb(0)).toBeNull();
    expect(computeFireAmbienceDb(-0.25)).toBeNull();
    expect(computeFireAmbienceDb(0.1)).toBeNull();
    expect(computeFireAmbienceDb(Number.NaN)).toBeNull();
    expect(computeFireAmbienceDb(Number.POSITIVE_INFINITY)).toBeNull();
    expect(computeFireAmbienceDb(Number.NEGATIVE_INFINITY)).toBeNull();
  });

  it('increases monotonically over (0.1, 1.0] and clamps cleanly at -22 dB for >= 1.0', () => {
    const samples = [0.11, 0.25, 0.4, 0.55, 0.75, 0.9, 1.0];
    const dbs = samples.map((u) => computeFireAmbienceDb(u));

    for (const db of dbs) {
      expect(db).not.toBeNull();
      expect(db!).toBeGreaterThan(-44);
      expect(db!).toBeLessThanOrEqual(-22);
    }

    for (let i = 1; i < dbs.length; i += 1) {
      expect(dbs[i]!).toBeGreaterThan(dbs[i - 1]!);
    }

    expect(computeFireAmbienceDb(1.0)).toBe(-22);
    expect(computeFireAmbienceDb(1.5)).toBe(-22);
    expect(computeFireAmbienceDb(10)).toBe(-22);
  });
});
