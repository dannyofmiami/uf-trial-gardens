'use client';

import { useEffect, useMemo, useState } from 'react';
import { cultivars as built } from '@/lib/data';
import { allCultivars, fieldsOf, type EditsFile, EDITS_CHANGED, EMPTY_EDITS } from '@/lib/cultivar-edits';
import { newTrialId } from '@/lib/cultivar-validate.mjs';
import { planImport, templateCsv, toSave, type ImportPlan, type RowState } from '@/lib/trial-import';
import { call, inputClass } from '@/components/admin/shared';

// Import trials from a planting list (CSV): the trials of a new season, before they're planted.
// Pick the file, check the preview, then add them; each becomes a trial like one added in the
// Cultivars tab, on the public site straight away and ready for its labels.
//
// Trials are saved one at a time, in order: each save rewrites the saved-trials file on the
// server, so two at once could lose one.

const STATE: Record<RowState, { label: string; className: string }> = {
  new: { label: 'New', className: 'bg-[#e6f4ea] text-[#1e6b34]' },
  exists: { label: 'Already added', className: 'bg-surface text-muted' },
  repeat: { label: 'Repeated in file', className: 'bg-surface text-muted' },
  problem: { label: 'Needs fixing', className: 'bg-[#fdecea] text-[#B3261E]' },
};

