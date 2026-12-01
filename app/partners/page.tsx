import type { Metadata } from 'next';
import { share } from '@/lib/share';
import Link from 'next/link';
import { cultivars, facets, withBase } from '@/lib/data';
import { PageHeader, Section } from '@/components/Ui';

export const metadata: Metadata = {
  title: 'Industry Partners',
  ...share({
    title: 'Industry Partners',
    description:
      'The breeders, suppliers, and plant sources behind the UF public trial.',
    path: '/partners/',
  }),
};

// logos the companies supplied for the trial (December 2026), trimmed and shrunk to WebP.
// Selecta's still comes from its own site. UF policy 12-023: company logos only on an inner
// page like this one, static, with the no-endorsement line at the bottom.
const LOGOS: [match: RegExp, src: string][] = [
  [/^ball/, '/partners/ballfloral.webp'], // BallFloral, Ball FloraPlant(s)
  [/^benary/, '/partners/benary.webp'],
  [/^danziger/, '/partners/danziger.webp'],
  [/^dummen/, '/partners/dummen-orange.webp'],
  [/^panamerican/, '/partners/panamerican.webp'],
  [/^selecta/, '/partners/selecta.svg'],
];
// the spreadsheet spells companies a few ways ("Dümmen Orange", "Dummen Orange", "PanAmerican Seed")
const logoFor = (name: string) => {
  const key = name.normalize('NFD').replace(/[^a-z]/gi, '').toLowerCase();
  return LOGOS.find(([m]) => m.test(key))?.[1];
};

export default function Partners() {
  const bySupplier = facets.suppliers
    .map((s) => {
      const entries = cultivars.filter((c) => c.supplier === s);
      const scored = entries.filter((c) => c.currentAvg !== null);
      const avg = scored.length
        ? scored.reduce((sum, c) => sum + (c.currentAvg ?? 0), 0) / scored.length
        : null;
      const genera = [...new Set(entries.map((c) => c.genus))].sort();
      return { name: s, count: entries.length, avg, genera };
    })
    .sort((a, b) => b.count - a.count);

  return (
    <>
      <PageHeader
        eyebrow="Our network"
        title="Industry Partners"
        lede="The breeders and suppliers whose entries make up the current trial, with what each contributed this season."
      />
      <Section>
        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          {bySupplier.map((s) => (
            <div key={s.name} className="border border-line bg-white p-5">
              <div className="flex h-14 items-center">
                {logoFor(s.name) ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={withBase(logoFor(s.name)!)}
                    alt={`${s.name} logo`}
                    className="max-h-14 max-w-[180px] object-contain"
                    loading="lazy"
                  />
                ) : (
                  <span className="font-sans text-[0.8125rem] uppercase tracking-[.05em] text-muted">{s.name}</span>
                )}
              </div>
              <div className="mt-4 flex items-baseline justify-between gap-3">
                <h2 className="font-display text-lg font-bold">{s.name}</h2>
                <span className="bg-uf-blue px-3 py-1 text-xs font-semibold text-white">
                  {s.count} {s.count === 1 ? 'entry' : 'entries'}
                </span>
              </div>
              <p className="mt-2 text-sm text-muted">
                Average AVG across entries: <strong className="text-ink tabular-nums">{s.avg?.toFixed(2) ?? '—'}</strong>
              </p>
              <p className="mt-3 text-sm text-muted leading-relaxed">
                <span className="font-medium text-ink">Genera:</span> {s.genera.join(', ')}
              </p>
            </div>
          ))}
        </div>

        <p className="mt-8 text-sm text-muted">
          Browse every entry in the{' '}
          <Link href="/trial-gardens/" className="font-semibold text-uf-blue underline underline-offset-4">
            Trial Gardens Database
          </Link>.
        </p>
        <p className="mt-4 text-xs text-muted">
          Companies are listed because they supplied plants to the trial. This does not imply
          endorsement of the company, its products or its services by the University of Florida.
          Logos are trademarks of their respective owners.
        </p>
      </Section>
    </>
  );
}
