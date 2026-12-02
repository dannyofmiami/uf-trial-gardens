import type { Metadata } from 'next';
import { Section } from '@/components/Ui';
import QrRedirect from '@/components/QrRedirect';

// Where plant labels' QR codes point (lib/qr.ts). The page sends the visitor on.
export const metadata: Metadata = {
  title: 'Opening trial',
  robots: { index: false, follow: false },
};

export default function QrPage() {
  return (
    <Section>
      <QrRedirect />
    </Section>
  );
}
