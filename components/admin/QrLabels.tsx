'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import QRCode from 'qrcode';
import { cultivars as built, type Cultivar } from '@/lib/data';
import { allCultivars, useCultivarEdits } from '@/lib/cultivar-edits';
import { qrLink } from '@/lib/qr';
import { inputClass } from '@/components/admin/shared';
import SignageLabel, { type LabelStatus } from '@/components/admin/SignageLabel';
import ProductionLabel from '@/components/admin/ProductionLabel';

// Printable plant labels, one per page: the 4 x 5 in signage label for the steel plate in the
// bed, or the 6 x 3/4 in production label (the pot stake before planting). Each QR holds the trial's link (/q/?t=<trial id>). The trial id is
// unique per cultivar, year, light exposure and planting type, so one label = one bed.
// Scanning it opens the public page, or this admin's editor on a signed-in device.

const planting = (s: string) => (s === 'In Basket' ? 'In-basket' : 'In-ground');
const details = (c: Cultivar) => [c.year, planting(c.status), c.lightExposure].filter(Boolean).join(' · ');

type LabelKind = 'signage' | 'production';
const KINDS: { id: LabelKind; label: string; hint: string }[] = [
  { id: 'signage', label: 'Signage label (big)', hint: '4 × 5 in, for the steel plate in the bed' },
  { id: 'production', label: 'Production label (small)', hint: '6 × ¾ in pot stake, before planting' },
];
type LabelProps = { kind: LabelKind; trial: Cultivar; qrSvg: string; onStatus?: (id: string, s: LabelStatus) => void };
const Label = ({ kind, ...p }: LabelProps) =>
  kind === 'signage' ? <SignageLabel {...p} /> : <ProductionLabel {...p} />;

