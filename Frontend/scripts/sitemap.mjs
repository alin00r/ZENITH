// Writes public/sitemap.xml from the live product list. Runs before every build;
// if the API can't be reached the committed sitemap is kept, so a build never fails on it.
import { writeFile } from 'node:fs/promises';

const SITE = 'https://www.zenithperfume.com';
const API = process.env.SITEMAP_API || 'https://zenith-api-one.vercel.app/api';
const out = new URL('../public/sitemap.xml', import.meta.url);

try {
  const res = await fetch(`${API}/products?limit=100`, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const { items } = await res.json();
  const slugs = items.filter((p) => p.active !== false).map((p) => p.slug);
  if (!slugs.length) throw new Error('no products');
  const today = new Date().toISOString().slice(0, 10);
  const url = (path, priority) =>
    `  <url><loc>${SITE}${path}</loc><lastmod>${today}</lastmod><priority>${priority}</priority></url>`;
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    url('/', '1.0'),
    url('/shop', '0.9'),
    ...slugs.map((s) => url(`/product/${encodeURIComponent(s)}`, '0.8')),
    '</urlset>',
    '',
  ].join('\n');
  await writeFile(out, xml);
  console.log(`sitemap: ${slugs.length} products`);
} catch (e) {
  console.warn(`sitemap: kept existing file (${e.message})`);
}
