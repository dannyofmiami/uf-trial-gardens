'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useFitName, type FitStatus } from '@/lib/fit-name';
import { withBase, type Cultivar } from '@/lib/data';
import { plantSource } from '@/lib/partners';

// The 4 x 5 in signage label that goes in the steel plate in the bed. The plate covers 1/2 in
// on every side, so everything sits in the 3 x 4 in window in the middle.
// - top left corner: the UF|IFAS logo, small (UF's 1/2 in print minimum for publications
//   doesn't apply to in-ground plant labels - the trial team's call, Dec 2026), then
//   "Florida First Flush - Trial Garden" as large as fits on one line and the center, in IBM
//   Plex Sans; top right corner: the bloom, as tall as that block
// - genus and variety centered in Plex italic, fitted to any length (lib/fit-name.ts)
// - the QR code (the trial's /q/ link), then the plant source's logo
//
// Safeguards, since names and logos can't all be checked by eye: every part has a fixed box it
// can't grow out of, the name fits itself (and is flagged if it had to go very small), a logo
// of any shape is contained in its box, and a missing logo falls back to the company's name.

// plate: what the steel plate covers on each side; the top has 5 mm more, from a test print
// on the SM6.0 (Dec 2026)
export const SIGNAGE = { width: 4, height: 5, plate: 0.5, plateTop: 0.5 + 5 / 25.4 } as const;   // inches
const LOGO_BOX = { h: 0.6, w: 2.2 } as const;                          // inches
const IFAS_W = 1.1, IFAS_H = IFAS_W * 92.3 / 278.4;                    // the logo file's shape
const TITLE_PT = 13.5;   // the largest it starts at; it steps down to fit beside the bloom

export type LabelStatus = { name: FitStatus; logo: 'ok' | 'missing' | 'none' };

