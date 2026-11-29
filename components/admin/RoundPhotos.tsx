'use client';

import { useRef, useState } from 'react';
import { photoSrc, type TrialImage } from '@/lib/data';
import { MAX_PHOTOS, photoPath, thumbName } from '@/lib/cultivar-validate.mjs';
import { preparePhoto } from '@/lib/photo-prepare';
import { call, errorText } from '@/components/admin/shared';

// A round's photos in the trial editor: the spreadsheet's photo (if it has one) and photos
// added here, up to MAX_PHOTOS in all. Built for a phone in the garden: "Take photo" opens
// the rear camera, whose own screen offers retake / use photo, and "Choose photos" picks
// saved ones, several at a time. Each photo is resized on the device and uploaded right
// away; it shows on the public page once the trial is saved, like any other change.

type Pending = { key: number; name: string; preview?: string; error?: string };

export default function RoundPhotos({ cultivarId, label, sheetPhoto, photos, hidePhoto, token, onPhotos, onHide, onSignOut }: {
  cultivarId: string;
  label: string;
  sheetPhoto: TrialImage | undefined;
  photos: string[];                      // uploaded photo files
  hidePhoto: boolean;
  token: string;
  onPhotos: (update: (list: string[]) => string[]) => void;
  onHide: (hidden: boolean) => void;
  onSignOut: (message?: string) => void;
}) {
  const [pending, setPending] = useState<Pending[]>([]);
  const [note, setNote] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const nextKey = useRef(0);

  const showsSheet = !!sheetPhoto && !hidePhoto;
  const uploading = pending.filter((p) => !p.error).length;
  const count = (showsSheet ? 1 : 0) + photos.length;
  const room = MAX_PHOTOS - count - uploading;
  const full = room <= 0;

  const patch = (key: number, p: Partial<Pending>) =>
    setPending((list) => list.map((x) => (x.key === key ? { ...x, ...p } : x)));

  async function add(files: File[]) {
    if (!files.length) return;
    const take = files.slice(0, Math.max(0, room));
    setNote(take.length < files.length
      ? { kind: 'error', text: `A round can have ${MAX_PHOTOS} photos. Only ${take.length || 'none'} of the ${files.length} you picked fit, the rest were left out.` }
      : null);
    const queued = take.map((f) => ({ key: nextKey.current++, name: f.name }));
    setPending((list) => [...list, ...queued]);
    let added = 0;
    // one at a time, so a phone isn't holding several full-size photos in memory at once
    for (const [i, file] of take.entries()) {
      const { key } = queued[i];
      try {
        const prepared = await preparePhoto(file);
        patch(key, { preview: prepared.preview });
        const { preview: _, ...upload } = prepared;
        const r = await call(`/photos/${cultivarId}`, { method: 'POST', token, body: JSON.stringify(upload) });
        if (r.status === 401) { onSignOut(r.data.error || 'Your session has expired. Sign in again.'); return; }
        if (!r.ok || typeof r.data.file !== 'string') { patch(key, { error: r.data.error || 'Upload failed.' }); continue; }
        onPhotos((list) => [...list, r.data.file]);
        setPending((list) => list.filter((x) => x.key !== key));
        added++;
      } catch {
        patch(key, { error: 'Couldn’t read this photo. Try a JPEG, or take it again.' });
      }
    }
    if (added) setNote({ kind: 'ok', text: `${added === 1 ? 'Photo' : `${added} photos`} added. Save changes to publish.` });
  }

  const pick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])];
    e.target.value = ''; // so the same photo can be picked again after removing it
    add(files);
  };

  const tile = 'relative aspect-square overflow-hidden border border-line bg-ground';
  const removeButton = 'absolute right-1 top-1 grid h-11 w-11 place-items-center rounded-full bg-black/65 text-lg font-bold leading-none text-white hover:bg-black/80';
  const action = 'flex min-h-12 flex-1 cursor-pointer items-center justify-center gap-2 border px-3 text-sm font-semibold has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-uf-blue';

  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-sm font-medium">Photos</p>
        <p className="text-xs text-muted" aria-live="polite">{count + uploading} of {MAX_PHOTOS}</p>
      </div>

      {(showsSheet || photos.length > 0 || uploading > 0) && (
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5" aria-label={`Photos for ${label}`}>
          {showsSheet && (
            <li className={tile}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photoSrc(sheetPhoto!.thumb ?? sheetPhoto!.local)} alt={`Spreadsheet photo, ${label}`} className="h-full w-full object-cover" />
              <span className="absolute bottom-0 left-0 bg-black/65 px-1 text-[0.75rem] text-white">Spreadsheet</span>
              <button type="button" onClick={() => onHide(true)} aria-label={`Remove the spreadsheet photo, ${label}`} className={removeButton}>×</button>
            </li>
          )}
          {photos.map((file, i) => (
            <li key={file} className={tile}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photoSrc(photoPath(cultivarId, thumbName(file)))} alt={`Photo ${i + 1}, ${label}`} className="h-full w-full object-cover" />
              <button
                type="button"
                onClick={() => onPhotos((list) => list.filter((f) => f !== file))}
                aria-label={`Remove photo ${i + 1}, ${label}`}
                className={removeButton}
              >
                ×
              </button>
            </li>
          ))}
          {pending.filter((p) => !p.error).map((p) => (
            <li key={p.key} className={tile}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {p.preview && <img src={p.preview} alt="" className="h-full w-full object-cover opacity-60" />}
              <p role="status" className="absolute inset-0 grid place-items-center text-[0.8125rem] font-semibold text-ink">Uploading…</p>
            </li>
          ))}
        </ul>
      )}

      {/* full width, not in a tile, so the message and its button fit on a phone */}
      {pending.filter((p) => p.error).map((p) => (
        <div key={p.key} role="alert" className="flex items-start justify-between gap-3 border-l-4 border-[#B3261E] bg-white pl-2">
          <p className={errorText}>{p.name}: {p.error}</p>
          <button
            type="button"
            onClick={() => setPending((list) => list.filter((x) => x.key !== p.key))}
            className="min-h-11 shrink-0 px-2 text-sm font-semibold text-uf-blue underline"
          >
            Dismiss
          </button>
        </div>
      ))}

      {sheetPhoto && hidePhoto && (
        <p className="border-l-4 border-uf-orange pl-2 text-xs text-muted">
          Spreadsheet photo removed.{' '}
          <button
            type="button"
            disabled={full}
            onClick={() => onHide(false)}
            className="font-semibold text-uf-blue underline underline-offset-2 disabled:opacity-40"
          >
            Put back
          </button>
        </p>
      )}

      <div className="flex gap-2">
        <label className={`${action} ${full ? 'cursor-not-allowed border-line text-muted opacity-60' : 'border-uf-blue bg-uf-blue text-white'}`}>
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round">
            <path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" />
          </svg>
          Take photo
          <input type="file" accept="image/*" capture="environment" disabled={full} onChange={pick} className="sr-only" />
        </label>
        <label className={`${action} ${full ? 'cursor-not-allowed border-line text-muted opacity-60' : 'border-uf-blue bg-white text-uf-blue'}`}>
          Choose photos
          <input type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" multiple disabled={full} onChange={pick} className="sr-only" />
        </label>
      </div>
      {full && <p className="text-xs text-muted">This round has {MAX_PHOTOS} photos. Remove one to add another.</p>}
      {note && (
        <p role={note.kind === 'error' ? 'alert' : 'status'} className={note.kind === 'error' ? errorText : 'text-sm font-medium text-uf-blue'}>
          {note.text}
        </p>
      )}
    </div>
  );
}
