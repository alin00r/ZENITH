import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { referenceScentNotes, muskLabelNotes } from '../../Frontend/src/app/features/storefront/data/reference-scent-notes.ts';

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
  await db.query('BEGIN');
  await db.query("SELECT pg_advisory_xact_lock(hashtextextended('zenith-reference-scent-notes',0))");
  for (const p of [...referenceScentNotes, ...muskLabelNotes]) {
    const { rows } = await db.query('SELECT id FROM products WHERE slug=$1 FOR UPDATE', [p.slug]);
    assert.equal(rows.length, 1, `Missing product: ${p.slug}`);
    const productId = rows[0].id;
    const existing = await db.query('SELECT name_en,name_ar,display_order FROM scent_notes WHERE product_id=$1', [productId]);
    // Add missing notes while preserving the owner's edits, ordering and uploads
    const names = new Set(existing.rows.map(n => n.name_en.trim().toLowerCase()));
    let order = existing.rows.reduce((next, n) => Math.max(next, n.display_order + 1), 0);
    let added = 0;
    for (const note of p.notes) {
      assert.ok(note.name_en && note.name_ar && note.name_en.length <= 100 && note.name_ar.length <= 100);
      if (names.has(note.name_en.trim().toLowerCase())) continue;
      assert.ok(existing.rowCount + added < 30, `Too many notes: ${p.slug}`);
      await db.query('INSERT INTO scent_notes(id,product_id,name_en,name_ar,display_order) VALUES($1,$2,$3,$4,$5)',
        [randomUUID(), productId, note.name_en, note.name_ar, order++]);
      names.add(note.name_en.trim().toLowerCase());
      added++;
    }
    console.log(`${p.slug}: ${added} notes added; existing notes preserved`);
  }
  await db.query('COMMIT');
} catch (error) {
  await db.query('ROLLBACK').catch(() => {});
  console.error(error instanceof assert.AssertionError ? error.message : 'Scent note import failed; transaction rolled back');
  process.exitCode = 1;
} finally {
  await db.end();
}
