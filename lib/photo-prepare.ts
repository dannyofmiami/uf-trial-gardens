// Gets a photo from the phone's camera or files ready to upload: resized to the site's sizes
// Re-encoding through a canvas keeps only the pixel data

const DETAIL = 1400;
const THUMB = 480;

export type PreparedPhoto = {
  type: 'image/webp' | 'image/jpeg';
  photo: string;     // base64, no data: prefix
  thumb: string;
  preview: string;   // data: URL of the thumbnail, to show before the upload finishes
};

// Decoding through <img> applies the photo's EXIF rotation in every current browser. A data:
// URL rather than a blob: one, because the site's CSP allows data: images.
function load(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('read'));
    reader.onload = () => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('decode'));
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function scaled(img: HTMLImageElement, max: number): HTMLCanvasElement {
  const ratio = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.naturalWidth * ratio));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * ratio));
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas;
}

const encode = (canvas: HTMLCanvasElement, type: string, quality: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

const base64 = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onerror = () => reject(new Error('read'));
  reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
  reader.readAsDataURL(blob);
});

export async function preparePhoto(file: File): Promise<PreparedPhoto> {
  const img = await load(file);
  const detail = scaled(img, DETAIL);
  const small = scaled(img, THUMB);
  // WebP where the browser can write it; Safari can't, and falls back to PNG, so use JPEG there
  let type: PreparedPhoto['type'] = 'image/webp';
  let photo = await encode(detail, type, 0.82);
  let thumb = await encode(small, type, 0.78);
  if (photo?.type !== type || thumb?.type !== type) {
    type = 'image/jpeg';
    photo = await encode(detail, type, 0.85);
    thumb = await encode(small, type, 0.8);
  }
  if (!photo || !thumb) throw new Error('encode');
  const thumbData = await base64(thumb);
  return { type, photo: await base64(photo), thumb: thumbData, preview: `data:${type};base64,${thumbData}` };
}
