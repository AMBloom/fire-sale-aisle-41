/**
 * Original Bay Area / Vallejo / E-40 tribute PA intercom script bank for Forty.
 * Zero copyrighted lyrics or verbatim song quotes.
 */

const LEVEL_INTRO_LINES: Readonly<Record<number, readonly [string, string]>> = {
  1: [
    'Magazine Street live! Yup! Ambassador of the Bay on the mic—Brandon, my ASPIRING CAT FARMER, roll that cart through Produce & Entry!',
    'Broccoli steaming on its own? Nope! Scoop Cee-Lo, Andre & Tuxedo with [SPACE] pspsps, dodge sketchy samples, and hit the cake!',
  ],
  2: [
    'Sprinkle Me with flour, Vallejo! Bakery & Rotisserie is getting toasted—keep your casters sideways with [SHIFT] drift!',
    'Snag those strays, pass on the burnt crumbs (Nope!), and hustle straight for the birthday cake before the glaze melts!',
  ],
  3: [
    '40 Water checking the intercom! Big screens slapping in Tech & TV Wall—your cat-farming gig comes with zero warranties, Yup!',
    'Read the aisle directory, stack that bulk fetti on the list, round up the strays, and coast straight to the cake!',
  ],
  4: [
    'Sick Wid It energy in Apparel & Home! Folded fleece catching heat—tell me when to go and ghost-ride that cart!',
    'Sample elders holding down the function—grab the smart bites (Yup!), dodge the coupon trap (Nope!), and save the cake!',
  ],
  5: [
    'The Click would be proud! Paper towers and kibble popping off in Pet Supplies & Paper—every stray is hollering for their rancher!',
    'Skip the Earl Stevens wine-aisle detour for now, hit [SPACE] pspsps, and keep that cart sliding straight to the cake!',
  ],
  6: [
    'Frosty meat lockers vs. roaring grease waves in Butcher & Cold Storage—this whole warehouse function is sideways!',
    'Choices on the floor: burnt floor brisket? Nope! Rescued cats and 40 Water cool? Yup! Pack the squad and claim the cake!',
  ],
  7: [
    'AISLE 41 RED ALERT! Magazine Street alarms blaring—full complex meltdown with every stray cat and the big cake on the line!',
    'Channel the Ambassador of the Bay, my ASPIRING CAT FARMER legend! Tell me when to go—zero fences, straight to the cake!',
  ],
};

/**
 * Returns a concise 2-line PA intercom check-in tailored to Levels 1-7 and their department.
 */
export function getFortyLevelIntroLines(level: number, department: string): readonly string[] {
  const normalizedLevel = Number.isFinite(level) ? Math.trunc(level) : 1;
  const preset = LEVEL_INTRO_LINES[normalizedLevel];
  if (preset) {
    return preset;
  }

  const deptLabel = department.trim().length > 0 ? department.trim() : `Sector ${normalizedLevel}`;
  return [
    `Magazine Street PA live in ${deptLabel}! Brandon, keep that ASPIRING CAT FARMER cart sliding sideways past the smoke!`,
    'Call the stray cats with [SPACE], stay 40 Water cool on the samples, and secure that birthday cake!',
  ];
}

export const FORTY_FIRST_CAT_QUIPS: readonly string[] = [
  'Captain Save-a-Cat! Cart speed just jumped +12%—Yup!',
  'First stray aboard! That cart just kicked into Vallejo overdrive!',
  'Sick Wid It rescue! Casters stopped squeaking—stay sideways!',
  'One paw on deck! Tell me when to go—extra cart hustle unlocked!',
];

export const FORTY_FULL_CART_QUIPS: readonly string[] = [
  'Three cats on deck! Ghost-ride that cart straight to the cake—Yup!',
  'Full Click in the basket! Function moving heavy to the birthday cake!',
  'Captain Save-a-Cat cleared the board! Cut the cross-aisle and claim that cake!',
  'Cee-Lo, Andre & Tuxedo secure! Slide sideways at forty-one to the cake!',
];

export const FORTY_RETRY_PEP_TALKS: readonly string[] = [
  'Run it back! Even the Ambassador of the Bay needs fresh bearings and 40 Water!',
  'Burn out in the aisle? Nope! Shake the soot off, my ASPIRING CAT FARMER—round two!',
  'New Magazine Street layout, same Sick Wid It grit! Hit [SHIFT] drift early!',
  'Intercom hot, speakers slapping, kicks mismatched—clock back in and beat the blaze!',
];

export const FORTY_CAT_FARMER_JOKES: readonly string[] = [
  "HR asked about 'ASPIRING CAT FARMER'; told 'em free-range tabbies, Vallejo style—Yup!",
  "You can't herd The Click unless you drift a bulk cart sideways at full speed!",
  'Brandon mapped a feline pasture on an Earl Stevens napkin—good in all 41 aisles!',
  'Broccoli in the produce bin, fetti in the budget, overtime in mismatched kicks!',
];

/**
 * Deterministically selects a line from a Forty intercom bank, wrapping safely for any index.
 */
export function pickFortyLine(bank: readonly string[], index: number): string {
  if (bank.length === 0) {
    return '';
  }
  const safeInt = Number.isFinite(index) ? Math.trunc(index) : 0;
  const wrapped = ((safeInt % bank.length) + bank.length) % bank.length;
  return bank[wrapped] ?? '';
}
