import type { Metadata } from 'next';
import { share } from '@/lib/share';
import { cultivars, facets, meta } from '@/lib/data';
import { PageHeader, Section } from '@/components/Ui';
import DatabaseBrowser from '@/components/DatabaseBrowser';

export const metadata: Metadata = {
  title: 'Trial Gardens Database',
  ...share({
    title: 'Trial Gardens Database',
    description:
      'Searchable, side-by-side performance data for ornamental cultivars trialed in the Florida First Flush trial garden at UF/IFAS TREC, Homestead, FL.',
    path: '/trial-gardens/',
  }),
};

export default function TrialGardens() {
  return (
    <>
      <PageHeader
        eyebrow={`University of Florida · ${meta.site}`}
        title="Trial Gardens Database"
        lede={`Searchable, side-by-side performance data for ${meta.cultivarCount} ornamental cultivars trialed in the ground in Homestead, Florida (USDA Hardiness Zone ${meta.hardinessZone}). Filter and sort below, then open any cultivar for its full rating history.`}
      />
      <Section>
        <div>
          <DatabaseBrowser
            cultivars={cultivars}
            genera={facets.genera}
            suppliers={facets.suppliers}
            colors={facets.colors}
          />
        </div>
      </Section>
    </>
  );
}
