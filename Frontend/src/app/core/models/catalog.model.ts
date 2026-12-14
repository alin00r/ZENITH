export interface Variant {
  id: string;
  sku: string;
  volume_ml: number;
  format: 'FULL_BOTTLE' | 'TESTER';
  price: number;
  active: boolean;
  available_stock: number;
  physical_stock?: number;
  reserved_stock?: number;
}

export interface Product {
  id: string;
  slug: string;
  name_en: string;
  name_ar: string;
  description_en: string;
  description_ar: string;
  inspired_by_en: string | null;
  inspired_by_ar: string | null;
  audience: string;
  product_type: string;
  active: boolean;
  featured: boolean;
  from_price: number | null;
  variants: Variant[];
  images: { id: string; upload_id: string; display_order: number }[];
  scent_notes: {
    id: string;
    name_en: string;
    name_ar: string;
    upload_id?: string | null;
    display_order: number;
  }[];
}
