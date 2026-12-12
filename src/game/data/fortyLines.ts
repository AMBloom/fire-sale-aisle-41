/**
 * Original Bay Area / Hyphy-inspired PA intercom script bank for Forty.
 * Zero copyrighted lyrics or verbatim song quotes.
 */

const LEVEL_INTRO_LINES: Readonly<Record<number, readonly [string, string]>> = {
  1: [
    'Aisle check, Vallejo style! Brandon, my LEGAL-ADJACENT brother, grab that cart and dodge the sparks in Produce & Entry!',
    'Scoop stray cats with [SPACE] pspsps, watch those mystery free samples, and roll straight for the birthday cake!',
  ],
  2: [
    'Sprinkle the PA! Bakery & Rotisserie is toasting harder than a Friday sideshow—keep your wheels slick with [SHIFT] drift!',
    'Save the warehouse kitties, dodge any sketchy sample trays, and claim that frosted birthday cake before it melts!',
  ],
  3: [
    'Yee! Big screens sparking in Tech & TV Wall—good thing your LEGAL-ADJACENT hustle comes with zero warranty!',
    'Check your aisle directory, snag your list items, round up the strays, and coast straight to the cake!',
  ],
  4: [
    'Folded fleece catching heat in Apparel & Home! Ghost-ride that shopping cart through the cross-aisles!',
    'Free sample elders are posted up heavy—take the smart bites, rescue those cats, and protect the cake!',
  ],
  5: [
    'Paper towers and kibble bags popping off in Pet Supplies & Paper! Every stray cat in here is calling your name!',
    "Your LEGAL-ADJACENT resume says 'crisis logistics' now—hit [SPACE] pspsps and hustle to the birthday cake!",
  ],
  6: [
    'Frosty meat lockers vs. grease-wave flames in Butcher & Cold Storage—this warehouse is straight upside down!',
    'Keep the cart sideways, test those samples at your own liability, pack the cats, and save the cake!',
  ],
  7: [
    'AISLE 41 RED ALERT! Full complex meltdown—every alarm, every stray cat, and the big birthday cake on the line!',
    'Channel pure Bay Area horsepower, my LEGAL-ADJACENT legend! All cats aboard, zero waivers, straight to the cake!',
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
    `Warehouse PA live in ${deptLabel}! Brandon, keep that LEGAL-ADJACENT cart rolling past the smoke!`,
    'Call the stray cats with [SPACE], dodge the wild free samples, and secure that birthday cake!',
  ];
}

export const FORTY_FIRST_CAT_QUIPS: readonly string[] = [
  'Captain Save-a-Cat! Cart speed just jumped +12%!',
  'First tabby aboard! That shopping cart just shifted into Bay Bridge overdrive!',
  'One stray rescued and the front casters stopped squeaking—push that pace!',
  'Paws in the basket, legal waivers in the trash—extra cart hustle unlocked!',
];

export const FORTY_FULL_CART_QUIPS: readonly string[] = [
  'Three cats on deck! Ghost-ride that shopping cart straight to the cake!',
  "Full furry VIP section! Nobody's stopping this cart—floor it to the birthday cake!",
  'Three for three on stray rescues! Cut the cross-aisle and claim that cake, boss!',
  'Maximum cat capacity reached! Put forty-one miles an hour on those wheels to the cake!',
];

export const FORTY_RETRY_PEP_TALKS: readonly string[] = [
  'Run it back! Even a Bay Area legend needs a fresh cart and clean bearings!',
  "Shake off the soot, my LEGAL-ADJACENT friend—that cake isn't gonna rescue itself!",
  'New aisle layout, same iron will! Hit [SHIFT] to drift early and scoop them cats!',
  'PA system still hot, sneakers still mismatched—clock back in and beat the blaze!',
];

export const FORTY_PARALEGAL_JOKES: readonly string[] = [
  "HR asked what 'LEGAL-ADJACENT' means; I told 'em it means Brandon can drift around any clause!",
  "Technically it's not fire liability if you outrun the smoke before the receipt prints!",
  'Brandon once drafted a cat-rescue NDA on a sample napkin—binding in all forty-one aisles!',
  'No billable hours on warehouse fire drills, just pure overtime in mismatched kicks!',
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
