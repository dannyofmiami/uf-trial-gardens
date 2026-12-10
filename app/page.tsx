import Link from 'next/link';
import SiteBanner from '@/components/SiteBanner';
import { FirstFlushHero } from '@/components/Brand';

// Kept static on purpose: just the banner and intro. Homepage photos are to come.
export default function Home() {
  return (
    <>
      <FirstFlushHero notice={<SiteBanner />}>
        <p className="max-w-4xl font-display text-3xl font-extrabold leading-[1.08] tracking-tight sm:text-4xl">
          Independent performance data for plants that have to survive summer.
        </p>
        <p className="mt-4 max-w-[62ch] font-serif text-lg leading-relaxed text-muted">
          Plants grown in the ground, side by side, through Homestead&rsquo;s heat,
          humidity and rainfall, then scored on the same 1–5 scale and published without
          favoring any supplier or brand.
        </p>

        <div className="mt-8">
          <Link
            href="/trial-gardens/"
            className="bg-uf-blue px-6 py-3 font-semibold text-white hover:bg-uf-blue-dk"
          >
            Explore Trial Garden
          </Link>
        </div>
      </FirstFlushHero>
    </>
  );
}
