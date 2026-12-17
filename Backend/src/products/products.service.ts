import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { randomUUID } from 'node:crypto';
import { CatalogDto, EditProductDto, EditVariantDto, ImageDto, NoteDto, ProductDto, StockDto, VariantDto } from './products.dto';

@Injectable()
export class ProductsService {
  constructor(private readonly db: DataSource) {}

  async list(dto: CatalogDto, admin = false) {
    const args: unknown[] = [];
    const bind = (v: unknown) => { args.push(v); return `$${args.length}`; };
    const conditions = admin ? ['true'] : ['p.active', 'price.from_price IS NOT NULL'];
    if (dto.search) {
      const v = bind(`%${dto.search.replace(/[\\%_]/g, '\\$&')}%`);
      conditions.push(`(p.name_en ILIKE ${v} OR p.name_ar ILIKE ${v} OR p.inspired_by_en ILIKE ${v} OR p.inspired_by_ar ILIKE ${v})`);
    }
    if (dto.audience) conditions.push(`p.audience=${bind(dto.audience)}`);
    if (dto.product_type) conditions.push(`p.product_type=${bind(dto.product_type)}`);
    if (dto.slugs) conditions.push(`p.slug=ANY(${bind(dto.slugs.split(','))}::text[])`);
    if (dto.featured !== undefined) conditions.push(`p.featured=${bind(dto.featured)}`);
    const variantConditions = ['v.product_id=p.id', 'v.active'];
    if (dto.volume_ml) variantConditions.push(`v.volume_ml=${bind(dto.volume_ml)}`);
    if (dto.min_price) variantConditions.push(`v.price>=${bind(dto.min_price)}`);
    if (dto.max_price) variantConditions.push(`v.price<=${bind(dto.max_price)}`);
    if (variantConditions.length > 2) conditions.push(`EXISTS(SELECT 1 FROM variants v WHERE ${variantConditions.join(' AND ')})`);
    const from = `FROM products p LEFT JOIN LATERAL (SELECT min(price) from_price,coalesce(min(price) FILTER (WHERE format='FULL_BOTTLE'),min(price)) card_price FROM variants WHERE product_id=p.id AND active) price ON true WHERE ${conditions.join(' AND ')}`;
    const countArgs = [...args];
    const sort = { newest: 'p.created_at DESC', price_asc: 'price.card_price ASC NULLS LAST', price_desc: 'price.card_price DESC NULLS LAST' }[dto.sort] ?? 'p.created_at DESC';
    const pageSql = `SELECT p.* ${from} ORDER BY ${sort},p.id LIMIT ${bind(dto.limit)} OFFSET ${bind((dto.page - 1) * dto.limit)}`;
    const [count, rows] = await Promise.all([
      this.db.query(`SELECT count(*)::int total ${from}`, countArgs) as Promise<{ total: number }[]>,
      this.db.query(pageSql, args) as Promise<Record<string, unknown>[]>,
    ]);
    return { items: await this.hydrate(rows, admin), total: count[0].total, page: dto.page, limit: dto.limit };
  }

  async details(value: string, admin = false, byId = false) {
    const rows = await this.db.query(`SELECT p.* FROM products p WHERE ${byId ? 'p.id' : 'p.slug'}=$1 ${admin ? '' : 'AND p.active AND EXISTS(SELECT 1 FROM variants v WHERE v.product_id=p.id AND v.active)'}`, [value]) as Record<string, unknown>[];
    if (!rows[0]) throw new NotFoundException('Product not found');
    const [product] = await this.hydrate(rows, admin);
    return product;
  }

