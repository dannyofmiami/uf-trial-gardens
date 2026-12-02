'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { getCultivar, trialHref, withBase } from '@/lib/data';
import { loadCultivarEdits } from '@/lib/cultivar-edits';
import { isCultivarId } from '@/lib/cultivar-validate.mjs';
import { signedIn } from '@/components/admin/shared';

// A scanned plant label: /q/?t=<trial id>. Someone signed in to the admin on this device goes
// to the trial's editor; everyone else to its public page. Unknown labels get a way on.
export default function QrRedirect() {
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    const id = new URLSearchParams(location.search).get('t') ?? '';
    (async () => {
      if (!isCultivarId(id)) { setMissing(true); return; }
      // spreadsheet trials are built in; trials added in /admin live in the saved edits
      const added = getCultivar(id) ? undefined : (await loadCultivarEdits()).cultivars[id];
      if (!getCultivar(id) && !added?.added) { setMissing(true); return; }
      const to = (await signedIn())
        ? `/admin/?trial=${encodeURIComponent(id)}`
        : trialHref({ id, addedInAdmin: !!added });
      location.replace(withBase(to));
    })();
  }, []);

  if (!missing) return <p className="text-muted" role="status">Opening the trial…</p>;
  return (
    <div className="max-w-xl">
      <h1 className="font-display text-3xl font-extrabold tracking-tight">Trial not found</h1>
      <p className="mt-3 text-muted">
        This label&rsquo;s trial isn&rsquo;t on the site. It may have ended or been removed.
      </p>
      <Link href="/trial-gardens/" className="mt-6 inline-block bg-uf-blue px-5 py-3 font-semibold text-white">
        Browse the trial database
      </Link>
    </div>
  );
}