export default function TrialImport({ token, onSignOut }: { token: string; onSignOut: (message?: string) => void }) {
  const [edits, setEdits] = useState<EditsFile>(EMPTY_EDITS);
  const [loaded, setLoaded] = useState(false);
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [status, setStatusType] = useState('In Ground');
  const [light, setLight] = useState('');
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [result, setResult] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const reload = () => call('/cultivars').then((r) => { if (r.ok && r.data?.cultivars) setEdits(r.data); }).finally(() => setLoaded(true));
  useEffect(() => {
    reload();
    addEventListener(EDITS_CHANGED, reload);
    return () => removeEventListener(EDITS_CHANGED, reload);
  }, []);

  const existing = useMemo(() => allCultivars(built, edits).map(fieldsOf), [edits]);
  const plan: ImportPlan | null = useMemo(
    () => (file ? planImport(file.text, { status, lightExposure: light }, existing) : null),
    [file, status, light, existing],
  );
  const count = (s: RowState) => plan?.rows.filter((r) => r.state === s).length ?? 0;
  const toAdd = plan?.rows.filter((r) => r.state === 'new') ?? [];
  const busy = progress !== null;

  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    setResult(null);
    if (!f) { setFile(null); return; }
    if (f.size > 2_000_000) { setFile(null); setResult({ kind: 'error', text: 'That file is too big for a planting list. Is it the right file?' }); return; }
    setFile({ name: f.name, text: await f.text() });
  }

  async function add() {
    if (!toAdd.length) return;
    if (!confirm(`Add ${toAdd.length} new trial${toAdd.length === 1 ? '' : 's'}? They show on the public site straight away.`)) return;
    setResult(null);
    setProgress({ done: 0, total: toAdd.length });
    let done = 0;
    const failed: string[] = [];
    try {
      for (const row of toAdd) {
        const r = await call(`/cultivars/${newTrialId()}`, {
          method: 'PUT', token, body: JSON.stringify({ added: true, fields: toSave(row.fields), rounds: {} }),
        });
        if (r.status === 401) { onSignOut(r.data.error || 'Your session has expired. Sign in again.'); return; }
        if (r.ok) done++; else failed.push(`row ${row.line} (${row.fields.name}): ${r.data.error || 'not saved'}`);
        setProgress({ done: done + failed.length, total: toAdd.length });
      }
    } catch {
      failed.push("couldn't reach the admin service; the rest weren't added");
    } finally {
      setProgress(null);
      dispatchEvent(new Event(EDITS_CHANGED));
    }
    const added = `Added ${done} trial${done === 1 ? '' : 's'}. They're on the public site now, and in the QR labels tab ready to print.`;
    setResult(failed.length
      ? { kind: 'error', text: `${done ? `${added} ` : ''}Not added: ${failed.join('; ')}. Importing the same file again adds only what's missing.` }
      : { kind: 'ok', text: added });
  }

  const template = useMemo(() => `data:text/csv;charset=utf-8,${encodeURIComponent(templateCsv())}`, []);

  return (
    <div className="grid gap-8 lg:grid-cols-[20rem_minmax(0,1fr)]">
      <section aria-label="Planting list" className="space-y-5 border border-line bg-white p-4 lg:self-start">
        <div>
          <h2 className="font-display text-lg font-bold">1. Planting list</h2>
          <p className="mt-1 text-xs text-muted">
            A CSV with the spreadsheet&rsquo;s columns: YEAR, Plant Name, GENUS, SUPPLIER and
            FLOWER COLOR. From Excel: File › Save As › CSV. Scores and photos are added later, in
            Cultivars.
          </p>
          <label htmlFor="import-file" className="mt-3 block text-sm font-medium">CSV file</label>
          <input id="import-file" type="file" accept=".csv,text/csv" onChange={pick} disabled={busy}
            className="mt-1 block w-full text-sm file:mr-3 file:border-0 file:bg-uf-blue file:px-3 file:py-2 file:text-sm file:font-semibold file:text-white" />
          <a href={template} download="planting-list-template.csv" className="mt-2 inline-block text-sm font-semibold text-uf-blue underline underline-offset-4">
            Download a blank template
          </a>
        </div>
        <fieldset disabled={busy}>
          <legend className="font-display text-lg font-bold">2. Where they&rsquo;re planted</legend>
          <p className="mt-1 text-xs text-muted">For every row, unless the CSV has its own PLANTING or LIGHT EXPOSURE column.</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <select aria-label="Planting type for these trials" value={status} onChange={(e) => setStatusType(e.target.value)} className={inputClass}>
              <option value="In Ground">In-ground</option>
              <option value="In Basket">In-basket</option>
            </select>
            <select aria-label="Light exposure for these trials" value={light} onChange={(e) => setLight(e.target.value)} className={inputClass}>
              <option value="">Light not recorded</option>
              <option value="Full sun">Full sun</option>
              <option value="Partial Shade">Partial shade</option>
            </select>
          </div>
        </fieldset>
      </section>

      <section aria-labelledby="import-preview">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="import-preview" className="font-display text-lg font-bold">3. Check and add</h2>
          <button type="button" onClick={add} disabled={!loaded || busy || !toAdd.length}
            className="bg-uf-blue px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-40">
            {toAdd.length ? `Add ${toAdd.length} trial${toAdd.length === 1 ? '' : 's'}` : 'Add trials'}
          </button>
        </div>
        {progress && <p role="status" className="mt-3 text-sm font-semibold">Adding trials… {progress.done} of {progress.total}. Keep this page open.</p>}
        {result && (
          <p role={result.kind === 'error' ? 'alert' : 'status'}
            className={`mt-3 border-l-4 p-3 text-sm ${result.kind === 'error' ? 'border-[#B3261E] bg-[#fdecea]' : 'border-[#1e6b34] bg-[#e6f4ea]'}`}>
            {result.text}
          </p>
        )}
        {!plan ? (
          <p className="mt-3 border border-dashed border-line p-6 text-sm text-muted">Choose the planting list to see its trials here before anything is added.</p>
        ) : plan.error ? (
          <p role="alert" className="mt-3 border-l-4 border-[#B3261E] bg-[#fdecea] p-3 text-sm">{file?.name}: {plan.error}</p>
        ) : (
          <>
            <p className="mt-3 text-sm">
              <span className="font-semibold">{file?.name}</span>: {plan.rows.length} row{plan.rows.length === 1 ? '' : 's'}.{' '}
              {count('new')} new
              {count('exists') > 0 && `, ${count('exists')} already added (skipped)`}
              {count('repeat') > 0 && `, ${count('repeat')} repeated in the file (skipped)`}
              {count('problem') > 0 && <span className="font-semibold text-[#B3261E]">, {count('problem')} to fix in the file (skipped)</span>}.
            </p>
            {plan.ignored.length > 0 && <p className="mt-1 text-xs text-muted">Not imported: {plan.ignored.join(', ')}.</p>}
            <div className="mt-3 max-h-[60vh] overflow-auto border border-line bg-white">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 bg-ground text-xs uppercase tracking-wide text-muted">
                  <tr>
                    <th className="px-3 py-2">Row</th><th className="px-3 py-2">Plant</th><th className="px-3 py-2">Supplier</th>
                    <th className="px-3 py-2">Year</th><th className="px-3 py-2">Planting · light</th><th className="px-3 py-2">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {plan.rows.map((r) => (
                    <tr key={r.line} data-state={r.state} className="border-t border-line align-top">
                      <td className="px-3 py-2 text-muted">{r.line}</td>
                      <td className="px-3 py-2"><span className="italic">{r.fields.genus}</span> <span className="font-semibold">{r.fields.name}</span></td>
                      <td className="px-3 py-2">{r.fields.supplier ?? '—'}</td>
                      <td className="px-3 py-2">{String(r.fields.year ?? '')}</td>
                      <td className="px-3 py-2">{r.fields.status === 'In Basket' ? 'In-basket' : 'In-ground'}{r.fields.lightExposure ? ` · ${r.fields.lightExposure}` : ''}</td>
                      <td className="px-3 py-2">
                        <span className={`inline-block px-2 py-0.5 text-xs font-semibold ${STATE[r.state].className}`}>{STATE[r.state].label}</span>
                        {r.problems.length > 0 && <span className="mt-1 block text-xs text-[#B3261E]">{r.problems.join('; ')}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
