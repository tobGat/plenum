// Bilddatei für eine Lektion vorbereiten: verkleinern (höchstens 1920 px) und als WebP einbetten – wie „Eigenes Bild“ im Editor.
import { MEDIA_MAX_CHARS } from '/shared/schema.js';
import { hash } from '/shared/util.js';

// Liefert { id, media: { mime, data, w, h, name } } oder null (kein Bild bzw. zu groß)
export async function fileToMedia(file) {
  if (!file || !/^image\/(png|jpe?g|gif|webp|bmp)$/i.test(file.type)) return null;
  const url = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(file); });
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
  for (const [max, q] of [[1920, 0.86], [1600, 0.8], [1280, 0.74], [1024, 0.7]]) {
    const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const data = c.toDataURL('image/webp', q).split(',')[1];
    if (data.length <= MEDIA_MAX_CHARS) return { id: `m${hash(data)}${data.length.toString(36)}`, media: { mime: 'image/webp', data, w: c.width, h: c.height, name: String(file.name || 'Bild').slice(0, 120) } };
  }
  return null;
}
