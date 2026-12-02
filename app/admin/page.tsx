import type { Metadata } from 'next';
import { PageHeader, Section } from '@/components/Ui';
import AdminPanel from '@/components/admin/AdminPanel';
import { ADMIN_OFF, LIVE_ADMIN } from '@/lib/admin-off';

export const metadata: Metadata = {
  title: 'Site admin',
  robots: { index: false, follow: false },
};

export default function AdminPage() {
  return (
    <>
      <PageHeader eyebrow="Site admin" title="Manage the site" lede={ADMIN_OFF ? undefined : "Sign in to correct cultivar details and scores, or update the home page banner."} />
      <Section>
        {ADMIN_OFF ? (
          <div role="status" className="max-w-2xl border-2 border-l-8 border-uf-blue border-l-uf-orange bg-surface p-5">
            <p className="font-display text-xl font-bold text-uf-blue">This is the test site</p>
            <p className="mt-2">
              It runs on sample data, so it has no admin: changes made here would never reach the
              real site. Make banner and cultivar changes on the live site&rsquo;s admin.
            </p>
            <a href={LIVE_ADMIN} className="mt-4 inline-block bg-uf-blue px-5 py-2.5 font-semibold text-white hover:bg-uf-blue-dk">
              Go to the live admin
            </a>
          </div>
        ) : (
          <AdminPanel />
        )}
      </Section>
    </>
  );
}
