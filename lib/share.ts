import type { Metadata } from 'next';

// Link previews: the title, text and picture that iMessage, Slack, Teams, Facebook, LinkedIn
// and others show when a page's link is shared (Open Graph and Twitter card tags). Those
// apps need full URLs, so this needs the site's address: NEXT_PUBLIC_SITE_URL, else the
// production domain.

const SITE = (process.env.NEXT_PUBLIC_SITE_URL || 'https://trialgardens.ifas.ufl.edu').replace(/\/+$/, '');
const BASE = process.env.NEXT_PUBLIC_BASE_PATH || '';
const SITE_NAME = 'Florida First Flush - Trial Garden | UF/IFAS';

export const absoluteUrl = (path: string) => `${SITE}${BASE}${path}`;

type Image = { url: string; alt: string; width?: number; height?: number };

const DEFAULT_IMAGE: Image = {
  url: absoluteUrl('/share.jpg'),
  width: 1200,
  height: 630,
  alt: 'Coleus in a trial bed at the Florida First Flush trial garden, UF/IFAS TREC, Homestead, Florida',
};

// title: as shown in the preview (the site name is added after it unless it's the home page)
export function share({ title, description, path, image = DEFAULT_IMAGE }: {
  title?: string;
  description: string;
  path: string;
  image?: Image;
}): Metadata {
  const fullTitle = title ? `${title} | ${SITE_NAME}` : SITE_NAME;
  return {
    description,
    openGraph: { type: 'website', siteName: SITE_NAME, locale: 'en_US', title: fullTitle, description, url: absoluteUrl(path), images: [image] },
    twitter: { card: 'summary_large_image', title: fullTitle, description, images: [{ url: image.url, alt: image.alt }] },
  };
}
