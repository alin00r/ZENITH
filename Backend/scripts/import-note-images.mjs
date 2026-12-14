import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import pg from 'pg';
import sharp from 'sharp';

// Stable upload IDs keep this two-product image update safe to repeat
const images = [
  { slug: 'paradise-garden', upload: '2e45eb0c-169e-49e8-9f46-a1f883c8ba01' },
  { slug: 'black-extreme', upload: '2e45eb0c-169e-49e8-9f46-a1f883c8ba02' },
];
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
try {
  await db.connect();
  await mkdir(storage, { recursive: true });
  await db.query('BEGIN');
  await db.query("SELECT pg_advisory_xact_lock(hashtextextended('zenith-note-images',0))");
  for (const image of images) {
    const { rows } = await db.query('SELECT id FROM products WHERE slug=$1 FOR UPDATE', [image.slug]);
    assert.equal(rows.length, 1, `Missing product: ${image.slug}`);
    const productId = rows[0].id;
    if (process.argv.includes('--restore-originals')) {
      const remaining = await db.query('SELECT id FROM product_images WHERE product_id=$1 AND upload_id<>$2', [productId, image.upload]);
      assert.ok(remaining.rowCount, `No original image to restore: ${image.slug}`);
      const removed = await db.query('DELETE FROM product_images WHERE product_id=$1 AND upload_id=$2', [productId, image.upload]);
      if (removed.rowCount) {
        await db.query(`WITH ordered AS (
          SELECT id,(row_number() OVER (ORDER BY display_order,id)-1)::int AS position
          FROM product_images WHERE product_id=$1
        ) UPDATE product_images i SET display_order=o.position FROM ordered o WHERE i.id=o.id`, [productId]);
      }
      console.log(`${image.slug}: original gallery restored; text notes preserved`);
      continue;
    }
    const linked = await db.query('SELECT id FROM product_images WHERE product_id=$1 AND upload_id=$2', [productId, image.upload]);
    if (linked.rowCount) {
      console.log(`${image.slug}: image already installed`);
      continue;
    }
    const data = await readFile(new URL(`../../Frontend/public/assets/perfumes/${image.slug}-notes.webp`, import.meta.url));
    const meta = await sharp(data).metadata();
    assert.equal(meta.format, 'webp');
    assert.ok(meta.width && meta.height && meta.width === meta.height);
    const key = `${image.upload}.webp`;
    try {
      await writeFile(resolve(storage, key), data, { flag: 'wx' });
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      assert.deepEqual(await readFile(resolve(storage, key)), data);
    }
    await db.query(`INSERT INTO uploads(id,storage_key,kind,mime,bytes,width,height)
      VALUES($1,$2,'PUBLIC','image/webp',$3,$4,$5)`, [image.upload, key, data.length, meta.width, meta.height]);
    // Keep every existing photo in the gallery after the new primary photo
    await db.query('UPDATE product_images SET display_order=display_order+1 WHERE product_id=$1', [productId]);
    await db.query('INSERT INTO product_images(id,product_id,upload_id,display_order) VALUES($1,$2,$3,0)',
      [randomUUID(), productId, image.upload]);
    console.log(`${image.slug}: note image installed; original gallery preserved`);
  }
  await db.query('COMMIT');
} catch (error) {
  await db.query('ROLLBACK').catch(() => {});
  // Keep files on uncertain commits; orphan cleanup reconciles unlinked files
  console.error(error instanceof assert.AssertionError ? error.message : 'Image import failed; database changes rolled back');
  process.exitCode = 1;
} finally {
  await db.end();
}
