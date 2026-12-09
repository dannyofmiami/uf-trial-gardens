'use client';

import { useLayoutEffect, useRef, useState } from 'react';

// Fits a label's genus and variety into their box, whatever their length:
// 1. the variety steps down from its largest size to `wrapAt` to stay on one line
// 2. then wraps, and if two lines are too tall both step down to their smallest (`min`)
// 3. safeguard for names nobody planned for: words may break anywhere and the text keeps
//    stepping down to `floor` - the label is flagged 'small' so the admin can check it
// 4. if even that doesn't fit, the box clips (it never spills onto the QR code or logo) and
//    the label is flagged 'clipped'
// Sizes are in points. Runs once the fonts are in, and again whenever the box changes size.
export type NameSizes = {
  genus: [max: number, min: number];
  variety: [max: number, wrapAt: number, min: number];
  floor: number;
};
export type FitStatus = 'pending' | 'ok' | 'small' | 'clipped';

export function useFitName(key: string, sizes: NameSizes, reserveIn = 0) {
  const box = useRef<HTMLDivElement>(null);
  const genus = useRef<HTMLSpanElement>(null);
  const variety = useRef<HTMLSpanElement>(null);
  const [fit, setFit] = useState({ genus: sizes.genus[0], variety: sizes.variety[0], wrap: false, breakWords: false });
  const [status, setStatus] = useState<FitStatus>('pending');

  useLayoutEffect(() => {
    let live = true, fontsIn = false, last = '';
    setStatus('pending');
    const run = () => {
      const b = box.current, g = genus.current, v = variety.current;
      if (!live || !fontsIn || !b || !g || !v || !b.clientWidth || !b.clientHeight) return;
      const dims = `${b.clientWidth}x${b.clientHeight}`;
      if (dims === last) return;
      last = dims;
      let gs = sizes.genus[0], vs = sizes.variety[0], wrap = false, breakWords = false;
      const apply = () => {
        g.style.fontSize = `${gs}pt`; v.style.fontSize = `${vs}pt`;
        v.style.whiteSpace = wrap ? 'normal' : 'nowrap';
        g.style.whiteSpace = breakWords ? 'normal' : 'nowrap';
        g.style.overflowWrap = v.style.overflowWrap = breakWords ? 'anywhere' : 'normal';
      };
      const W = b.clientWidth - 2, H = b.clientHeight - reserveIn * 96;
      const tooWide = () => g.scrollWidth > W || v.scrollWidth > W;
      const tooTall = () => g.offsetHeight + v.offsetHeight > H;
      const ratio = sizes.genus[0] / sizes.variety[0];
      const step = (min: number) => { vs -= 0.5; gs = Math.min(gs, Math.max(Math.min(sizes.genus[1], vs), vs * ratio)); if (vs < min) vs = min; apply(); };
      apply();
      while (g.scrollWidth > W && gs > sizes.genus[1]) { gs -= 0.5; apply(); }
      while (v.scrollWidth > W && vs > sizes.variety[1]) { vs -= 0.5; apply(); }
      if (v.scrollWidth > W) { wrap = true; apply(); }
      while ((tooTall() || tooWide()) && vs > sizes.variety[2]) step(sizes.variety[2]);
      let result: FitStatus = 'ok';
      if (tooTall() || tooWide()) {
        result = 'small';
        wrap = true; breakWords = true; apply();
        while ((tooTall() || tooWide()) && vs > sizes.floor) step(sizes.floor);
        if (tooTall() || tooWide()) result = 'clipped';
      }
      setFit({ genus: gs, variety: vs, wrap, breakWords });
      setStatus(result);
    };
    const watch = new ResizeObserver(run);
    if (box.current) watch.observe(box.current);
    document.fonts.ready.then(() => { fontsIn = true; run(); });
    return () => { live = false; watch.disconnect(); };
    // the sizes are constants per label type
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return { box, genus, variety, fit, status };
}