  /** Loads variants, images and notes for many products in three parallel queries instead of three per product. */
  private async hydrate(products: Record<string, unknown>[], admin: boolean) {
    if (!products.length) return [];
    const ids = products.map(p => p.id as string);
    const [variants, images, notes] = await Promise.all([
      this.db.query(`SELECT product_id,id,sku,volume_ml,format,price,active,physical_stock-reserved_stock AS available_stock${admin ? ',physical_stock,reserved_stock' : ''} FROM variants WHERE product_id=ANY($1::uuid[]) ${admin ? '' : 'AND active'} ORDER BY format,volume_ml,id`, [ids]),
      this.db.query('SELECT product_id,id,upload_id,display_order FROM product_images WHERE product_id=ANY($1::uuid[]) ORDER BY display_order,id', [ids]),
      this.db.query('SELECT product_id,id,name_en,name_ar,upload_id,display_order FROM scent_notes WHERE product_id=ANY($1::uuid[]) ORDER BY display_order,id', [ids]),
    ]) as [{ product_id: string; price: number }[], { product_id: string }[], { product_id: string }[]];
    const group = <T extends { product_id: string }>(rows: T[]) => {
      const map = new Map<string, Omit<T, 'product_id'>[]>();
      for (const { product_id, ...rest } of rows) { const list = map.get(product_id) ?? []; list.push(rest); map.set(product_id, list); }
      return map;
    };
    const byVariant = group(variants), byImage = group(images), byNote = group(notes);
    return products.map(product => {
      const productVariants = (byVariant.get(product.id as string) ?? []) as { price: number }[];
      return { ...product, from_price: productVariants.length ? Math.min(...productVariants.map(v => v.price)) : null,
        variants: productVariants, images: byImage.get(product.id as string) ?? [], scent_notes: byNote.get(product.id as string) ?? [] };
    });
  }

