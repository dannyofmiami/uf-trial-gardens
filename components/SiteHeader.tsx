'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

// The header from ifas.ufl.edu, as the IFAS web rules ask:
// - [ifas] the official UF|IFAS logo (white, orange line) top left, linking to ifas.ufl.edu, with
//   clear space around it; "University of Florida" links to ufl.edu top right
// - the menu in capitals in a bar of its own, then the unit's name, centered, under it
// - like ifas.ufl.edu, under 1200px wide (a smaller screen, or a zoomed-in browser) the menu
//   folds behind a MENU button and the logo shrinks
// The logo comes from trec.ifas.ufl.edu, the same file ifas.ufl.edu uses.
const LOGO = 'https://trec.ifas.ufl.edu/media/ifasufledu/white/style-assets/ifas-f6v3/images/IFAS-White-orange-line.svg';

export default function SiteHeader({ unit, nav }: { unit: string; nav: { href: string; label: string }[] }) {
  const [open, setOpen] = useState(false);
  const path = usePathname();
  useEffect(() => { setOpen(false); }, [path]);   // a link was followed: close the menu

  return (
    <header className="bg-uf-blue text-white">
      <div className="flex items-center justify-between gap-4 border-b border-[#4a63cb] px-5 pb-2.5 pt-5 min-[1200px]:px-[30px] min-[1200px]:pt-6">
        {/* [ifas] p-2 is the required clear space (half the height of the UF monogram) */}
        <a href="https://ifas.ufl.edu" className="-m-2 block shrink-0 p-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={LOGO} alt="UF Institute of Food and Agricultural Sciences" width={223} height={74}
            className="h-[52px] w-auto min-[1200px]:h-[74px]" />
        </a>
        <div className="flex items-center gap-6">
          <a href="https://ufl.edu" className="group hidden items-center gap-2 text-lg text-[#f4f6f6] min-[1200px]:flex">
            University of Florida
            <span aria-hidden className="text-uf-orange transition group-hover:translate-x-0.5">›</span>
          </a>
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-controls="site-menu"
            className="flex flex-col items-center gap-1 px-1 text-[0.75rem] font-semibold uppercase tracking-[.05em] min-[1200px]:hidden"
          >
            Menu
            <svg aria-hidden="true" viewBox="0 0 34 22" className="h-[22px] w-[34px]" fill="none" stroke="currentColor" strokeWidth={2}>
              {open ? <path d="M7 1l20 20M27 1L7 21" /> : <path d="M0 1h34M0 11h34M0 21h34" />}
            </svg>
          </button>
        </div>
      </div>

      <nav id="site-menu" aria-label="Primary"
        className={`${open ? 'block' : 'hidden'} border-b border-[#4a63cb] min-[1200px]:block`}>
        <ul className="mx-auto flex max-w-7xl flex-col px-5 py-2 min-[1200px]:flex-row min-[1200px]:justify-center min-[1200px]:gap-6 min-[1200px]:py-0">
          {nav.map((n) => {
            const here = n.href === '/' ? path === '/' : path?.startsWith(n.href);
            return (
              <li key={n.href}>
                <Link
                  href={n.href}
                  aria-current={here ? 'page' : undefined}
                  className={`block border-b-2 py-3 text-lg uppercase tracking-[.03em] hover:border-uf-orange min-[1200px]:px-2 min-[1200px]:pb-2 min-[1200px]:pt-3 ${
                    here ? 'border-uf-orange' : 'border-transparent'
                  }`}
                >
                  {n.label}
                </Link>
              </li>
            );
          })}
          <li className="min-[1200px]:hidden">
            <a href="https://ufl.edu" className="block py-3 text-lg uppercase tracking-[.03em]">University of Florida</a>
          </li>
        </ul>
      </nav>

      {/* the unit's name, centered under the menu like ifas.ufl.edu (a p: each page has its own h1) */}
      <Link href="/" className="block px-5 py-6 text-center min-[1200px]:py-5">
        <span className="block font-sans text-[1.75rem] font-semibold leading-tight sm:text-[2.25rem] min-[1200px]:text-[2.9rem]">
          {unit}
        </span>
      </Link>
    </header>
  );
}
