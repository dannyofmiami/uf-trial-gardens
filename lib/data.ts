// data/trials.json, or data/trials.mock.json under `npm run dev:mock` (see next.config.mjs)
import raw from '@trial-data';

export type Scores = {
  heatResistance: number | null;
  uniformity: number | null;
  flowerPower: number | null;
  foliage: number | null;
};

export type TrialImage = {
  date: string;      // ISO date of the round this photo is for; a day with no round is a photo-only day
  takenOn?: string;  // the day it was taken, when the company had no shoot on the round's day
  sheet?: string;    // the spreadsheet tab it's listed on, when that isn't `date` (scripts/photo-dates.mjs)
  url: string;       // dropbox link, rewritten with raw=1
  source: string;    // original link from the sheet; import-photos matches on its filename
  local: string;     // /plants/<id>--<date>.webp once imported
  thumb?: string;    // small variant, same as local if nothing was resized
  mirrored: boolean;
};

export type Cultivar = {
  id: string;
  name: string;
  genus: string;
  supplier: string | null;
  flowerColor: string | null;
  year: number | null;
  images: TrialImage[];
  status: string;              // where it's planted
  lightExposure?: string;      // 'Full sun' | 'Partial Shade' -- not recorded yet
  currentAvg: number | null;
  latestEvaluation: string;
  evaluationCount: number;
  latestScores: Scores;
  awards?: string[];
  addedInAdmin?: boolean;      // a trial created in /admin (see lib/cultivar-edits.ts)
  diedOn?: string;             // first round the plant was found dead; from then on everything is N/A
  comments?: string | null;    // the researchers' comments on this trial, written in /admin
};

export type Evaluation = Scores & {
  cultivarId: string;
  date: string;
  avg: number | null;
  notes: string | null;
  weather: null | { highF: number; lowF: number; precipIn: number; uvIndex: number };
  // set by edits saved in /admin (lib/cultivar-edits.ts), never by the import
  photos?: string[];     // uploaded photo files, in order
  hidePhoto?: boolean;   // the spreadsheet's photo for this round taken out
  dead?: boolean;        // the plant was dead at this round ("dead" in the sheet, or marked in /admin)
};

export type Award = {
  id: string;
  name: string;
  basis: 'avg' | keyof Scores;
  premier: boolean;
  winnerScore: number | null;
  tied: number;
  winnerIds: string[];
  winnerId: string | null;
};

export type Sponsor = {
  credit: string;   // e.g. "Grown in soil from"
  name: string;
  url: string;
};

export type TrialData = {
  meta: {
    source: string;
    generatedAt: string;
    site: string;
    hardinessZone: string;
    cultivarCount: number;
    evaluationCount: number;
    mock?: boolean;   // true only in data/trials.mock.json
    sponsors: Sponsor[];
    dataQuality: {
      missingFlowerColor: number;
      missingImage: number;
      imagesHotlinked: number;
      imagesMirrored: number;
      perfectScoreShare: number | null;
      latestSnapshotAllPerfect: boolean;
      awardsUndecidedByTie: boolean;
      duplicateImageLinks: number;
      unscoredEvaluations: number;
      note: string | null;
    };
  };
  facets: { genera: string[]; suppliers: string[]; colors: string[]; dates: string[] };
  awards: Award[];
  cultivars: Cultivar[];
  evaluations: Evaluation[];
};

export const withBase = (path: string) => (process.env.NEXT_PUBLIC_BASE_PATH || '') + path;

const data = raw as unknown as TrialData;

export const meta = data.meta;
export const facets = data.facets;
export const awards = data.awards;
export const cultivars = data.cultivars;
export const evaluations = data.evaluations;

export const getCultivar = (id: string) => cultivars.find((c) => c.id === id);

// Spreadsheet trials have a page each; trials added in /admin share one page that reads the id.
export const trialHref = (c: Pick<Cultivar, 'id' | 'addedInAdmin'>) =>
  c.addedInAdmin ? `/trial-gardens/view/?id=${encodeURIComponent(c.id)}` : `/trial-gardens/${c.id}/`;

// most recent mirrored photo, for the hero/card image. oldest image first
export const latestMirroredImage = (c: Cultivar): TrialImage | undefined =>
  [...c.images].reverse().find((i) => i.mirrored);

export const imageForDate = (c: Cultivar, date: string): TrialImage | undefined =>
  c.images.find((i) => i.date === date);

// every photo of one round that can be shown, in order
export const imagesForDate = (c: Cultivar, date: string): TrialImage[] =>
  c.images.filter((i) => i.date === date && i.mirrored);

// the day a photo was taken, whose weather it's shown with
export const takenOn = (i: TrialImage) => i.takenOn ?? i.date;

// days with photos but no round: another shoot's photos, shown without scores
export const photoOnlyDates = (c: Cultivar, evals: Pick<Evaluation, 'date'>[]) => {
  const rounds = new Set(evals.map((e) => e.date));
  return [...new Set(c.images.filter((i) => i.mirrored && !rounds.has(i.date) && !isDeadOn(c, i.date)).map((i) => i.date))];
};

// Where to load a photo from. Normally the site's own copy; the browser-only admin demo
// keeps its uploads in this browser instead and registers them here (lib/admin-demo.ts).
const localPhotos = new Map<string, string>();
export const setLocalPhoto = (path: string, url: string) => { localPhotos.set(path, url); };
export const photoSrc = (path: string) => localPhotos.get(path) ?? withBase(path);

export const getEvaluations = (id: string) =>
  evaluations.filter((e) => e.cultivarId === id).sort((a, b) => b.date.localeCompare(a.date));

// A plant that dies stays dead: its first dead round and every later one count as dead.
export const firstDeadRound = (evals: Pick<Evaluation, 'date' | 'dead'>[]) =>
  evals.filter((e) => e.dead).map((e) => e.date).sort()[0];

// The rounds as the public sees them: from the death on, no scores and no average (N/A).
export function asShown(evals: Evaluation[]): Evaluation[] {
  const died = firstDeadRound(evals);
  if (!died) return evals;
  return evals.map((e) => (e.date >= died
    ? { ...e, dead: true, heatResistance: null, uniformity: null, flowerPower: null, foliage: null, avg: null }
    : e));
}

// photos to show for a round: none once the plant is dead
export const isDeadOn = (c: Pick<Cultivar, 'diedOn'>, date: string) => !!c.diedOn && date >= c.diedOn;

export const CATEGORIES = [
  { key: 'heatResistance', code: 'RES', label: 'Heat Resistance',
    blurb: 'Resistance to heat, humidity, rainfall, and environmental stress.' },
  { key: 'uniformity', code: 'UNF', label: 'Uniformity',
    blurb: 'Consistent growth habit, size, flowering, and appearance across the planting.' },
  { key: 'flowerPower', code: 'FLW', label: 'Flower Power',
    blurb: 'Flowering strength, abundance of blooms, and visual impact.' },
  { key: 'foliage', code: 'FOL', label: 'Foliage',
    blurb: 'Foliage color, cleanliness, durability, and overall leaf quality.' },
] as const;

export const SCALE = [
  { v: 5, label: 'Excellent', note: 'Outstanding' },
  { v: 4, label: 'Good', note: 'Nice display' },
  { v: 3, label: 'Fair', note: 'Average / moderate' },
  { v: 2, label: 'Poor', note: 'Below average' },
  { v: 1, label: 'Unacceptable', note: '' },
];

export const fmtDate = (iso: string) =>
  new Date(iso + 'T12:00:00').toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric',
  });
