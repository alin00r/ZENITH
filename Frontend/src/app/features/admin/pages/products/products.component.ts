import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ApiService } from '@core/api/api.service';
import { UiService } from '@core/services/ui.service';
import { productImage } from '@shared/utils/product-image';
import { toPiastres } from '@shared/utils/money';
import type { Page } from '@core/models/page.model';
import type { Product, Variant } from '@core/models/catalog.model';
import { productVisibility } from '../../utils/product-visibility';

const blankProduct = () => ({
  slug: '',
  name_en: '',
  name_ar: '',
  description_en: '',
  description_ar: '',
  inspired_by_en: '',
  inspired_by_ar: '',
  audience: 'FOR_HER',
  product_type: 'PERFUME',
  active: true,
  featured: false,
});
const blankVariant = () => ({
  volume_ml: 55,
  format: 'FULL_BOTTLE',
  price: '',
  active: true,
});
@Component({
  selector: 'z-admin-products',
  imports: [FormsModule, RouterLink],
  templateUrl: './products.component.html',
})
export class ProductsComponent {
  api = inject(ApiService);
  ui = inject(UiService);
  products = signal<Product[]>([]);
  selected = signal<Product | null>(null);
  editing = signal(false);
  busy = signal(false);
  error = signal('');
  page = signal(1);
  total = signal(0);
  search = '';
  draft = blankProduct();
  image = productImage;
  variantDraft = blankVariant();
  visibility = productVisibility;
  variantId = signal('');
  variantOpen = signal(false);
  stockId = signal('');
  delta = 0;
  stockReason = '';
  stockHistory = signal<
    {
      id: string;
      created_at: string;
      physical_delta: number;
      reserved_delta: number;
      reason: string;
    }[]
  >([]);
  imageFile: File | null = null;
  imageOrder = 0;
  noteAr = '';
  noteEn = '';
  noteId = signal('');
  noteOrder = 0;
  constructor() {
    void this.load();
  }
  available(p: Product) {
    return p.variants.reduce((sum, v) => sum + v.available_stock, 0);
  }
  reserved(p: Product) {
    return p.variants.reduce((sum, v) => sum + (v.reserved_stock || 0), 0);
  }
  async load() {
    this.busy.set(true);
    this.error.set('');
    try {
      const p = new URLSearchParams({ limit: '20', page: String(this.page()) });
      if (this.search) p.set('search', this.search);
      const data = await this.api.call<Page<Product>>(`/admin/products?${p}`, { admin: true });
      this.products.set(data.items);
      this.total.set(data.total);
    } catch (e) {
      this.error.set((e as Error).message);
    } finally {
      this.busy.set(false);
    }
  }
  newProduct() {
    this.selected.set(null);
    this.resetNote();
    this.draft = blankProduct();
    this.editing.set(true);
    this.variantOpen.set(false);
    this.stockId.set('');
    setTimeout(() => document.querySelector('.product-editor')?.scrollIntoView({ block: 'start' }));
  }
  edit(p: Product) {
    this.selected.set(p);
    this.resetNote();
    this.draft = {
      slug: p.slug,
      name_en: p.name_en,
      name_ar: p.name_ar,
      description_en: p.description_en,
      description_ar: p.description_ar,
      inspired_by_en: p.inspired_by_en || '',
      inspired_by_ar: p.inspired_by_ar || '',
      audience: p.audience,
      product_type: p.product_type,
      active: p.active,
      featured: p.featured,
    };
    this.editing.set(true);
    this.variantOpen.set(false);
    this.stockId.set('');
    this.imageFile = null;
    if (p.variants.length === 0) this.startVariant();
    setTimeout(() => document.querySelector('.product-editor')?.scrollIntoView({ block: 'start' }));
  }
  private async setProductActive(p: Product, active: boolean) {
    const updated = await this.api.call<Product>(
      `/admin/products/${p.id}`,
      active
        ? { admin: true, method: 'PATCH', body: { active: true } }
        : { admin: true, method: 'DELETE' },
    );
    this.products.update((all) => all.map((old) => (old.id === p.id ? updated : old)));
    if (this.selected()?.id === p.id) {
      this.selected.set(updated);
      this.draft = { ...this.draft, active };
    }
  }
  archiveProduct(p: Product) {
    if (
      this.busy() ||
      !confirm(
        this.ui.t(
          'سيتم أرشفة المنتج وإخفاؤه من المتجر، ويمكن استعادته لاحقًا. متأكدة؟',
          'This product will be archived and hidden from the store. You can restore it later. Continue?',
        ),
      )
    )
      return;
    void this.run(() => this.setProductActive(p, false));
  }
  restoreProduct(p: Product) {
    void this.run(() => this.setProductActive(p, true));
  }
  permanentlyDeleteProduct(p: Product) {
    if (
      this.busy() ||
      !confirm(
        this.ui.t(
          'سيتم حذف المنتج وكل أحجامه وصوره وملاحظاته نهائيًا. لا يمكن التراجع عن ذلك. هل أنتِ متأكدة؟',
          'This permanently deletes the product, its variants, images and notes. This cannot be undone. Continue?',
        ),
      )
    )
      return;
    void this.run(async () => {
      await this.api.call(`/admin/products/${p.id}/permanent`, {
        admin: true,
        method: 'DELETE',
      });
      this.products.update((all) => all.filter((item) => item.id !== p.id));
      if (this.selected()?.id === p.id) {
        this.selected.set(null);
        this.editing.set(false);
      }
      const lastPage = Math.max(1, Math.ceil((this.total() - 1) / 20));
      if (this.page() > lastPage) this.page.set(lastPage);
      await this.load();
    });
  }
  startVariant() {
    this.variantId.set('');
    this.variantDraft = blankVariant();
    this.variantOpen.set(true);
  }
  private async refreshSelected() {
    if (this.selected()) {
      const p = await this.api.call<Product>(`/admin/products/${this.selected()!.id}`, {
        admin: true,
      });
      this.selected.set(p);
      this.products.update((all) => all.map((old) => (old.id === p.id ? p : old)));
    }
  }
  private async run(work: () => Promise<void>) {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await work();
      this.ui.notify(this.ui.t('تم الحفظ', 'Saved'));
    } catch (e) {
      const message = (e as Error).message;
      this.error.set(
        message === 'Product slug already exists'
          ? this.ui.t(
              'الرابط المختصر مستخدم لمنتج موجود بالفعل اختاري رابطًا مختلفًا، أو افتحي المنتج الموجود واضغطي تعديل',
              'This slug is already used by another product Choose a different slug, or open the existing product to edit it',
            )
          : message === 'Product has order or stock history; archive it instead'
            ? this.ui.t(
                'لا يمكن حذف المنتج نهائيًا لارتباطه بطلبات أو سجل مخزون. استخدمي الأرشفة بدلًا من ذلك.',
                'This product has order or stock history and cannot be permanently deleted. Archive it instead.',
              )
            : message,
      );
    } finally {
      this.busy.set(false);
    }
  }
  saveProduct() {
    void this.run(async () => {
      const p = await this.api.call<Product>(
        this.selected() ? `/admin/products/${this.selected()!.id}` : '/admin/products',
        { admin: true, method: this.selected() ? 'PATCH' : 'POST', body: this.draft },
      );
      this.selected.set(p);
      await this.load();
      this.edit(p);
    });
  }
  editVariant(v: Variant) {
    this.variantId.set(v.id);
    this.variantDraft = {
      volume_ml: v.volume_ml,
      format: v.format,
      price: (v.price / 100).toFixed(2),
      active: v.active,
    };
    this.variantOpen.set(true);
  }
  saveVariant() {
    void this.run(async () => {
      const price = toPiastres(this.variantDraft.price);
      if (price < 1)
        throw new Error(this.ui.t('السعر لازم يكون أكبر من صفر', 'Price must be positive'));
      await this.api.call(
        this.variantId()
          ? `/admin/variants/${this.variantId()}`
          : `/admin/products/${this.selected()!.id}/variants`,
        {
          admin: true,
          method: this.variantId() ? 'PATCH' : 'POST',
          body: { ...this.variantDraft, price },
        },
      );
      await this.refreshSelected();
      this.variantOpen.set(false);
    });
  }
  async history(id: string) {
    try {
      this.stockHistory.set(
        await this.api.call(`/admin/variants/${id}/stock-history`, { admin: true }),
      );
    } catch (e) {
      this.error.set((e as Error).message);
    }
  }
  adjustStock() {
    void this.run(async () => {
      if (!Number.isInteger(this.delta)) throw new Error('Quantity must be an integer');
      await this.api.call(`/admin/variants/${this.stockId()}/stock`, {
        admin: true,
        method: 'POST',
        body: { delta: this.delta, reason: this.stockReason },
      });
      await this.refreshSelected();
      await this.history(this.stockId());
      this.delta = 0;
      this.stockReason = '';
    });
  }
  chooseImage(event: Event) {
    this.imageFile = (event.target as HTMLInputElement).files?.[0] || null;
  }
  addImage() {
    void this.run(async () => {
      const upload = await this.api.upload<{
        id: string;
      }>('/admin/uploads', this.imageFile, { admin: true });
      await this.api.call(`/admin/products/${this.selected()!.id}/images`, {
        admin: true,
        method: 'POST',
        body: { upload_id: upload.id, display_order: this.imageOrder },
      });
      await this.refreshSelected();
      this.imageFile = null;
    });
  }
  removeImage(id: string) {
    if (!confirm(this.ui.t('إزالة الصورة من المنتج؟', 'Remove this image from the product?')))
      return;
    void this.run(async () => {
      await this.api.call(`/admin/products/${this.selected()!.id}/images/${id}`, {
        admin: true,
        method: 'DELETE',
      });
      await this.refreshSelected();
    });
  }
  resetNote() {
    this.noteId.set('');
    this.noteAr = '';
    this.noteEn = '';
    this.noteOrder = Math.min(
      1000,
      this.selected()?.scent_notes.reduce((next, n) => Math.max(next, n.display_order + 1), 0) || 0,
    );
  }
  editNote(note: Product['scent_notes'][number]) {
    this.noteId.set(note.id);
    this.noteAr = note.name_ar;
    this.noteEn = note.name_en;
    this.noteOrder = note.display_order;
    document.querySelector('#scent-note-editor')?.scrollIntoView({ block: 'center' });
  }
  saveNote() {
    void this.run(async () => {
      const note = this.selected()!.scent_notes.find((n) => n.id === this.noteId());
      const path = `/admin/products/${this.selected()!.id}/notes`;
      await this.api.call(note ? `${path}/${note.id}` : path, {
        admin: true,
        method: note ? 'PATCH' : 'POST',
        body: {
          name_ar: this.noteAr.trim(),
          name_en: this.noteEn.trim(),
          display_order: this.noteOrder,
          upload_id: note?.upload_id ?? null,
        },
      });
      await this.refreshSelected();
      this.resetNote();
    });
  }
  removeNote(id: string) {
    if (!confirm(this.ui.t('إزالة نوتة العطر؟', 'Remove this scent note?'))) return;
    void this.run(async () => {
      await this.api.call(`/admin/products/${this.selected()!.id}/notes/${id}`, {
        admin: true,
        method: 'DELETE',
      });
      await this.refreshSelected();
      if (this.noteId() === id) this.resetNote();
    });
  }
}
