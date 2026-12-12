import { LANDMARK_KEYS, type LandmarkId } from '../art/assetKeys.ts';

/**
 * Bump quips (#83): what floats up when Brandon's cart runs into a department's featured stand.
 * Lines cycle in order, one bump at a time, with a cooldown per landmark (systems/bumpQuips.ts).
 *
 * Every line here is a placeholder. Keep them short: the bubble wraps at about 30 characters.
 * Once #82 lands, the giant artichoke needs an entry too.
 */
// TODO(Andrew): copy. Replace every line below; add or remove lines per landmark as you like.
export const LANDMARK_QUIPS: Readonly<Record<LandmarkId, readonly string[]>> = {
  [LANDMARK_KEYS.produceAvocados]: ['Ripe tomorrow. Always tomorrow.', 'Gently, these bruise.'],
  [LANDMARK_KEYS.produceBananas]: ['Bunch of bananas, bunch of trouble.'],
  // The artichoke (#82) is an inside joke for AI-generated content: Andrew's line to write.
  [LANDMARK_KEYS.produceArtichoke]: ['That artichoke is suspiciously large.'],
  [LANDMARK_KEYS.bakeryRotisserie]: ['$4.99 chicken. Loss leader. Gain bumper.'],
  [LANDMARK_KEYS.bakeryCroissants]: ['Thirty-six croissants. Zero regrets.'],
  [LANDMARK_KEYS.techTvWall]: ['Forty TVs, one cart-shaped smudge.'],
  [LANDMARK_KEYS.techCableJungle]: ['HDMI cables: still tangled.'],
  [LANDMARK_KEYS.apparelTables]: ['Somebody refold that.'],
  [LANDMARK_KEYS.apparelSweatshirts]: ['One size fits all. Allegedly.'],
  [LANDMARK_KEYS.petTpMonolith]: ['The monolith does not yield.'],
  [LANDMARK_KEYS.petCatTree]: ['Cat tree: unimpressed.'],
  [LANDMARK_KEYS.butcherFreezer]: ['Brr. Shut the door, Brandon.'],
  [LANDMARK_KEYS.butcherDeliSlicer]: ['Thin slice of liability.'],
  [LANDMARK_KEYS.aisle41HotDog]: ['$1.50 since forever.'],
};
