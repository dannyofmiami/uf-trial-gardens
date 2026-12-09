'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Cultivar } from '@/lib/data';
import type { FitStatus } from '@/lib/fit-name';
import type { LabelStatus } from '@/components/admin/SignageLabel';

// The 6 x 3/4 in production label: the pot stake a cultivar gets when it arrives, before it's
// planted. Landscape, QR code on the left, then the whole name on one line - the genus in
// italic, the variety in bold italic - as large as the stake allows.
//
// Fitting, for any length of name:
// 1. one line, stepping down from 30pt to 12pt
// 2. safeguard for names nobody planned for: two lines, words may break anywhere, stepping
//    down to 7pt - flagged 'small' so the admin can check it
// 3. if even that doesn't fit, the name's box clips (it never covers the QR code) - 'clipped'
export const PRODUCTION = { width: 6, height: 0.75, edge: 0.06 } as const;   // inches
const MAX = 30, MIN = 12, FLOOR = 7;

export default function ProductionLabel({ trial, qrSvg, onStatus }: {
  trial: Cultivar; qrSvg: string; onStatus?: (id: string, s: LabelStatus) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLParagraphElement>(null);
  const [fit, setFit] = useState({ size: MAX, wrap: false });
  const [status, setStatus] = useState<FitStatus>('pending');
  const qr = PRODUCTION.height - 2 * PRODUCTION.edge;

  useLayoutEffect(() => {
    let live = true, fontsIn = false, last = '';
    setStatus('pending');
    const run = () => {
      const b = box.current, l = line.current;
      if (!live || !fontsIn || !b || !l || !b.clientWidth || !b.clientHeight) return;
      const dims = `${b.clientWidth}x${b.clientHeight}`;
      if (dims === last) return;
      last = dims;
      let size = MAX, wrap = false;
      const apply = () => {
        l.style.fontSize = `${size}pt`;
        l.style.whiteSpace = wrap ? 'normal' : 'nowrap';
        l.style.overflowWrap = wrap ? 'anywhere' : 'normal';
      };
      // on one line, a little slack on the width: italic letters lean past their box (wrapped
      // text fills the full width by design)
      const W = () => b.clientWidth - (wrap ? 0 : 4), H = b.clientHeight;
      const tooBig = () => l.scrollWidth > W() || l.offsetHeight > H;
      apply();
      while (tooBig() && size > MIN) { size -= 0.5; apply(); }
      let result: FitStatus = 'ok';
      if (tooBig()) {
        result = 'small';
        wrap = true; apply();
        while (tooBig() && size > FLOOR) { size -= 0.5; apply(); }
        if (tooBig()) result = 'clipped';
      }
      setFit({ size, wrap });
      setStatus(result);
    };
    const watch = new ResizeObserver(run);
    if (box.current) watch.observe(box.current);
    document.fonts.ready.then(() => { fontsIn = true; run(); });
    return () => { live = false; watch.disconnect(); };
  }, [trial.genus, trial.name]);

  useEffect(() => {
    if (status !== 'pending') onStatus?.(trial.id, { name: status, logo: 'none' });
  }, [status, trial.id, onStatus]);

  return (
    <article
      data-trial={trial.id}
      data-fit={status}
      aria-label={`Production label for ${trial.name}`}
      className="production-label flex items-center overflow-hidden bg-white font-sans text-[#1f2a44]"
      style={{ width: `${PRODUCTION.width}in`, height: `${PRODUCTION.height}in`, padding: `${PRODUCTION.edge}in 0.12in ${PRODUCTION.edge}in ${PRODUCTION.edge}in` }}
    >
      <span
        role="img"
        aria-label={`QR code for ${trial.name}`}
        className="block shrink-0 [&>svg]:h-full [&>svg]:w-full"
        style={{ width: `${qr}in`, height: `${qr}in` }}
        // drawn by the qrcode library from the trial's link, nothing typed by anyone
        dangerouslySetInnerHTML={{ __html: qrSvg }}
      />
      {/* the name's box: fixed to the rest of the stake, and it clips rather than spill */}
      <div ref={box} data-name className="ml-[0.14in] flex h-full min-w-0 flex-1 items-center overflow-hidden">
        <p ref={line} className="max-w-full italic leading-[1.05]"
          style={{ fontSize: `${fit.size}pt`, whiteSpace: fit.wrap ? 'normal' : 'nowrap', overflowWrap: fit.wrap ? 'anywhere' : 'normal' }}>
          {trial.genus} <span className="font-semibold">&lsquo;{trial.name}&rsquo;</span>
        </p>
      </div>
    </article>
  );
}
