'use client';

import { useState } from 'react';
import { CultivarCard } from '@/components/Ui';
import { getEvaluations, type Cultivar } from '@/lib/data';
import { allCultivars, applyToEvaluations, useCultivarEdits } from '@/lib/cultivar-edits';

type Props = { cultivars: Cultivar[]; genera: string[]; suppliers: string[]; colors: string[] };

// Light exposure isn't in the trial data yet, so this filter matches nothing until it is.
const LIGHT = ['Full sun', 'Partial Shade'];
// Planting type reads each cultivar's status ('In Ground' today).
const PLANTING = [
  { value: 'inground', label: 'In-ground' },
  { value: 'inbasket', label: 'In-basket' },
];
const plantingKey = (status: string) => status.toLowerCase().replace(/[^a-z]/g, '');

type SortKey = 'avg' | 'name' | 'genus';

export default function DatabaseBrowser({ cultivars: built, ...facets }: Props) {
  // corrections saved in /admin, layered over the built data once they load
  const edits = useCultivarEdits();
  // the spreadsheet's trials with their corrections, plus trials added in /admin
  const cultivars = allCultivars(built, edits);
  // an edit can bring in a genus, supplier or color the built lists don't have yet
  const withEdited = (list: string[], values: (string | null)[]) =>
    [...list, ...[...new Set(values)].filter((v): v is string => !!v && !list.includes(v)).sort()];
  const genera = withEdited(facets.genera, cultivars.map((c) => c.genus));
  const suppliers = withEdited(facets.suppliers, cultivars.map((c) => c.supplier));
  const colors = withEdited(facets.colors, cultivars.map((c) => c.flowerColor));
  // trial years, newest first (includes a year an edit brought in)
  const years = [...new Set(cultivars.map((c) => c.year).filter((y): y is number => y != null))].sort((a, b) => b - a);
  const [q, setQ] = useState('');
  // opens on the newest trial year; the summary at the top follows this filter
  const latestYear = years[0] ? String(years[0]) : '';
  const [pickedYear, setYear] = useState<string | null>(null);
  const year = pickedYear ?? latestYear;
  const [genus, setGenus] = useState('');
  const [supplier, setSupplier] = useState('');
  const [color, setColor] = useState('');
  const [light, setLight] = useState('');
  const [planting, setPlanting] = useState('');
  const [minAvg, setMinAvg] = useState(0);
  const [sort, setSort] = useState<SortKey>('avg');

  const needle = q.trim().toLowerCase();

  const results = cultivars.filter((c) => {
    if (year && String(c.year) !== year) return false;
    if (genus && c.genus !== genus) return false;
    if (supplier && c.supplier !== supplier) return false;
    if (color && c.flowerColor !== color) return false;
    if (light && c.lightExposure !== light) return false;
    if (planting && plantingKey(c.status) !== planting) return false;
    if (minAvg && (c.currentAvg ?? 0) < minAvg) return false;
    if (needle) {
      const text = `${c.name} ${c.genus} ${c.supplier ?? ''} ${c.flowerColor ?? ''}`.toLowerCase();
      if (!text.includes(needle)) return false;
    }
    return true;
  });

  results.sort((a, b) => {
    if (sort === 'name') return a.name.localeCompare(b.name);
    if (sort === 'genus') return a.genus.localeCompare(b.genus) || a.name.localeCompare(b.name);
    return (b.currentAvg ?? 0) - (a.currentAvg ?? 0) || a.name.localeCompare(b.name);
  });

  const reset = () => {
    setQ(''); setYear(null); setGenus(''); setSupplier(''); setColor(''); setLight(''); setPlanting('');
    setMinAvg(0); setSort('avg');
  };
  const active = q || year !== latestYear || genus || supplier || color || light || planting || minAvg;

  // say why a filter came up empty when it's for data that hasn't been recorded
  const emptyReason =
    light && !cultivars.some((c) => c.lightExposure)
      ? "Light exposure hasn't been recorded for these cultivars yet."
      : planting && !cultivars.some((c) => plantingKey(c.status) === planting)
        ? `No cultivars in this trial are planted ${planting === 'inbasket' ? 'in baskets' : 'in the ground'}.`
        : 'No cultivars match those filters.';

  const field = 'border border-line bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-uf-blue';
  const legend = 'font-sans text-[0.8125rem] font-semibold uppercase tracking-[.05em] text-muted';

  // the trial at a glance, for the year picked (all years when none is)
  const inYear = year ? cultivars.filter((c) => String(c.year) === year) : cultivars;
  const rounds = new Set(inYear.flatMap((c) =>
    applyToEvaluations(getEvaluations(c.id), edits.cultivars[c.id]).map((e) => e.date)));
  const stats: [number, string][] = [
    [inYear.length, 'cultivars in trial'],
    [new Set(inYear.map((c) => c.genus)).size, 'genera represented'],
    [new Set(inYear.map((c) => c.supplier).filter(Boolean)).size, 'suppliers contributing'],
    [rounds.size, 'evaluation rounds'],
  ];

  return (
    <div>
      <section aria-label={`Trial summary, ${year || 'all years'}`} className="mb-8">
        <p className="font-sans text-[0.8125rem] font-semibold uppercase tracking-[.05em] text-uf-blue">
          {year ? `${year} trial` : 'All trial years'}
        </p>
        <dl className="mt-3 grid max-w-3xl grid-cols-2 gap-8 sm:grid-cols-4">
          {stats.map(([n, label]) => (
            <div key={label}>
              <dt className="font-display text-4xl font-extrabold tabular-nums text-uf-blue">{n}</dt>
              <dd className="mt-1 text-sm text-muted">{label}</dd>
            </div>
          ))}
        </dl>
      </section>

      <div className="border border-line bg-white p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="lg:col-span-2 flex flex-col gap-1">
            <span className={legend}>Search</span>
            <input
              type="search" value={q} onChange={(e) => setQ(e.target.value)}
              placeholder="Cultivar, genus, supplier, or color" className={field}
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className={legend}>Year</span>
            <select value={year} onChange={(e) => setYear(e.target.value)} className={field}>
              <option value="">All years</option>
              {years.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </label>

          <label className="flex flex-col gap-1">
            <span className={legend}>Genus</span>
            <select value={genus} onChange={(e) => setGenus(e.target.value)} className={field}>
              <option value="">All genera</option>
              {genera.map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
          </label>

          <label className="flex flex-col gap-1">
            <span className={legend}>Supplier</span>
            <select value={supplier} onChange={(e) => setSupplier(e.target.value)} className={field}>
              <option value="">All suppliers</option>
              {suppliers.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>

          <label className="flex flex-col gap-1">
            <span className={legend}>Flower color</span>
            <select value={color} onChange={(e) => setColor(e.target.value)} className={field}>
              <option value="">All colors</option>
              {colors.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>

          <label className="flex flex-col gap-1">
            <span className={legend}>Light exposure</span>
            <select value={light} onChange={(e) => setLight(e.target.value)} className={field}>
              <option value="">Any light</option>
              {LIGHT.map((l) => <option key={l} value={l}>{l}</option>)}
            </select>
          </label>

          <label className="flex flex-col gap-1">
            <span className={legend}>Planting type</span>
            <select value={planting} onChange={(e) => setPlanting(e.target.value)} className={field}>
              <option value="">All planting types</option>
              {PLANTING.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
            </select>
          </label>

        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className={`${legend} mr-1`}>Minimum AVG</span>
          {[0, 3, 4, 4.5].map((v) => (
            <button
              key={v} type="button" onClick={() => setMinAvg(v)}
              aria-pressed={minAvg === v}
              className={`border px-3 py-1 font-sans text-[0.8125rem] transition ${
                minAvg === v ? 'border-uf-blue bg-uf-blue text-white' : 'border-line hover:border-uf-orange'
              }`}
            >
              {v === 0 ? 'Any' : `${v}+`}
            </button>
          ))}
          {active ? (
            <button type="button" onClick={reset} className="ml-auto text-xs font-medium text-uf-blue underline">
              Clear filters
            </button>
          ) : null}
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <p className="font-sans text-[0.8125rem] uppercase tracking-[.05em] text-muted" role="status" aria-live="polite">
          Showing <strong className="text-ink">{results.length}</strong> of {cultivars.length} cultivars
        </p>
        <label className="flex items-center gap-2">
          <span className={legend}>Sort by</span>
          <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} className={field}>
            <option value="avg">Highest AVG</option>
            <option value="name">Cultivar name</option>
            <option value="genus">Genus</option>
          </select>
        </label>
      </div>

      {results.length === 0 ? (
        <p className="mt-8 border border-dashed border-line p-12 text-center text-muted">
          {emptyReason}
        </p>
      ) : (
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {results.map((c) => <CultivarCard key={c.id} c={c} />)}
        </div>
      )}
    </div>
  );
}
