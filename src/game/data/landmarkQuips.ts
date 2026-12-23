import { LANDMARK_KEYS, type LandmarkId } from '../art/assetKeys.ts';

/**
 * Bump quips (#83): what floats up when Brandon's cart runs into a department's featured stand.
 * Lines cycle in order, one bump at a time, with a cooldown per landmark (systems/bumpQuips.ts).
 */
export const LANDMARK_QUIPS: Readonly<Record<LandmarkId, readonly string[]>> = {
  [LANDMARK_KEYS.produceAvocados]: ['Rock hard til Tuesday at 4pm.', 'Guac liability: unverified.'],
  [LANDMARK_KEYS.produceBananas]: ['40 lbs of bananas. Why not.', '40 Water approves.'],
  [LANDMARK_KEYS.produceArtichoke]: ['Organic Bay-side broccoli?', 'Count the leaves. Nope!'],
  [LANDMARK_KEYS.bakeryRotisserie]: ['$4.99 bird. Still spinning.', 'Loss leader. Gain legend.'],
  [LANDMARK_KEYS.bakeryCroissants]: ['36 croissants. Zero chill.', 'Butter content: classified.'],
  [LANDMARK_KEYS.techTvWall]: ['85 inches of pure slaps.', 'No returns after fire.'],
  [LANDMARK_KEYS.techCableJungle]: ['HDMI-to-vibes adapter.', 'Tangled since 2009.'],
  [LANDMARK_KEYS.apparelTables]: ['Refold that, rancher.', 'Kirkland couture, slightly warm.'],
  [LANDMARK_KEYS.apparelSweatshirts]: ['Bulk fleece. Peak comfort.', 'Fits all. Allegedly.'],
  [LANDMARK_KEYS.petTpMonolith]: ['2020 called. Wants its fort.', 'Highly flammable majesty.'],
  [LANDMARK_KEYS.petCatTree]: ['Cats prefer the empty box.', '4 stories, zero rent.'],
  [LANDMARK_KEYS.butcherFreezer]: ['Close it! Stay 40 Water cool.', 'Walk-in function zone.'],
  [LANDMARK_KEYS.butcherDeliSlicer]: ['Thin slice of kibble.', 'Farm-fresh cold cuts.'],
  [LANDMARK_KEYS.aisle41HotDog]: ['$1.50 forever. Yup!', 'Earl Stevens wine: aisle 42.'],
};