export default function SignageLabel({ trial, qrSvg, onStatus }: {
  trial: Cultivar; qrSvg: string; onStatus?: (id: string, s: LabelStatus) => void;
}) {
  const { box: nameBox, genus: genusEl, variety: varietyEl, fit, status } =
    useFitName(`${trial.genus}|${trial.name}`, { genus: [18, 12], variety: [30, 20, 14], floor: 9 }, 0.14);
  const source = plantSource(trial.supplier);
  const [logo, setLogo] = useState<'pending' | 'ok' | 'missing'>('pending');
  const [logoSize, setLogoSize] = useState<{ h: number; w: number } | null>(null);
  const logoState = source ? logo : 'none';

  // safeguard: the title steps down if a font renders it wider than planned
  const title = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    let live = true;
    document.fonts.ready.then(() => {
      const t = title.current;
      if (!live || !t?.parentElement?.clientWidth) return;
      let pt = TITLE_PT;
      t.style.fontSize = `${pt}pt`;
      while (t.scrollWidth > t.parentElement.clientWidth && pt > 8) { pt -= 0.25; t.style.fontSize = `${pt}pt`; }
    });
    return () => { live = false; };
  }, []);

  useEffect(() => {
    if (status !== 'pending' && logoState !== 'pending') onStatus?.(trial.id, { name: status, logo: logoState });
  }, [status, logoState, trial.id, onStatus]);

  return (
    <article
      data-trial={trial.id}
      data-fit={status}
      aria-label={`Signage label for ${trial.name}`}
      className="signage-label relative overflow-hidden bg-white font-sans text-uf-blue"
      style={{ width: `${SIGNAGE.width}in`, height: `${SIGNAGE.height}in`, padding: `${SIGNAGE.plateTop}in ${SIGNAGE.plate}in ${SIGNAGE.plate}in` }}
    >
      {/* what shows through the plate */}
      <div data-window className="flex h-full w-full flex-col overflow-hidden px-[0.04in] py-[0.06in]">
        {/* the logo, title and center stacked in the top left corner, the bloom beside them in
            the top right, as tall as that block so the two line up (past the window's padding) */}
        <div className="-mx-[0.04in] -mt-[0.06in] flex shrink-0 items-stretch justify-between gap-[0.1in]">
          <div className="min-w-0 flex-1 overflow-hidden leading-[1.15]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={withBase('/brand/ifas-blue-orange-line.svg')} alt="UF Institute of Food and Agricultural Sciences"
              style={{ width: `${IFAS_W}in`, height: `${IFAS_H}in` }} />
            <p ref={title} className="mt-[0.06in] whitespace-nowrap font-bold" style={{ fontSize: `${TITLE_PT}pt` }}>Florida First Flush - Trial Garden</p>
            <p className="mt-[0.01in] whitespace-nowrap text-[8pt] font-medium text-[#1f2a44]">Tropical Research and Education Center</p>
          </div>
          {/* the text block alone sets the row's height; the bloom fills it, top to bottom */}
          <div className="relative shrink-0" style={{ width: '0.3in' }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={withBase('/brand/dna-bloom-color.webp')} alt="" className="absolute right-0 top-0 h-full w-auto max-w-none object-contain" />
          </div>
        </div>
        <div className="mt-[0.09in] h-[2px] shrink-0 bg-uf-orange" />

        <div ref={nameBox} data-name className="flex min-h-0 flex-1 flex-col items-center justify-center overflow-hidden px-[2px] py-[0.06in] text-center italic text-[#1f2a44]">
          <span ref={genusEl} className="block max-w-full leading-[1.1]"
            style={{ fontSize: `${fit.genus}pt`, whiteSpace: fit.breakWords ? 'normal' : 'nowrap', overflowWrap: fit.breakWords ? 'anywhere' : 'normal' }}>
            {trial.genus}
          </span>
          <span ref={varietyEl} className="block max-w-full font-semibold leading-[1.05]"
            style={{ fontSize: `${fit.variety}pt`, whiteSpace: fit.wrap ? 'normal' : 'nowrap', overflowWrap: fit.breakWords ? 'anywhere' : 'normal' }}>
            &lsquo;{trial.name}&rsquo;
          </span>
        </div>

        <span
          role="img"
          aria-label={`QR code for ${trial.name}`}
          className="mx-auto block shrink-0 [&>svg]:h-full [&>svg]:w-full"
          style={{ width: '1in', height: '1in' }}
          // drawn by the qrcode library from the trial's link, nothing typed by anyone
          dangerouslySetInnerHTML={{ __html: qrSvg }}
        />

        {/* the logo's box is fixed: whatever the file, it can't push anything else around */}
        <div className="mt-[0.08in] flex shrink-0 items-center justify-center overflow-hidden border-t border-[#d5d9e0] pt-[0.08in]"
          style={{ height: `${LOGO_BOX.h + 0.09}in` }}>
          {source && logo !== 'missing' ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={withBase(source.logo)}
              alt={`${source.name} logo`}
              onLoad={(e) => {
                const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
                if (!w || !h) { setLogo('missing'); return; }
                // about the same area whatever the shape: 0.32-0.6 in tall, at most 2.2 in wide
                const a = w / h;
                const lh = Math.min(LOGO_BOX.h, Math.max(0.32, Math.sqrt(0.8 / a)));
                setLogoSize({ h: Math.min(lh, LOGO_BOX.w / a), w: Math.min(lh * a, LOGO_BOX.w) });
                setLogo('ok');
              }}
              onError={() => setLogo('missing')}
              className="object-contain"
              style={logoSize
                ? { height: `${logoSize.h}in`, width: `${logoSize.w}in` }
                : { maxHeight: `${LOGO_BOX.h}in`, maxWidth: `${LOGO_BOX.w}in` }}
            />
          ) : trial.supplier ? (
            // no logo on file (or it didn't load): the company's name instead, on one line
            <span className="block max-w-full truncate text-[10pt] font-semibold not-italic text-[#1f2a44]" title={trial.supplier}>
              {trial.supplier}
            </span>
          ) : null}
        </div>
      </div>
    </article>
  );
}