export default function QrLabels() {
  const edits = useCultivarEdits();
  const all = useMemo(() => allCultivars(built, edits), [edits]);
  const years = useMemo(() => [...new Set(all.map((c) => c.year).filter(Boolean))].sort().reverse() as number[], [all]);
  const [query, setQuery] = useState('');
  // opens on the newest trial year, like the database (including a year added in /admin,
  // which arrives after the first render) until someone picks one
  const [pickedYear, setYear] = useState<string | null>(null);
  const year = pickedYear ?? (years[0] ? String(years[0]) : '');
  const [which, setWhich] = useState<'all' | 'choose'>('all');
  const [plantingType, setPlantingType] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [kind, setKind] = useState<LabelKind>('signage');
  const [svgs, setSvgs] = useState<Record<string, string>>({});
  // how each label came out, reported by the copies that get printed ("kind:id")
  const [fits, setFits] = useState<Record<string, LabelStatus>>({});
  const report = useCallback((id: string, st: LabelStatus) =>
    setFits((f) => (f[`${kind}:${id}`]?.name === st.name && f[`${kind}:${id}`]?.logo === st.logo ? f : { ...f, [`${kind}:${id}`]: st })), [kind]);

  const needle = query.trim().toLowerCase();
  const inScope = all.filter((c) =>
    (!year || String(c.year) === year) && (!plantingType || c.status === plantingType));
  const shown = inScope.filter((c) => !needle || `${c.name} ${c.genus} ${c.supplier ?? ''}`.toLowerCase().includes(needle));
  // "All trials" prints every trial for the year and planting picked; "Choose" only the ticked ones
  const chosen = which === 'all' ? inScope : all.filter((c) => picked.has(c.id));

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
  // Print waits until every label has its QR code and has fitted its name and logo
  const fitted = chosen.filter((c) => fits[`${kind}:${c.id}`]);
  const ready = chosen.length > 0 && chosen.every((c) => svgs[c.id]) && fitted.length === chosen.length;
  const needsLook = fitted.flatMap((c) => {
    const f = fits[`${kind}:${c.id}`];
    const why = [
      f.name === 'clipped' && 'the name is too long to fit; part of it is cut off',
      f.name === 'small' && 'the name only fits in very small type',
      f.logo === 'missing' && 'the company logo didn\'t load, so its name is printed instead',
    ].filter(Boolean) as string[];
    return why.length ? [{ c, why }] : [];
  });

  return (
    <div className="grid gap-8 lg:grid-cols-[20rem_minmax(0,1fr)]">
      <section aria-label="What to print" className="space-y-5 border border-line bg-white p-4 lg:self-start">
        <fieldset>
          <legend className="font-display text-lg font-bold">1. Which label?</legend>
          <div className="mt-2 space-y-2">
            {KINDS.map((k) => (
              <label key={k.id} className={`flex cursor-pointer items-start gap-3 border p-3 text-sm ${kind === k.id ? 'border-uf-blue bg-uf-blue/5' : 'border-line'}`}>
                <input type="radio" name="label-kind" value={k.id} checked={kind === k.id} onChange={() => setKind(k.id)} className="mt-0.5 h-4 w-4 shrink-0" />
                <span><span className="block font-semibold">{k.label}</span><span className="block text-xs text-muted">{k.hint}</span></span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="font-display text-lg font-bold">2. Which trials?</legend>
          <div className="mt-2 grid grid-cols-2 gap-2">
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
          <div className="mt-3 space-y-2 text-sm">
            <label className="flex cursor-pointer items-center gap-3">
              <input type="radio" name="label-which" checked={which === 'all'} onChange={() => setWhich('all')} className="h-4 w-4" />
              <span><span className="font-semibold">All trials</span> ({inScope.length})</span>
            </label>
            <label className="flex cursor-pointer items-center gap-3">
              <input type="radio" name="label-which" checked={which === 'choose'} onChange={() => setWhich('choose')} className="h-4 w-4" />
              <span className="font-semibold">Choose trials</span>
            </label>
          </div>

          {which === 'choose' && (
            <div className="mt-3">
              <input type="search" aria-label="Find trials to label" placeholder="Name, genus, or supplier"
                value={query} onChange={(e) => setQuery(e.target.value)} className={inputClass} />
              <div className="mt-2 flex gap-4 text-sm font-semibold">
                <button type="button" className="text-uf-blue underline underline-offset-4"
                  onClick={() => setPicked((p) => new Set([...p, ...shown.map((c) => c.id)]))}>
                  Select all shown ({shown.length})
                </button>
                <button type="button" className="text-uf-blue underline underline-offset-4 disabled:opacity-40"
                  disabled={!picked.size} onClick={() => setPicked(new Set())}>
                  Clear
                </button>
              </div>
              <ul className="mt-2 max-h-[45vh] overflow-y-auto border-t border-line">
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
            </div>
          )}
        </fieldset>

        <p className="text-xs text-muted">
          Scanning a label opens the trial&rsquo;s public page, or its editor on a phone that&rsquo;s
          signed in here with &ldquo;Keep me signed in&rdquo;.
        </p>
      </section>

      <section aria-labelledby="qr-sheet">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="qr-sheet" className="font-display text-lg font-bold">
            {chosen.length ? `${chosen.length} ${kind} label${chosen.length === 1 ? '' : 's'}` : 'Labels'}
          </h2>
          <button type="button" onClick={print} disabled={!ready}
            className="bg-uf-blue px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-40">
            Print labels
          </button>
        </div>
        {chosen.length === 0 ? (
          <p className="mt-3 border border-dashed border-line p-6 text-sm text-muted">{which === 'choose' ? 'Tick trials on the left to see their labels here.' : 'No trials for that year and planting.'}</p>
        ) : (
          <>
            {!ready && <p role="status" className="mt-3 text-sm text-muted">Checking labels… {fitted.length} of {chosen.length}</p>}
            {ready && needsLook.length > 0 && (
              <div role="alert" className="mt-3 border-l-4 border-uf-orange bg-surface p-3 text-sm">
                <p className="font-semibold">
                  {needsLook.length} label{needsLook.length === 1 ? '' : 's'} to check before printing
                </p>
                <ul className="mt-1 list-disc pl-5">
                  {needsLook.map(({ c, why }) => <li key={c.id}><span className="font-semibold">{c.genus} &lsquo;{c.name}&rsquo;</span>: {why.join('; ')}</li>)}
                </ul>
              </div>
            )}
            {ready && needsLook.length === 0 && <p role="status" className="mt-3 text-sm text-muted">{chosen.length === 1 ? 'The label fits.' : `All ${chosen.length} labels fit.`}</p>}
            <p className="mt-3 text-sm text-muted">
              {kind === 'signage'
                ? 'Gray shows what the steel plate covers. Print at 100% (actual size) on 4 × 5 in labels.'
                : 'Print at 100% (actual size) on 6 × ¾ in stakes.'}
            </p>
            <div className={`${kind === 'signage' ? 'plate-preview flex-row flex-wrap' : 'flex-col'} mt-3 flex gap-4 overflow-x-auto bg-ground p-4`}>
              {chosen.map((c) => <Label key={c.id} kind={kind} trial={c} qrSvg={svgs[c.id] ?? ''} />)}
            </div>
          </>
        )}
      </section>

      {/* What gets printed: only the labels, nothing else from the page (globals.css). Laid out
          at full size off screen, so every label is fitted and checked before Print is pressed. */}
      {chosen.length > 0 && createPortal(
        <div id="qr-print" aria-hidden="true">
          {chosen.map((c) => <Label key={c.id} kind={kind} trial={c} qrSvg={svgs[c.id] ?? ''} onStatus={report} />)}
        </div>,
        document.body,
      )}
    </div>
  );
}
