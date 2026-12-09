import type { Metadata } from 'next';
import { share } from '@/lib/share';
import { withBase } from '@/lib/data';
import { PageHeader, Section } from '@/components/Ui';
import { INDUSTRY_PARTNERS, PLANT_SOURCES, type Participant } from '@/lib/partners';

export const metadata: Metadata = {
  title: 'Participants',
  ...share({
    title: 'Participants',
    description: 'The plant sources and industry partners taking part in the Florida First Flush trial.',
    path: '/partners/',
  }),
};

// Logos only, in two groups (the lists are in lib/partners.ts).

export default function Participants() {
  return (
    <>
      <PageHeader title="Participants" />
      <Section>
        <LogoGroup title="Plant Source" list={PLANT_SOURCES} />
        <LogoGroup title="Industry Partners" list={INDUSTRY_PARTNERS} />

        {/* required by UF policy 12-023 wherever companies are recognized */}
        <p className="mt-10 text-xs text-muted">
          Listing a company does not imply endorsement of the company, its products or its services
          by the University of Florida. Logos are trademarks of their respective owners.
        </p>
      </Section>
    </>
  );
}

function LogoGroup({ title, list }: { title: string; list: Participant[] }) {
  const id = `group-${title.toLowerCase().replace(/\W+/g, '-')}`;
  return (
    <section aria-labelledby={id} className="mt-12 first:mt-0">
      <h2 id={id} className="font-display text-2xl font-extrabold tracking-tight">{title}</h2>
      <ul className="mt-5 grid gap-4 sm:grid-cols-2">
        {list.map((p) => (
          <li key={p.name} className="flex h-44 items-center justify-center border border-line bg-white p-6">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={withBase(p.logo)} alt={`${p.name} logo`} loading="lazy"
              className="max-h-28 max-w-full object-contain sm:max-w-[360px]" />
          </li>
        ))}
      </ul>
    </section>
  );
}
