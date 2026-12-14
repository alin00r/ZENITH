import 'dotenv/config';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import pg from 'pg';
import { zenithProductNames } from '../../Frontend/src/app/features/storefront/data/zenith-product-names.ts';

const apply = process.argv.includes('--apply');
const db = new pg.Client({
  host: process.env.DB_HOST, port: Number(process.env.DB_PORT || 5432),
  user: process.env.DB_USERNAME, password: process.env.DB_PASSWORD,
  database: process.env.DB_DATABASE, ssl: process.env.DB_SSL === 'true',
  connectionTimeoutMillis: 5000,
});
const fields = 'id,slug,name_en,name_ar,inspired_by_en,inspired_by_ar';
try {
  await db.connect();
  await db.query('BEGIN');
  await db.query("SELECT pg_advisory_xact_lock(hashtextextended('zenith-product-names',0))");
  assert.equal(new Set(zenithProductNames.map(n => n.slug)).size, zenithProductNames.length);
  const slugs = zenithProductNames.map(n => n.slug);
  const { rows } = await db.query(`SELECT ${fields} FROM products WHERE slug=ANY($1::text[]) ORDER BY slug FOR UPDATE`, [slugs]);
  assert.equal(rows.length, slugs.length, 'Some named products are missing; no names changed');
  const changes = rows.flatMap(old => {
    const next = zenithProductNames.find(n => n.slug === old.slug);
    return old.name_en === next.name_en && old.name_ar === next.name_ar ? [] : [{ old, next }];
  });
  const exportsDir = resolve('../exports');
  let backup = null;
  if (apply && changes.length) {
    await mkdir(exportsDir, { recursive: true });
    backup = resolve(exportsDir, `ZENITH-product-name-backup-${Date.now()}.json`);
    await writeFile(backup, JSON.stringify(changes.map(c => c.old), null, 2), { flag: 'wx' });
    for (const { old, next } of changes) {
      const result = await db.query('UPDATE products SET name_en=$2,name_ar=$3,updated_at=now() WHERE id=$1', [old.id,next.name_en,next.name_ar]);
      assert.equal(result.rowCount, 1);
    }
    const { rows: after } = await db.query(`SELECT ${fields} FROM products WHERE slug=ANY($1::text[]) ORDER BY slug`, [slugs]);
    for (const [index, product] of after.entries()) {
      const next = zenithProductNames.find(n => n.slug === product.slug);
      assert.equal(product.name_en, next.name_en);
      assert.equal(product.name_ar, next.name_ar);
      assert.deepEqual([product.id,product.slug,product.inspired_by_en,product.inspired_by_ar],
        [rows[index].id,rows[index].slug,rows[index].inspired_by_en,rows[index].inspired_by_ar]);
    }
    const csv = value => '"' + String(value ?? '').replaceAll('"','""') + '"';
    const report = [['Previous name','ZENITH English name','ZENITH Arabic name','Inspired by','Naming idea','Product URL'],
      ...rows.map(old => {
        const next = zenithProductNames.find(n => n.slug === old.slug);
        return [old.name_en,next.name_en,next.name_ar,old.inspired_by_en,next.idea,`/product/${old.slug}`];
      })].map(row => row.map(csv).join(',')).join('\r\n');
    await writeFile(resolve(exportsDir,'ZENITH-product-names.csv'), '\ufeff'+report);
  }
  await db.query('COMMIT');
  console.log(JSON.stringify({mode:apply?'applied':'preview',products:rows.length,changed:apply?changes.length:0,planned:changes.length,backup,report:apply&&changes.length?resolve(exportsDir,'ZENITH-product-names.csv'):null}));
} catch (error) {
  await db.query('ROLLBACK').catch(() => {});
  console.error(error instanceof assert.AssertionError ? error.message : 'Product naming failed; transaction rolled back and existing backup retained');
  process.exitCode = 1;
} finally { await db.end(); }
