'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  asShown, fmtDate, imageForDate, imagesForDate, isDeadOn, latestMirroredImage, photoOnlyDates, photoSrc, takenOn, CATEGORIES,
  type Cultivar, type Evaluation, type TrialData, type TrialImage,
} from '@/lib/data';
import { Section, ScoreBar, AvgBadge } from '@/components/Ui';
import TrialPhoto from '@/components/TrialPhoto';
import PhotoLightbox from '@/components/PhotoLightbox';
import { weatherForDate, WEATHER_SOURCE } from '@/lib/weather';
import { applyToCultivar, applyToEvaluations, useCultivarEdits } from '@/lib/cultivar-edits';

export default function CultivarDetail({
  c: built, evals: builtEvals, meta,
}: { c: Cultivar; evals: Evaluation[]; meta: TrialData['meta'] }) {
  // corrections saved in /admin, layered over the built data once they load
  const edit = useCultivarEdits().cultivars[built.id];
  const c = applyToCultivar(built, edit);
  // from the round a plant died on, its scores and average show as N/A
  const evals = asShown(applyToEvaluations(builtEvals, edit));
  const latest = evals[0];
  const dead = !!c.diedOn;
  // a plant that died opens on the round it was found dead; otherwise on its latest photo
  const [pickedDate, setSelectedDate] = useState<string | undefined>(undefined);
  const selectedDate = pickedDate ?? c.diedOn ?? latestMirroredImage(c)?.date ?? latest?.date;
  const deadHere = !!selectedDate && isDeadOn(c, selectedDate);
  // a round can have several photos; the hero shows one at a time
  const heroImages = selectedDate && !deadHere ? imagesForDate(c, selectedDate) : [];
  const [photoIndex, setPhotoIndex] = useState(0);
  const shown = Math.min(photoIndex, Math.max(0, heroImages.length - 1));
  const heroImage = heroImages[shown] ?? (selectedDate && !deadHere ? imageForDate(c, selectedDate) : undefined);
  // every photo of the trial, oldest first (rounds after the plant died have none): the
  // arrows and swipes step through all of them, on into the next round
  const allPhotos = c.images.filter((i) => i.mirrored && !isDeadOn(c, i.date));
  const at = heroImage ? allPhotos.indexOf(heroImage) : -1;
  const step = (by: number) => {
    if (allPhotos.length < 2) return;
    const next = allPhotos[((at < 0 ? 0 : at) + by + allPhotos.length) % allPhotos.length];
    setSelectedDate(next.date);
    setPhotoIndex(imagesForDate(c, next.date).indexOf(next));
  };
  const [lightboxOpen, setLightboxOpen] = useState(false);
  // arrow keys page through the photos in the full-screen viewer
  useEffect(() => {
    if (!lightboxOpen || allPhotos.length < 2) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') step(1);
      if (e.key === 'ArrowLeft') step(-1);
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  });
  const heroButton = useRef<HTMLButtonElement>(null);
  // whatever opened the viewer (hero photo or a round row) gets focus back on close
  const opener = useRef<HTMLElement | null>(null);
  const openLightbox = (from: HTMLElement) => {
    opener.current = from;
    setLightboxOpen(true);
  };
  const closeLightbox = () => {
    setLightboxOpen(false);
    (opener.current ?? heroButton.current)?.focus();
  };
  // a round with a photo opens it full screen; one without just becomes the selection
  const openRound = (date: string, row: HTMLElement) => {
    setSelectedDate(date);
    setPhotoIndex(0);
    if (!isDeadOn(c, date) && imagesForDate(c, date).length) openLightbox(row);
  };
  const swipe = useSwipe(step);
  const selectedNote = selectedDate ? evals.find((e) => e.date === selectedDate)?.notes : null;
  // the history lists the rounds and, without scores, the days with only photos
  const rows: { date: string; e?: Evaluation }[] = [
    ...evals.map((e) => ({ date: e.date, e })),
    ...photoOnlyDates(c, evals).map((date) => ({ date })),
  ].sort((a, b) => b.date.localeCompare(a.date));
  const photoOnly = !!selectedDate && !deadHere && !evals.some((e) => e.date === selectedDate);
  const heroTaken = heroImage && !deadHere ? takenOn(heroImage) : undefined;
  const roundNotes = evals.filter((e) => e.notes);

  return (
    <>
      <div className="border-b-4 border-uf-orange bg-white">
        <div className="mx-auto w-full max-w-6xl px-5 py-8">
          <Link
            href="/trial-gardens/"
            className="font-sans text-[0.8125rem] uppercase tracking-[.05em] text-uf-blue underline-offset-4 hover:underline"
          >
            ← Trial gardens database
          </Link>

          <div className="mt-6 grid gap-8 lg:grid-cols-[320px_1fr]">
            <div>
              {heroImage?.mirrored ? (
                <>
                  <div className="relative" {...swipe}>
                  <button
                    ref={heroButton}
                    type="button"
                    onClick={(ev) => openLightbox(ev.currentTarget)}
                    aria-label={`View larger photo of ${c.name}, ${fmtDate(takenOn(heroImage))}${heroImages.length > 1 ? `, photo ${shown + 1} of ${heroImages.length}` : ''}`}
                    className="block w-full cursor-zoom-in focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-uf-blue"
                  >
                    <TrialPhoto c={c} image={heroImage} className="aspect-[4/3] w-full" />
                  </button>
                  {allPhotos.length > 1 && (
                    <>
                      <HeroArrow dir={-1} onClick={() => step(-1)} />
                      <HeroArrow dir={1} onClick={() => step(1)} />
                    </>
                  )}
                  </div>
                  <PhotoLightbox
                    onSwipe={step}
                    open={lightboxOpen}
                    onClose={closeLightbox}
                    src={photoSrc(heroImage.local)}
                    alt={`${c.name} (${c.genus}), photographed ${fmtDate(takenOn(heroImage))}`}
                    caption={`${c.name} · ${fmtDate(takenOn(heroImage))}${heroImage.takenOn ? ` · for the ${fmtDate(heroImage.date)} round` : ''}${heroImages.length > 1 ? ` · ${shown + 1} of ${heroImages.length}` : ''}`}
                  >
                    {allPhotos.length > 1 && (
                      // clicks outside the photo close the viewer, so these keep theirs
                      <div className="mb-3 flex items-center justify-center gap-3" onClick={(e) => e.stopPropagation()}>
                        <button type="button" onClick={() => step(-1)} className="min-h-11 border border-white/40 px-4 text-sm font-semibold hover:bg-white/10">
                          ← Previous photo
                        </button>
                        <button type="button" onClick={() => step(1)} className="min-h-11 border border-white/40 px-4 text-sm font-semibold hover:bg-white/10">
                          Next photo →
                        </button>
                      </div>
                    )}
                    <PhotoFacts image={heroImage} e={evals.find((e) => e.date === heroImage.date)} />
                  </PhotoLightbox>
                </>
              ) : (
                <TrialPhoto c={c} image={heroImage} dead={deadHere} className="aspect-[4/3] w-full" />
              )}
              {heroImages.length > 1 && (
                <div className="mt-2 flex gap-2" role="group" aria-label="Photos from this round">
                  {heroImages.map((img, i) => (
                    <button
                      key={img.local}
                      type="button"
                      onClick={() => setPhotoIndex(i)}
                      aria-label={`Show photo ${i + 1} of ${heroImages.length}`}
                      aria-pressed={i === shown}
                      className={`h-12 w-12 shrink-0 border-2 ${i === shown ? 'border-uf-blue' : 'border-transparent'} focus-visible:outline focus-visible:outline-2 focus-visible:outline-uf-blue`}
                    >
                      <TrialPhoto c={c} variant="round" image={img} className="h-full w-full" />
                    </button>
                  ))}
                </div>
              )}
              {selectedDate && (
                <p className="mt-2 font-sans text-[0.8125rem] uppercase tracking-[.05em] text-muted">
                  {deadHere ? 'Plant died' : selectedDate === latestMirroredImage(c)?.date ? 'Latest photo' : 'Showing'}
                  {' · '}
                  {fmtDate(deadHere ? c.diedOn! : selectedDate)}
                  {photoOnly && ' · photo only, not scored'}
                  {!photoOnly && heroTaken && heroTaken !== selectedDate && ` round · photo taken ${fmtDate(heroTaken)}`}
                </p>
              )}
              {selectedNote && <p className="mt-1 text-sm text-ink">Note: {selectedNote}</p>}
            </div>

            <div>
              <p className="font-sans text-[0.8125rem] uppercase tracking-[.05em] text-muted">
                UF/IFAS TREC · {meta.site} · USDA Zone {meta.hardinessZone}
              </p>
              <h1 className="mt-2 font-display text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-5xl">
                {c.name}
              </h1>
              <p className="mt-2 font-serif text-xl text-muted">{c.genus}</p>

              <div className="mt-5 flex flex-wrap items-center gap-3">
                <AvgBadge value={c.currentAvg} size="lg" dead={dead} />
                <div>
                  <p className="font-sans text-[0.8125rem] uppercase tracking-[.05em] text-muted">
                    Current AVG
                  </p>
                  <p className="text-sm text-muted">
                    {dead
                      ? `The plant died during the trial (found ${fmtDate(c.diedOn!)}), so it has no current rating.`
                      : c.evaluationCount
                      ? `across ${c.evaluationCount} evaluation${c.evaluationCount === 1 ? '' : 's'} · latest ${fmtDate(c.latestEvaluation)}`
                      : 'No evaluations yet'}
                  </p>
                </div>
              </div>

              <div className="mt-5 flex flex-wrap gap-2">
                {[dead ? 'Died during trial' : null, c.year ? `Trial ${c.year}` : null, c.status, c.lightExposure, c.flowerColor, c.supplier ? `Supplier: ${c.supplier}` : null]
                  .filter(Boolean)
                  .map((chip) => (
                    <span key={chip as string} className="border border-line px-3 py-1 font-sans text-[0.8125rem] text-muted">
                      {chip}
                    </span>
                  ))}
              </div>

              {c.comments && (
                <section aria-labelledby="comments-heading" className="mt-6 border-l-4 border-uf-blue bg-ground px-4 py-3">
                  <h2 id="comments-heading" className="font-sans text-[0.8125rem] font-semibold uppercase tracking-[.05em] text-uf-blue">
                    Researcher comments
                  </h2>
                  <p className="mt-1 whitespace-pre-line font-serif text-base leading-relaxed">{c.comments}</p>
                </section>
              )}

              {meta.sponsors.length > 0 && (
                <ul className="mt-4 space-y-1 text-sm text-muted">
                  {meta.sponsors.map((s) => (
                    <li key={s.name}>
                      {s.credit}{' '}
                      <a
                        href={s.url}
                        target="_blank"
                        rel="sponsored noopener noreferrer"
                        className="font-semibold text-uf-blue underline underline-offset-4"
                      >
                        {s.name}
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      </div>

      <Section>
        {latest && (
          <div className="border border-line bg-white p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-display text-xl font-bold">Latest evaluation</h2>
              <p className="font-mono text-sm text-muted">{fmtDate(latest.date)}</p>
            </div>
            {latest.dead ? (
              <p className="mt-4 text-sm text-muted">
                N/A: the plant had died by this round, so it wasn&rsquo;t scored.
              </p>
            ) : (
              <div className="mt-6 grid gap-5 sm:grid-cols-2">
                {CATEGORIES.map((cat) => (
                  <ScoreBar key={cat.key} value={latest[cat.key]} code={cat.code} label={cat.label} />
                ))}
              </div>
            )}
          </div>
        )}

        <h2 className="mt-12 font-display text-xl font-bold">History</h2>
        <p className="mt-1 text-sm text-muted">
          Every dated evaluation with its four category scores. Click a round to view its photo full
          screen, along with that round&rsquo;s scores and the weather the day it was taken. Days
          with photos between rounds are listed too, without scores.
        </p>

        {/* [ifas] .stack on every table, .table-scroll when it's wide */}
        <div className="table-scroll mt-4 border border-line bg-white">
          <table className="stack w-full min-w-[560px] text-sm">
            <caption className="border-b border-line px-4 py-3 text-left text-sm text-muted">
              Evaluation history for {c.name}
            </caption>
            <thead className="bg-ground text-left">
              <tr>
                <th scope="col" className="px-4 py-3 font-sans text-[0.8125rem] uppercase tracking-[.05em]">Round</th>
                <th scope="col" className="px-4 py-3 font-sans text-[0.8125rem] uppercase tracking-[.05em]">Photo</th>
                {CATEGORIES.map((cat) => (
                  <th key={cat.key} scope="col" className="px-4 py-3 font-sans text-[0.8125rem] uppercase tracking-[.05em]" title={cat.label}>
                    {cat.code}
                  </th>
                ))}
                <th scope="col" className="px-4 py-3 font-sans text-[0.8125rem] uppercase tracking-[.05em]">AVG</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr className="border-t border-line">
                  <td colSpan={CATEGORIES.length + 3} className="px-4 py-6 text-center text-muted">No rounds recorded yet.</td>
                </tr>
              )}
              {rows.map(({ date, e }) => {
                const selected = date === selectedDate;
                if (!e) {
                  const photos = imagesForDate(c, date);
                  return (
                    <tr
                      key={date}
                      role="button"
                      tabIndex={0}
                      aria-pressed={selected}
                      aria-label={`View the ${photos.length > 1 ? `${photos.length} photos` : 'photo'} from ${fmtDate(date)} full screen (photo only, not scored)`}
                      data-photo-only=""
                      onClick={(ev) => openRound(date, ev.currentTarget)}
                      onKeyDown={(ev) => {
                        if (ev.key === 'Enter' || ev.key === ' ') {
                          ev.preventDefault();
                          openRound(date, ev.currentTarget);
                        }
                      }}
                      className={`cursor-zoom-in border-t border-line transition hover:bg-ground ${selected ? 'bg-ground' : ''}`}
                    >
                      <th scope="row" data-label="Round" className="whitespace-nowrap px-4 py-3 text-left font-medium">
                        {fmtDate(date)}
                        {selected && <span className="ml-2 text-uf-blue">●</span>}
                      </th>
                      <td data-label="Photo" className="px-4 py-3">
                        <span className="relative inline-block align-middle">
                          <TrialPhoto c={c} variant="round" image={photos[0]} className="h-14 w-14" />
                          {photos.length > 1 && (
                            <span aria-hidden className="absolute bottom-0 right-0 bg-uf-blue px-1 text-[0.75rem] font-semibold text-white">
                              +{photos.length - 1}
                            </span>
                          )}
                        </span>
                      </td>
                      <td colSpan={CATEGORIES.length + 1} data-label="Scores" className="px-4 py-3 text-muted">
                        Photo only, not scored
                      </td>
                    </tr>
                  );
                }
                const photoCount = e.dead ? 0 : imagesForDate(c, e.date).length;
                const hasPhoto = photoCount > 0;
                return (
                  <tr
                    key={e.date}
                    role="button"
                    tabIndex={0}
                    aria-pressed={selected}
                    aria-label={hasPhoto
                      ? `View the ${photoCount > 1 ? `${photoCount} photos` : 'photo'} from the ${fmtDate(e.date)} round full screen`
                      : `Select the ${fmtDate(e.date)} round (${e.dead ? 'plant died' : 'no photo on file'})`}
                    onClick={(ev) => openRound(e.date, ev.currentTarget)}
                    onKeyDown={(ev) => {
                      if (ev.key === 'Enter' || ev.key === ' ') {
                        ev.preventDefault();
                        openRound(e.date, ev.currentTarget);
                      }
                    }}
                    className={`${hasPhoto ? 'cursor-zoom-in' : 'cursor-pointer'} border-t border-line transition hover:bg-ground ${selected ? 'bg-ground' : ''}`}
                  >
                    <th scope="row" data-label="Round" className="whitespace-nowrap px-4 py-3 text-left font-medium">
                      {fmtDate(e.date)}
                      {selected && <span className="ml-2 text-uf-blue">●</span>}
                    </th>
                    <td data-label="Photo" className="px-4 py-3">
                      <span className="relative inline-block align-middle">
                        <TrialPhoto
                          c={c}
                          variant="round"
                          image={imagesForDate(c, e.date)[0] ?? imageForDate(c, e.date)}
                          dead={e.dead}
                          className="h-14 w-14"
                        />
                        {photoCount > 1 && (
                          <span aria-hidden className="absolute bottom-0 right-0 bg-uf-blue px-1 text-[0.75rem] font-semibold text-white">
                            +{photoCount - 1}
                          </span>
                        )}
                      </span>
                    </td>
                    {CATEGORIES.map((cat) => (
                      <td key={cat.key} data-label={cat.label} className="px-4 py-3 font-mono tabular-nums">
                        {e.dead ? 'N/A' : e[cat.key]?.toFixed(1) ?? '—'}
                      </td>
                    ))}
                    <td data-label="Average" className="px-4 py-3 font-mono font-bold tabular-nums">
                      {e.dead ? 'N/A' : e.avg?.toFixed(1) ?? '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {dead && (
          <p className="mt-3 text-sm text-muted">N/A: the plant had died by that round, so there are no scores.</p>
        )}

        {roundNotes.length > 0 && (
          <>
            <h2 className="mt-12 font-display text-xl font-bold">Notes from each round</h2>
            <ul className="mt-4 divide-y divide-line border border-line bg-white">
              {roundNotes.map((e) => (
                <li key={e.date} className="grid gap-1 px-4 py-3 sm:grid-cols-[9rem_1fr]">
                  <span className="font-mono text-sm text-muted">{fmtDate(e.date)}</span>
                  <p className="whitespace-pre-line text-sm">{e.notes}</p>
                </li>
              ))}
            </ul>
          </>
        )}
      </Section>
    </>
  );
}

// Under the enlarged photo: that day's weather and the round's scores, side by side
function PhotoFacts({ image, e }: { image: TrialImage; e: Evaluation | undefined }) {
  const w = weatherForDate(takenOn(image));
  return (
    <div className={`grid w-[min(34rem,calc(100vw-2rem))] gap-px border border-white/20 bg-white/20 ${w ? 'grid-cols-2' : 'grid-cols-1'}`}>
      {w && (
        <FactPanel
          title="Weather that day"
          footnote={WEATHER_SOURCE}
          rows={[
            { label: 'High', value: w.highF === null ? null : `${Math.round(w.highF)}°F` },
            { label: 'Low', value: w.lowF === null ? null : `${Math.round(w.lowF)}°F` },
            { label: 'Rain', value: w.rainIn === null ? null : `${w.rainIn.toFixed(2)} in` },
            { label: 'Humidity', value: w.humidityPct === null ? null : `${w.humidityPct}%` },
            {
              label: 'Sunlight', value: w.dli === null ? null : `${w.dli} DLI`,
              title: 'Daily light integral: mol/m² of light over the day (estimated from solar radiation)',
            },
          ]}
        />
      )}
      {e && e.avg !== null ? (
        <FactPanel
          title={image.takenOn ? `Scores, ${fmtDate(e.date)} round` : 'Scores this round'}
          rows={[
            ...CATEGORIES.map((cat) => ({ label: cat.label, value: e[cat.key]?.toFixed(1) ?? '—' })),
            { label: 'Average', value: e.avg.toFixed(1), strong: true },
          ]}
          footnote={e.notes ? `Note: ${e.notes}` : undefined}
        />
      ) : (
        <div className="bg-black p-3">
          <p className="font-sans text-[0.8125rem] uppercase tracking-[.05em] text-white">
            {!e ? 'Scores' : image.takenOn ? `Scores, ${fmtDate(e.date)} round` : 'Scores this round'}
          </p>
          <p className="mt-2 text-sm text-white/70">{e ? 'Not yet scored this round' : 'Photo only: the plants weren\u2019t scored on this day'}</p>
        </div>
      )}
    </div>
  );
}

function FactPanel({ title, footnote, rows }: {
  title: string;
  footnote?: string;
  rows: { label: string; value: string | null; title?: string; strong?: boolean }[];
}) {
  return (
    <div className="flex flex-col bg-black p-3 [@media(max-height:500px)]:px-3 [@media(max-height:500px)]:py-1.5">
      <p className="font-sans text-[0.8125rem] uppercase tracking-[.05em] text-white">{title}</p>
      <dl className="mt-1.5 space-y-0.5 [@media(max-height:500px)]:mt-0.5 [@media(max-height:500px)]:space-y-0">
        {rows.filter((r) => r.value !== null).map((r) => (
          <div key={r.label} className="flex items-baseline justify-between gap-3" title={r.title}>
            <dt className="text-xs text-white/70">{r.label}</dt>
            <dd className={`font-mono tabular-nums ${r.strong ? 'text-base font-bold' : 'text-sm'} [@media(max-height:500px)]:text-xs`}>{r.value}</dd>
          </div>
        ))}
      </dl>
      {footnote && <p className="mt-auto pt-2 text-[0.75rem] text-white/80 [@media(max-height:500px)]:pt-0.5">{footnote}</p>}
    </div>
  );
}

// Photo arrows over the hero: step through all the trial's photos, across rounds.
function HeroArrow({ dir, onClick }: { dir: 1 | -1; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={dir < 0 ? 'Previous photo' : 'Next photo'}
      className={`absolute top-1/2 ${dir < 0 ? 'left-2' : 'right-2'} grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-black/55 text-white transition hover:bg-black/75 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white`}
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
        <path d={dir < 0 ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} />
      </svg>
    </button>
  );
}

// A sideways swipe on a touch screen steps to the next or previous photo.
export function useSwipe(step: (by: 1 | -1) => void) {
  const start = useRef<{ x: number; y: number } | null>(null);
  return {
    onTouchStart: (e: React.TouchEvent) => { start.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; },
    onTouchEnd: (e: React.TouchEvent) => {
      const s = start.current;
      start.current = null;
      if (!s) return;
      const dx = e.changedTouches[0].clientX - s.x;
      const dy = e.changedTouches[0].clientY - s.y;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1);
    },
  };
}
