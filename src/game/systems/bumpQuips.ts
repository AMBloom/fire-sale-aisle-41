/** Seconds before the same landmark can quip again, so brushing a stand doesn't stack bubbles. */
export const BUMP_QUIP_COOLDOWN_SEC = 4.5;

/**
 * Cooldown per landmark for bump quips (#83), and which line comes next. Pure: the scene passes
 * its own clock in, so it works under test and stays deterministic.
 */
export class BumpQuipCooldown {
  private readonly lastFiredSec = new Map<string, number>();
  private readonly firedCount = new Map<string, number>();

  private readonly cooldownSec: number;

  constructor(cooldownSec: number = BUMP_QUIP_COOLDOWN_SEC) {
    this.cooldownSec = cooldownSec;
  }

  /**
   * The next line for `landmarkId` if its cooldown has run out (lines cycle in order), else null.
   * A landmark with no lines never fires.
   */
  tryFire(landmarkId: string, lines: readonly string[], nowSec: number): string | null {
    if (lines.length === 0) {
      return null;
    }
    const last = this.lastFiredSec.get(landmarkId);
    if (last !== undefined && nowSec - last < this.cooldownSec) {
      return null;
    }
    const count = this.firedCount.get(landmarkId) ?? 0;
    this.lastFiredSec.set(landmarkId, nowSec);
    this.firedCount.set(landmarkId, count + 1);
    return lines[count % lines.length];
  }

  /** Forgets every landmark, for a new level. */
  reset(): void {
    this.lastFiredSec.clear();
    this.firedCount.clear();
  }
}
