'use client';

import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import QRCode from 'qrcode';
import { cultivars as built, type Cultivar } from '@/lib/data';
import { allCultivars, useCultivarEdits } from '@/lib/cultivar-edits';
import { qrLink } from '@/lib/qr';
import { inputClass } from '@/components/admin/shared';

// Printable plant labels. Each QR holds the trial's link (/q/?t=<trial id>). The trial id is
// unique per cultivar, year, light exposure and planting type, so one label = one bed.
// Scanning it opens the public page, or this admin's editor on a signed-in device.

const planting = (s: string) => (s === 'In Basket' ? 'In-basket' : 'In-ground');
const details = (c: Cultivar) => [c.year, planting(c.status), c.lightExposure].filter(Boolean).join(' · ');

export default function QrLabels() {
  const edits = useCultivarEdits();
  const all = useMemo(() => allCultivars(built, edits), [edits]);
  const years = useMemo(() => [...new Set(all.map((c) => c.year).filter(Boolean))].sort().reverse() as number[], [all]);
  const [query, setQuery] = useState('');
  const [year, setYear] = useState('');
  const [plantingType, setPlantingType] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [svgs, setSvgs] = useState<Record<string, string>>({});

  const needle = query.trim().toLowerCase();
  const shown = all.filter((c) =>
    (!year || String(c.year) === year)
    && (!plantingType || c.status === plantingType)
    && (!needle || `${c.name} ${c.genus} ${c.supplier ?? ''}`.toLowerCase().includes(needle)));
  const chosen = all.filter((c) => picked.has(c.id));

  // draw the QR codes for the chosen trials (each once)
  const missing = chosen.filter((c) => !svgs[c.id]).map((c) => c.id).join(' ');
  useEffect(() => {
    if (!missing) return;
    let cancelled = false;
    Promise.all(missing.split(' ').map(async (id) =>
      [id, await QRCode.toString(qrLink(id), { type: 'svg', margin: 0, errorCorrectionLevel: 'M' })] as const))
      .then((made) => { if (!cancelled) setSvgs((s) => ({ ...s, ...Object.fromEntries(made) })); });
    return () => { cancelled = true; };
  }, [missing]);

  const toggle = (id: string) => setPicked((p) => {
    const next = new Set(p);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const print = () => {
    document.body.classList.add('qr-printing');
    addEventListener('afterprint', () => document.body.classList.remove('qr-printing'), { once: true });
    window.print();
  };
  const ready = chosen.length > 0 && chosen.every((c) => svgs[c.id]);

  return (
    <div className="grid gap-8 lg:grid-cols-[20rem_minmax(0,1fr)]">
      <section aria-labelledby="qr-pick" className="border border-line bg-white p-4 lg:self-start">
        <h2 id="qr-pick" className="font-display text-lg font-bold">Pick trials</h2>
        <p className="mt-1 text-sm text-muted">
          One label per trial. Scanning it opens the trial&rsquo;s public page, or its editor on a
          phone that&rsquo;s signed in here with &ldquo;Keep me signed in&rdquo;.
        </p>
        <div className="mt-4 space-y-3">
          <input type="search" aria-label="Find trials to label" placeholder="Name, genus, or supplier"
            value={query} onChange={(e) => setQuery(e.target.value)} className={inputClass} />
          <div className="grid grid-cols-2 gap-2">
            <select aria-label="Labels for year" value={year} onChange={(e) => setYear(e.target.value)} className={inputClass}>
              <option value="">All years</option>
              {years.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
            <select aria-label="Labels for planting type" value={plantingType} onChange={(e) => setPlantingType(e.target.value)} className={inputClass}>
              <option value="">All plantings</option>
              <option value="In Ground">In-ground</option>
              <option value="In Basket">In-basket</option>
            </select>
          </div>
          <div className="flex gap-4 text-sm font-semibold">
            <button type="button" className="text-uf-blue underline underline-offset-4"
              onClick={() => setPicked((p) => new Set([...p, ...shown.map((c) => c.id)]))}>
              Select all shown ({shown.length})
            </button>
            <button type="button" className="text-uf-blue underline underline-offset-4 disabled:opacity-40"
              disabled={!picked.size} onClick={() => setPicked(new Set())}>
              Clear
            </button>
          </div>
        </div>
        <ul className="mt-3 max-h-[50vh] overflow-y-auto border-t border-line">
          {shown.map((c) => (
            <li key={c.id}>
              <label className="flex cursor-pointer items-center gap-3 border-b border-line px-1 py-2 text-sm hover:bg-ground">
                <input type="checkbox" checked={picked.has(c.id)} onChange={() => toggle(c.id)} className="h-4 w-4 shrink-0" />
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{c.name}</span>
                  <span className="block truncate text-xs text-muted">{c.genus} · {details(c)}</span>
                </span>
              </label>
            </li>
          ))}
          {shown.length === 0 && <li className="p-3 text-sm text-muted">No trials match.</li>}
        </ul>
      </section>

      <section aria-labelledby="qr-sheet">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="qr-sheet" className="font-display text-lg font-bold">
            {chosen.length ? `${chosen.length} label${chosen.length === 1 ? '' : 's'}` : 'Labels'}
          </h2>
          <button type="button" onClick={print} disabled={!ready}
            className="bg-uf-blue px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-40">
            Print labels
          </button>
        </div>
        {chosen.length === 0 ? (
          <p className="mt-3 border border-dashed border-line p-6 text-sm text-muted">Pick trials on the left to see their labels here.</p>
        ) : (
          <div className="mt-3 border border-line bg-white p-4">
            <LabelSheet trials={chosen} svgs={svgs} />
          </div>
        )}
      </section>

      {/* what gets printed: only the labels, nothing else from the page (globals.css) */}
      {ready && createPortal(
        <div id="qr-print" className="hidden"><LabelSheet trials={chosen} svgs={svgs} /></div>,
        document.body,
      )}
    </div>
  );
}

function LabelSheet({ trials, svgs }: { trials: Cultivar[]; svgs: Record<string, string> }) {
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-3 print:grid-cols-3 print:gap-[0.15in]">
      {trials.map((c) => (
        <li key={c.id} data-trial={c.id} className="flex items-center gap-3 border border-line p-3 [break-inside:avoid] print:border-black">
          <span
            role="img"
            aria-label={`QR code for ${c.name}`}
            className="block h-24 w-24 shrink-0 [&>svg]:h-full [&>svg]:w-full"
            // drawn by the qrcode library from the trial's link, nothing typed by anyone
            dangerouslySetInnerHTML={{ __html: svgs[c.id] ?? '' }}
          />
          <span className="min-w-0 text-ink">
            <span className="block font-display text-sm font-bold leading-tight">{c.name}</span>
            <span className="mt-0.5 block text-xs">{c.genus}</span>
            <span className="mt-0.5 block text-xs">{details(c)}</span>
            <span className="mt-1 block text-[0.625rem] uppercase tracking-[.05em] text-muted">Florida First Flush · UF/IFAS</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
