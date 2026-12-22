/**
 * Third-slot power-ups (#77, #110): ground pickups that fill one reusable slot, fired with E / F.
 * Pure data and slot rules; WarehouseScene applies the effects.
 */

export type PowerUpId = 'rotisserie_decoy' | 'mini_foam_spritz' | 'palette_invert';

export interface PowerUpSpec {
  readonly id: PowerUpId;
  readonly name: string;
  /** Fits the HUD cooldown row after `E: `. */
  readonly shortLabel: string;
  readonly cooldownSec: number;
  /** The first level whose floor drops this tool. */
  readonly firstLevel: number;
  /** Set false for cameo-only rewards that must never spawn on the floor. */
  readonly floorDrop?: boolean;
}

export const POWER_UPS: Readonly<Record<PowerUpId, PowerUpSpec>> = {
  rotisserie_decoy: {
    id: 'rotisserie_decoy',
    name: 'Rotisserie Decoy',
    shortLabel: 'DECOY',
    cooldownSec: 10,
    firstLevel: 2,
  },
  mini_foam_spritz: {
    id: 'mini_foam_spritz',
    name: 'Mini Foam Spritz',
    shortLabel: 'SPRITZ',
    cooldownSec: 10,
    firstLevel: 3,
  },
  palette_invert: {
    id: 'palette_invert',
    name: 'Palette Inverter',
    shortLabel: 'INVERT',
    cooldownSec: 1.5,
    firstLevel: 99,
    floorDrop: false,
  },
};

/** How long a dropped decoy keeps distracting elders and cats. */
export const DECOY_DURATION_SEC = 5;
/** Spritz cone: tiles ahead of the cart. */
export const SPRITZ_LENGTH_TILES = 3;

export interface PowerUpSlot {
  readonly tool: PowerUpId | null;
  /** Seconds until the tool can fire again; 0 means ready. */
  readonly cooldownSec: number;
}

export const EMPTY_SLOT: PowerUpSlot = { tool: null, cooldownSec: 0 };

/**
 * An empty slot takes the tool; a different tool replaces the held one and starts ready. Walking
 * over the tool already held does nothing, so that pickup stays on the floor (`taken: false`).
 */
export function pickUp(slot: PowerUpSlot, id: PowerUpId): { slot: PowerUpSlot; taken: boolean } {
  if (slot.tool === id) {
    return { slot, taken: false };
  }
  return { slot: { tool: id, cooldownSec: 0 }, taken: true };
}

export function canUse(slot: PowerUpSlot): boolean {
  return slot.tool !== null && slot.cooldownSec <= 0;
}

/** Fires the held tool and starts its cooldown. Unchanged if it can't fire. */
export function use(slot: PowerUpSlot): PowerUpSlot {
  if (!canUse(slot) || slot.tool === null) {
    return slot;
  }
  return { tool: slot.tool, cooldownSec: POWER_UPS[slot.tool].cooldownSec };
}

export function tickSlot(slot: PowerUpSlot, dtSec: number): PowerUpSlot {
  if (slot.cooldownSec <= 0 || !(dtSec > 0)) {
    return slot;
  }
  return { tool: slot.tool, cooldownSec: Math.max(0, slot.cooldownSec - dtSec) };
}

/** Pickups to scatter on a level: none on L1, a decoy from L2, a decoy and a spritz from L3. */
export function powerUpDropsForLevel(level: number): PowerUpId[] {
  return (Object.keys(POWER_UPS) as PowerUpId[]).filter(
    (id) => POWER_UPS[id].floorDrop !== false && level >= POWER_UPS[id].firstLevel,
  );
}
