// The companies on the Participants page, and which logo goes with a trial's supplier
// (used on the signage labels). Logo files are in public/partners, trimmed and saved as WebP.

export type Participant = { name: string; logo: string; match?: RegExp };

// `match` is tested against the supplier name as typed in the spreadsheet, lowercased with
// accents and anything that isn't a letter removed ("Dümmen Orange" -> "dummenorange").
export const PLANT_SOURCES: Participant[] = [
  { name: 'Ball FloraPlant', logo: '/partners/ballfloral.webp', match: /^ball/ },   // BallFloral, Ball FloraPlant(s)
  { name: 'Benary', logo: '/partners/benary.webp', match: /^benary/ },
  { name: 'Danziger', logo: '/partners/danziger.webp', match: /^danziger/ },
  { name: 'Dümmen Orange', logo: '/partners/dummen-orange.webp', match: /^dummen/ },
  { name: 'PanAmerican Seed', logo: '/partners/panamerican.webp', match: /^panamerican/ },
  { name: 'Proven Winners', logo: '/partners/proven-winners.webp', match: /^provenwinner/ },
  { name: 'Selecta', logo: '/partners/selecta.svg', match: /^selecta/ },
];

export const INDUSTRY_PARTNERS: Participant[] = [
  { name: 'Amerigrow-McGill', logo: '/partners/amerigrow-mcgill.webp' },
  { name: "Harrell's", logo: '/partners/harrells.webp' },
];

const key = (s: string) => s.normalize('NFD').toLowerCase().replace(/[^a-z]/g, '');

/** The plant source behind a supplier name from the trial data, if we have its logo. */
export function plantSource(supplier: string | null | undefined): Participant | null {
  if (!supplier) return null;
  const k = key(supplier);
  return PLANT_SOURCES.find((p) => p.match?.test(k)) ?? null;
}
