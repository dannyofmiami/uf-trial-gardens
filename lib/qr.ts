import { absoluteUrl } from '@/lib/share';

// What a plant label's QR code holds: the site's /q/ page with the trial id. The id already
// stands for one cultivar in one year, light exposure and planting type (see trialKey in
// lib/cultivar-validate.mjs), so it's the whole key. /q/ sends the visitor on (app/q/page.tsx).
export const qrLink = (trialId: string) => absoluteUrl(`/q/?t=${encodeURIComponent(trialId)}`);
