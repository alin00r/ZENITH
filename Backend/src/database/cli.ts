import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import Joi from 'joi';
import source from './data-source';
import { passwordHash } from '../common/crypto';

async function run(): Promise<void> {
  const command = process.argv[2];
  if (!['admin','seed'].includes(command)) throw new Error('Expected admin or seed');
  await source.initialize();
  try {
    if (command === 'admin') {
      const result = Joi.object({ ADMIN_EMAIL: Joi.string().trim().lowercase().email({ tlds: { allow: false } }).max(254).required(), ADMIN_PASSWORD: Joi.string().min(12).max(256).required() }).validate(process.env, { allowUnknown: true });
      if (result.error) throw new Error('Set valid ADMIN_EMAIL and ADMIN_PASSWORD (12–256 characters) in the environment');
      const admin = result.value as { ADMIN_EMAIL: string; ADMIN_PASSWORD: string };
      const rows = await source.query('INSERT INTO admins(id,email,password_hash) VALUES($1,$2,$3) ON CONFLICT(email) DO NOTHING RETURNING id', [randomUUID(), admin.ADMIN_EMAIL, await passwordHash(admin.ADMIN_PASSWORD)]);
      console.log(rows.length ? 'Admin created' : 'Admin already exists; password unchanged');
    } else {
      if (process.env.NODE_ENV === 'production') throw new Error('Development seeds are disabled in production');
      await source.transaction(async m => {
        await m.query("SELECT pg_advisory_xact_lock(hashtextextended('zenith-development-seed',0))");
        for (const p of [
          { slug: 'golden-bloom', name_en: 'Sunlit Bouquet', name_ar: 'باقة الشمس', inspired_en: 'J’adore', inspired_ar: 'جادور', audience: 'FOR_HER', note_en: 'Rose', note_ar: 'ورد' },
          { slug: 'midnight-blue', name_en: 'Cedar Current', name_ar: 'نبض الأرز', inspired_en: 'Bleu de Chanel', inspired_ar: 'بلو دو شانيل', audience: 'FOR_HIM', note_en: 'Cedar', note_ar: 'أرز' },
        ]) {
          const id = randomUUID();
          const inserted = await m.query(`INSERT INTO products(id,slug,name_en,name_ar,description_en,description_ar,inspired_by_en,inspired_by_ar,audience,product_type,featured)
            VALUES($1,$2,$3,$4,'Editable development example; not verified fragrance facts.','مثال للتطوير قابل للتعديل وليس وصفاً تجارياً معتمداً.',$5,$6,$7,'PERFUME',true) ON CONFLICT(slug) DO NOTHING RETURNING id`, [id, p.slug, p.name_en, p.name_ar, p.inspired_en, p.inspired_ar, p.audience]);
          // Existing products are never filled in or modified by the seed.
          if (!inserted.length) continue;
          for (const [format, volume, price] of [['FULL_BOTTLE',55,65000],['TESTER',5,9000]] as const) {
            const variant = randomUUID();
            await m.query('INSERT INTO variants(id,product_id,sku,volume_ml,format,price,physical_stock) VALUES($1,$2,$3,$4,$5,$6,20)', [variant, id, `${p.slug}-${format}-${volume}`, volume, format, price]);
            await m.query("INSERT INTO stock_events(id,variant_id,physical_delta,reserved_delta,reason) VALUES($1,$2,20,0,'Editable development seed stock')", [randomUUID(), variant]);
          }
          await m.query('INSERT INTO scent_notes(id,product_id,name_en,name_ar,display_order) VALUES($1,$2,$3,$4,0)', [randomUUID(), id, p.note_en, p.note_ar]);
        }
        for (const [code, en, ar, fee] of [['CAI','Cairo — SAMPLE','القاهرة — تجريبي',6000],['GIZ','Giza — SAMPLE','الجيزة — تجريبي',7000]] as const) {
          await m.query('INSERT INTO shipping_rates(code,name_en,name_ar,fee) VALUES($1,$2,$3,$4) ON CONFLICT(code) DO NOTHING', [code, en, ar, fee]);
        }
      });
      console.log('Editable example products, translations, prices, stock, notes and SAMPLE shipping rates seeded; existing rows preserved.');
    }
  } finally { await source.destroy(); }
}
void run().catch(() => { console.error('Command failed. Check command, required environment, database connection and applied migrations. No credentials are logged.'); process.exitCode = 1; });
