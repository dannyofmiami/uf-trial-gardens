// Makes public/share.jpg, the picture shown when a link to the site is shared (iMessage,
// Slack, Teams, Facebook, LinkedIn...). 1200x630 is the size they all expect. Run it again
// with another photo to change it:  node scripts/share-image.mjs public/plants/<file>.webp
import sharp from 'sharp';

const photo = process.argv[2] ?? 'public/plants/coleus-down-town-bronze-47--2026-05-06.webp';
const W = 1200, H = 630, BAND = 168;
const UF_BLUE = '#0021A5', UF_ORANGE = '#FA4616';

const band = Buffer.from(`
<svg width="${W}" height="${BAND}" xmlns="http://www.w3.org/2000/svg">
  <rect width="${W}" height="${BAND}" fill="${UF_BLUE}"/>
  <rect width="${W}" height="8" fill="${UF_ORANGE}"/>
  <text x="56" y="86" font-family="Helvetica Neue, Helvetica, Arial, sans-serif" font-size="54" font-weight="700" fill="#fff">Florida First Flush - Trial Garden</text>
  <text x="56" y="134" font-family="Helvetica Neue, Helvetica, Arial, sans-serif" font-size="27" fill="#fff">UF/IFAS Tropical Research and Education Center · Homestead, FL</text>
</svg>`);

await sharp(photo)
  .resize(W, H - BAND, { fit: 'cover', position: 'attention' })
  .extend({ bottom: BAND, background: UF_BLUE })
  .composite([{ input: band, top: H - BAND, left: 0 }])
  .jpeg({ quality: 84, mozjpeg: true })
  .toFile('public/share.jpg');
console.log('wrote public/share.jpg');