  async create(dto: ProductDto) {
    const id = randomUUID();
    await this.db.query(`INSERT INTO products(id,slug,name_en,name_ar,description_en,description_ar,inspired_by_en,inspired_by_ar,audience,product_type,active,featured)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`, [id, dto.slug, dto.name_en, dto.name_ar, dto.description_en, dto.description_ar, dto.inspired_by_en ?? null, dto.inspired_by_ar ?? null, dto.audience, dto.product_type, dto.active ?? true, dto.featured ?? false]);
    return this.details(id, true, true);
  }
  async edit(id: string, dto: EditProductDto) {
    const allowed = ['slug','name_en','name_ar','description_en','description_ar','inspired_by_en','inspired_by_ar','audience','product_type','active','featured'] as const;
    const fields = allowed.filter(k => dto[k] !== undefined);
    if (!fields.length) throw new BadRequestException('No changes supplied');
    await this.db.query(`UPDATE products SET ${fields.map((k, i) => `${k}=$${i + 2}`).join(',')},updated_at=now() WHERE id=$1`, [id, ...fields.map(k => dto[k])]);
    return this.details(id, true, true);
  }
  async deletePermanently(id: string): Promise<void> {
    await this.db.transaction(async m => {
      await this.lockProduct(m, id);
      const variants = await m.query('SELECT id FROM variants WHERE product_id=$1 ORDER BY id FOR UPDATE', [id]) as { id: string }[];
      const variantIds = variants.map(v => v.id);
      if (variantIds.length) {
        const [history] = await m.query(`SELECT
          EXISTS(SELECT 1 FROM order_items WHERE variant_id=ANY($1::uuid[])) AS has_orders,
          EXISTS(SELECT 1 FROM stock_events WHERE variant_id=ANY($1::uuid[])) AS has_stock_history`, [variantIds]) as { has_orders: boolean; has_stock_history: boolean }[];
        if (history.has_orders || history.has_stock_history) {
          throw new ConflictException('Product has order or stock history; archive it instead');
        }
      }
      await m.query('DELETE FROM product_images WHERE product_id=$1', [id]);
      await m.query('DELETE FROM scent_notes WHERE product_id=$1', [id]);
      await m.query('DELETE FROM variants WHERE product_id=$1', [id]);
      await m.query('DELETE FROM products WHERE id=$1', [id]);
    });
  }
  async createVariant(productId: string, dto: VariantDto) {
    const id = randomUUID();
    const sku = `ZEN-${dto.format === 'TESTER' ? 'T' : 'F'}${dto.volume_ml}-${id.replaceAll('-', '')}`;
    const rows = await this.db.query(`INSERT INTO variants(id,product_id,sku,volume_ml,format,price,active) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *`, [id, productId, sku, dto.volume_ml, dto.format, dto.price, dto.active ?? true]);
    return rows[0];
  }
  async editVariant(id: string, dto: EditVariantDto) {
    const fields = (['volume_ml','format','price','active'] as const).filter(k => dto[k] !== undefined);
    if (!fields.length) throw new BadRequestException('No changes supplied');
    const rows = await this.db.query(`UPDATE variants SET ${fields.map((k,i) => `${k}=$${i+2}`).join(',')} WHERE id=$1 RETURNING *`, [id, ...fields.map(k => dto[k])]);
    if (!rows[0]) throw new NotFoundException('Variant not found');
    return rows[0];
  }
  async stock(id: string, dto: StockDto, admin: string) {
    return this.db.transaction(async m => {
      const [v] = await m.query('SELECT * FROM variants WHERE id=$1 FOR UPDATE', [id]) as { physical_stock: number; reserved_stock: number }[];
      if (!v) throw new NotFoundException('Variant not found');
      if (v.physical_stock + dto.delta < v.reserved_stock) throw new ConflictException('Stock cannot fall below existing reservations');
      const [updated] = await m.query('UPDATE variants SET physical_stock=physical_stock+$2 WHERE id=$1 RETURNING *', [id, dto.delta]);
      await m.query(`INSERT INTO stock_events(id,variant_id,admin_id,physical_delta,reserved_delta,reason) VALUES($1,$2,$3,$4,0,$5)`, [randomUUID(), id, admin, dto.delta, dto.reason]);
      return updated;
    });
  }
  history(id: string) { return this.db.query('SELECT * FROM stock_events WHERE variant_id=$1 ORDER BY created_at DESC LIMIT 100', [id]); }
  private async lockProduct(m: EntityManager, id: string): Promise<void> {
    const rows = await m.query('SELECT id FROM products WHERE id=$1 FOR UPDATE', [id]);
    if (!rows[0]) throw new NotFoundException('Product not found');
  }
  private async publicUpload(m: EntityManager, id: string): Promise<void> {
    const rows = await m.query("SELECT id FROM uploads WHERE id=$1 AND kind='PUBLIC' AND mime='image/webp' FOR SHARE", [id]);
    if (!rows[0]) throw new BadRequestException('Public image not found');
  }
  async image(productId: string, dto: ImageDto, id?: string) {
    return this.db.transaction(async m => {
      await this.lockProduct(m, productId);
      await this.publicUpload(m, dto.upload_id);
      const count = await m.query('SELECT count(*)::int n FROM product_images WHERE product_id=$1', [productId]) as { n: number }[];
      if (!id && count[0].n >= 20) throw new BadRequestException('Maximum 20 images per product');
      const rows = id ? await m.query('UPDATE product_images SET upload_id=$3,display_order=$4 WHERE id=$1 AND product_id=$2 RETURNING *', [id, productId, dto.upload_id, dto.display_order]) : await m.query('INSERT INTO product_images(id,product_id,upload_id,display_order) VALUES($1,$2,$3,$4) RETURNING *', [randomUUID(), productId, dto.upload_id, dto.display_order]);
      if (!rows[0]) throw new NotFoundException('Image not found');
      return rows[0];
    });
  }
  async note(productId: string, dto: NoteDto, id?: string) {
    return this.db.transaction(async m => {
      await this.lockProduct(m, productId);
      if (dto.upload_id) await this.publicUpload(m, dto.upload_id);
      const count = await m.query('SELECT count(*)::int n FROM scent_notes WHERE product_id=$1', [productId]) as { n: number }[];
      if (!id && count[0].n >= 30) throw new BadRequestException('Maximum 30 notes per product');
      const rows = id ? await m.query('UPDATE scent_notes SET name_en=$3,name_ar=$4,upload_id=$5,display_order=$6 WHERE id=$1 AND product_id=$2 RETURNING *', [id, productId, dto.name_en, dto.name_ar, dto.upload_id ?? null, dto.display_order]) : await m.query('INSERT INTO scent_notes(id,product_id,name_en,name_ar,upload_id,display_order) VALUES($1,$2,$3,$4,$5,$6) RETURNING *', [randomUUID(), productId, dto.name_en, dto.name_ar, dto.upload_id ?? null, dto.display_order]);
      if (!rows[0]) throw new NotFoundException('Note not found');
      return rows[0];
    });
  }
  async removeChild(productId: string, id: string, kind: 'product_images' | 'scent_notes'): Promise<void> {
    const rows = await this.db.query(`DELETE FROM ${kind} WHERE id=$1 AND product_id=$2 RETURNING id`, [id, productId]);
    if (!rows[0]) throw new NotFoundException('Item not found');
  }
}
