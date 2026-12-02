import { withBase } from '@/lib/data';

// Florida First Flush, the trial program's own artwork (from the designer, December 2026).
// The originals are large print files kept outside the repo; these are small web copies in
// public/brand. The banner's UF/IFAS logo and lettering were left out on purpose: IFAS web
// rules keep the logo once, top left in the header, and want titles as real text, not in
// pictures. So the program name is typed out in FirstFlushHero, and only the art is reused.

// web copies of the designer's icons that are in use (the other two are in the originals)
export type BrandIconName = 'dna-double-color' | 'dna-double-green' | 'dna-single-green' | 'dna-bloom-color';

// decorative only: screen readers skip it, the text next to it carries the meaning
export function BrandIcon({ name, className = '' }: { name: BrandIconName; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={withBase(`/brand/${name}.webp`)} alt="" aria-hidden="true" loading="lazy" decoding="async"
      className={`select-none ${className}`} />
  );
}

// the banner's own blue (sampled from the designer's file), darker on the left
const BANNER_BLUE = 'linear-gradient(90deg, #002156 0%, #003269 55%, #023c77 100%)';

// The home page's top: a strip like the designer's banner (program name typed out on the
// left, the art on the right), then the intro on white below it.
// notice: the announcement, right under the strip
export function FirstFlushHero({ children, notice }: { children: React.ReactNode; notice?: React.ReactNode }) {
  const art = withBase('/brand/first-flush-art.webp');
  return (
    <div className="border-b-4 border-uf-orange bg-white">
      <div className="relative overflow-hidden text-white" style={{ background: BANNER_BLUE }}>
        {/* wide screens: the art on the right; its left edge fades into the blue */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={art} alt="" aria-hidden="true" decoding="async"
          className="pointer-events-none absolute inset-y-0 right-0 hidden h-full w-[58%] select-none object-cover object-[65%_center] [mask-image:linear-gradient(to_right,transparent,#000_22%)] md:block" />
        <div className="relative mx-auto w-full max-w-6xl px-5 py-10 md:py-16">
          <p className="font-sans text-[0.8125rem] font-semibold uppercase tracking-[.05em] text-white/85">
            UF/IFAS trial program
          </p>
          <h1 className="mt-3 font-display text-5xl font-extrabold leading-[0.98] tracking-tight lg:text-7xl">
            <span className="text-uf-orange">Florida</span>
            <br />
            First Flush
          </h1>
        </div>
        {/* small screens: the art as a strip under the name */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={art} alt="" aria-hidden="true" decoding="async"
          className="pointer-events-none block h-32 w-full select-none object-cover object-[60%_center] sm:h-44 md:hidden" />
      </div>
      {notice}
      <div className="mx-auto w-full max-w-6xl px-5 pb-12 pt-8">{children}</div>
    </div>
  );
}
