import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cultivars, fmtDate, getCultivar, getEvaluations, latestMirroredImage, meta, takenOn } from '@/lib/data';
import { absoluteUrl, share } from '@/lib/share';
import CultivarDetail from '@/components/CultivarDetail';

type Params = { id: string };

// makes one page per cultivar
export function generateStaticParams(): Params[] {
  return cultivars.map((c) => ({ id: c.id }));
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { id } = await params;
  const c = getCultivar(id);
  if (!c) return {};
  const title = `${c.name} (${c.genus})`;
  const photo = latestMirroredImage(c);
  return {
    title,
    ...share({
      title,
      description: `Trial performance for ${c.name} (${c.genus}), supplied by ${c.supplier ?? 'an unrecorded supplier'}. ${c.evaluationCount} evaluations at the UF/IFAS Public Trial Gardens, Homestead, FL.`,
      path: `/trial-gardens/${c.id}/`,
      image: photo && { url: absoluteUrl(photo.local), alt: `${c.name} (${c.genus}), ${fmtDate(takenOn(photo))}` },
    }),
  };
}

export default async function CultivarPage({ params }: { params: Promise<Params> }) {
  const { id } = await params;
  const c = getCultivar(id);
  if (!c) notFound();

  const evals = getEvaluations(id);

  return <CultivarDetail c={c} evals={evals} meta={meta} />;
}
