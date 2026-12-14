import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import sharp from 'sharp';
import { perfumeCollection } from '../../Frontend/src/app/features/storefront/data/perfume-collection.ts';
import { muskCollection } from '../../Frontend/src/app/features/storefront/data/musk-collection.ts';
import { zenithProductNames } from '../../Frontend/src/app/features/storefront/data/zenith-product-names.ts';

// This imports the supplied collection without changing existing products or stock.
const storage = resolve(process.env.STORAGE_PATH || 'storage');
const db = new pg.Client({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 5432),
  user: process.env.DB_USERNAME,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_DATABASE,
  ssl: process.env.DB_SSL === 'true',
  connectionTimeoutMillis: 5000,
});

let inserted = 0;
let updated = 0;
try {
  await db.connect();
  await mkdir(storage, { recursive: true });
  await db.query('BEGIN');
  await db.query("SELECT pg_advisory_xact_lock(hashtextextended('zenith-perfume-collection',0))");
  for (const p of process.argv.includes('--musk') ? muskCollection : perfumeCollection) {
    const display = zenithProductNames.find(name => name.slug === p.slug) || p;
    if (process.argv.includes('--sync-audiences')) {
      const result = await db.query('UPDATE products SET audience=$2,updated_at=now() WHERE slug=$1 AND audience<>$2', [p.slug, p.audience]);
      updated += result.rowCount;
      continue;
    }
    const productId = randomUUID();
    const result = await db.query(`INSERT INTO products
      (id,slug,name_en,name_ar,description_en,description_ar,inspired_by_en,inspired_by_ar,audience,product_type,active,featured)
      VALUES($1,$2,$3,$4,$5,$6,$8,$9,$7,$10,true,false)
      ON CONFLICT(slug) DO NOTHING RETURNING id`,
    [productId, p.slug, display.name_en, display.name_ar,
      p.product_type === 'MUSK' ? `${p.name_en} by ZENITH.` : `ZENITH perfume inspired by ${p.name_en}.`,
      p.product_type === 'MUSK' ? `${p.name_ar} من زينيث.` : `عطر زينيث مستوحى من ${p.name_ar}.`, p.audience,
      p.product_type === 'MUSK' ? null : p.name_en,
      p.product_type === 'MUSK' ? null : p.name_ar,
      p.product_type || 'PERFUME']);
    if (!result.rowCount) continue;

    const source = fileURLToPath(new URL(`../../Frontend/public${p.image}`, import.meta.url));
    const { data, info } = await sharp(await readFile(source), { limitInputPixels: 20000000 })
      .rotate().webp({ quality: 85 }).toBuffer({ resolveWithObject: true });
    const uploadId = randomUUID();
    const key = `${uploadId}.webp`;
    await writeFile(resolve(storage, key), data, { flag: 'wx' });
    await db.query(`INSERT INTO uploads(id,storage_key,kind,mime,bytes,width,height)
      VALUES($1,$2,'PUBLIC','image/webp',$3,$4,$5)`, [uploadId, key, data.length, info.width, info.height]);
    await db.query('INSERT INTO product_images(id,product_id,upload_id,display_order) VALUES($1,$2,$3,0)',
      [randomUUID(), productId, uploadId]);
    for (const [format, volume, price] of [['FULL_BOTTLE', 55, 65000], ['TESTER', 5, 9000]]) {
      await db.query(`INSERT INTO variants(id,product_id,sku,format,volume_ml,price,physical_stock)
        VALUES($1,$2,$3,$4,$5,$6,0)`,
      [randomUUID(), productId, `${p.slug}-${format}-${volume}`, format, volume, price]);
    }
    inserted++;
  }
  await db.query('COMMIT');
  console.log(process.argv.includes('--sync-audiences')
    ? `Updated ${updated} audience classifications; images, prices and stock preserved.`
    : `Imported ${inserted} products; existing products preserved. New stock is zero.`);
} catch (error) {
  await db.query('ROLLBACK').catch(() => {});
  // Retain files on uncertain commits; the existing orphan cleanup reconciles them.
  console.error('Import failed; check database and image storage. Unlinked files are handled by orphan cleanup.');
  process.exitCode = 1;
} finally {
  await db.end();
}
